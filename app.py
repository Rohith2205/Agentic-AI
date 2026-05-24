from flask import Flask, request, jsonify, Response, stream_with_context, g
from flask_cors import CORS
from multi_tool_agent.agent import root_agent
from google.adk.runners import Runner
from google.adk.sessions import InMemorySessionService
from google.genai.types import Content, Part
from auth import require_auth
from db import (
    create_or_get_session,
    save_message,
    get_session_messages,
    get_user_sessions,
    set_session_title,
    delete_session,
)
import asyncio, uuid, json, logging, time, re

app = Flask(__name__)
CORS(app)
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# ── ADK setup ────────────────────────────────────────────────────────────────
session_service = InMemorySessionService()
runner = Runner(
    app_name="UrbanSenseApp",
    agent=root_agent,
    session_service=session_service,
)

_adk_sessions: set[str] = set()

# ── Rate limit tracker ────────────────────────────────────────────────────────
# Tracks the last time a 429 was hit so we can warn users proactively
_last_rate_limit_hit: float = 0
_RATE_LIMIT_COOLDOWN = 60   # seconds to wait after a 429 before trying again


# ── ADK helpers ───────────────────────────────────────────────────────────────

async def _create_adk_session(session_id: str):
    await session_service.create_session(
        app_name="UrbanSenseApp", user_id=session_id, session_id=session_id
    )

def ensure_adk_session(session_id: str):
    if session_id in _adk_sessions:
        return
    try:
        asyncio.run(_create_adk_session(session_id))
    except Exception as e:
        if "already exists" not in str(e).lower() and "duplicate" not in str(e).lower():
            raise RuntimeError(f"Failed to initialize ADK session: {e}")
    _adk_sessions.add(session_id)


def build_message_with_context(question: str, session_id: str) -> str:
    """Prepend last 6 messages (3 exchanges) as context into the user message."""
    messages = get_session_messages(session_id)
    if not messages:
        return question

    recent = messages[-6:]   # 3 user+bot pairs — enough context, low token cost
    lines = ["[CONVERSATION HISTORY - use this for context]"]
    for msg in recent:
        role_label = "User" if msg["role"] == "user" else "Assistant"
        lines.append(f"{role_label}: {msg['text']}")
    lines.append("[END OF HISTORY]")
    lines.append("")
    lines.append(f"User's new message: {question}")
    return "\n".join(lines)


def extract_text(event):
    if not (hasattr(event, "content") and event.content and event.content.parts):
        return None
    for part in event.content.parts:
        if hasattr(part, "text") and part.text:
            return part.text
    return None


def extract_retry_delay(error_str: str) -> int:
    """
    Parse the retry delay from a 429 error message.
    Google tells us exactly how long to wait — we use that.
    Falls back to 60 seconds if we can't parse it.
    """
    match = re.search(r"retry in (\d+)", str(error_str), re.IGNORECASE)
    if match:
        return int(match.group(1)) + 2   # add 2s buffer
    return 60


def run_agent_with_retry(session_id: str, message_with_context: str, max_retries: int = 2):
    """
    Run the ADK agent with automatic retry on 429 rate limit errors.
    
    Strategy:
    - On first 429: wait the exact retry delay Google specifies, then retry once.
    - On second 429: give up and return a user-friendly error message.
    - Streams a status message during the wait so the user knows what's happening.
    
    Returns: (final_text, error_message)
    """
    global _last_rate_limit_hit

    for attempt in range(max_retries + 1):
        try:
            events = runner.run(
                session_id=session_id,
                user_id=session_id,
                new_message=Content(role="user", parts=[Part(text=message_with_context)]),
            )

            final_text = ""
            for event in events:
                if event.is_final_response():
                    text = extract_text(event)
                    if text:
                        final_text = text
                    break

            return final_text or "No response generated.", None

        except Exception as e:
            error_str = str(e)

            if "429" in error_str or "RESOURCE_EXHAUSTED" in error_str:
                _last_rate_limit_hit = time.time()
                retry_delay = extract_retry_delay(error_str)

                if attempt < max_retries:
                    logger.warning(
                        f"Rate limit hit (attempt {attempt + 1}). "
                        f"Waiting {retry_delay}s before retry…"
                    )
                    time.sleep(retry_delay)
                    continue   # retry
                else:
                    # All retries exhausted
                    return None, (
                        f"⚠️ The AI service is temporarily rate-limited "
                        f"(free tier: 5 requests/minute). "
                        f"Please wait {retry_delay} seconds and try again. "
                        f"For trip planning queries, the pipeline requires 8 API calls — "
                        f"try waiting 1 minute between trip planning requests."
                    )
            else:
                return None, f"Agent error: {error_str}"

    return None, "Max retries exceeded."


def prepare_session(session_id: str, user_id: str, question: str):
    create_or_get_session(session_id, user_id)
    set_session_title(session_id, question)
    save_message(session_id, user_id, "user", question)
    ensure_adk_session(session_id)


def is_rate_limited() -> int | None:
    """
    Returns seconds remaining in cooldown if we're rate limited, else None.
    Prevents hammering the API when we know we're in a cooldown window.
    """
    if _last_rate_limit_hit == 0:
        return None
    elapsed = time.time() - _last_rate_limit_hit
    remaining = _RATE_LIMIT_COOLDOWN - elapsed
    return int(remaining) if remaining > 0 else None


# ── Routes ────────────────────────────────────────────────────────────────────

@app.route("/")
def home():
    return jsonify({"status": "running", "app": "UrbanSense Chatbot"})


@app.route("/health")
def health():
    cooldown = is_rate_limited()
    return jsonify({
        "status": "healthy",
        "rate_limited": cooldown is not None,
        "cooldown_remaining_seconds": cooldown or 0,
    })


# ── /ask ─────────────────────────────────────────────────────────────────────
@app.route("/ask", methods=["POST"])
@require_auth
def ask():
    user_id = g.user_id
    data = request.get_json(silent=True)
    if not data:
        return jsonify({"error": "Invalid JSON body"}), 400

    question = (data.get("question") or "").strip()
    session_id = (data.get("session_id") or "").strip() or str(uuid.uuid4())
    if not question:
        return jsonify({"error": "No question provided"}), 400

    # Proactive rate limit check
    cooldown = is_rate_limited()
    if cooldown:
        return jsonify({
            "error": f"Rate limited. Please wait {cooldown} seconds before sending another request."
        }), 429

    try:
        prepare_session(session_id, user_id, question)
        message_with_context = build_message_with_context(question, session_id)

        bot_text, error = run_agent_with_retry(session_id, message_with_context)

        if error:
            save_message(session_id, user_id, "assistant", error)
            return jsonify({"session_id": session_id, "response": error})

        save_message(session_id, user_id, "assistant", bot_text)
        return jsonify({"session_id": session_id, "response": bot_text})

    except Exception as e:
        logger.error(f"Error in /ask: {e}")
        return jsonify({"error": str(e)}), 500


# ── /ask/stream ───────────────────────────────────────────────────────────────
@app.route("/ask/stream", methods=["POST"])
@require_auth
def ask_stream():
    user_id = g.user_id
    data = request.get_json(silent=True)
    if not data:
        return jsonify({"error": "Invalid JSON body"}), 400

    question = (data.get("question") or "").strip()
    session_id = (data.get("session_id") or "").strip() or str(uuid.uuid4())
    if not question:
        return jsonify({"error": "No question provided"}), 400

    def generate():
        yield f"data: {json.dumps({'type': 'session', 'session_id': session_id})}\n\n"

        # Proactive rate limit check — warn user before even trying
        cooldown = is_rate_limited()
        if cooldown:
            yield f"data: {json.dumps({'type': 'final', 'response': f'⚠️ Please wait {cooldown} seconds before sending another request (rate limit cooldown).'})}\n\n"
            yield f"data: {json.dumps({'type': 'done'})}\n\n"
            return

        try:
            prepare_session(session_id, user_id, question)
            message_with_context = build_message_with_context(question, session_id)
        except Exception as e:
            yield f"data: {json.dumps({'type': 'error', 'message': str(e)})}\n\n"
            return

        # For trip planning queries (which need 8 calls), warn the user upfront
        trip_keywords = ["trip", "travel", "plan", "visit", "itinerary", "tour", "vacation", "hotel"]
        is_trip_query = any(kw in question.lower() for kw in trip_keywords)

        if is_trip_query:
            yield f"data: {json.dumps({'type': 'partial', 'response': '🗺️ Planning your trip... This requires multiple AI steps and may take 30–60 seconds. Please wait...'})}\n\n"

        # Run with retry — this blocks but handles 429 automatically
        bot_text, error = run_agent_with_retry(session_id, message_with_context)

        response_text = error if error else (bot_text or "No response generated.")

        if not error:
            save_message(session_id, user_id, "assistant", response_text)

        yield f"data: {json.dumps({'type': 'final', 'response': response_text})}\n\n"
        yield f"data: {json.dumps({'type': 'done'})}\n\n"

    return Response(
        stream_with_context(generate()),
        mimetype="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


# ── /history/<session_id> ─────────────────────────────────────────────────────
@app.route("/history/<session_id>", methods=["GET"])
@require_auth
def get_history(session_id):
    user_id = g.user_id
    try:
        sessions = get_user_sessions(user_id)
        owned_ids = {s["session_id"] for s in sessions}
        if session_id not in owned_ids:
            return jsonify({"error": "Session not found or access denied."}), 403
        messages = get_session_messages(session_id)
        return jsonify({"session_id": session_id, "messages": messages})
    except Exception as e:
        logger.error(f"Error in /history: {e}")
        return jsonify({"error": str(e)}), 500


# ── /sessions ─────────────────────────────────────────────────────────────────
@app.route("/sessions", methods=["GET"])
@require_auth
def list_sessions():
    user_id = g.user_id
    try:
        sessions = get_user_sessions(user_id)
        return jsonify({"sessions": sessions})
    except Exception as e:
        logger.error(f"Error in /sessions: {e}")
        return jsonify({"error": str(e)}), 500


# ── /sessions/<id> DELETE ─────────────────────────────────────────────────────
@app.route("/sessions/<session_id>", methods=["DELETE"])
@require_auth
def remove_session(session_id):
    user_id = g.user_id
    try:
        deleted = delete_session(session_id, user_id)
        if deleted:
            _adk_sessions.discard(session_id)
            return jsonify({"deleted": True})
        return jsonify({"error": "Session not found or not yours."}), 404
    except Exception as e:
        logger.error(f"Error deleting session: {e}")
        return jsonify({"error": str(e)}), 500


if __name__ == "__main__":
    app.run(debug=False, use_reloader=False, host="0.0.0.0", port=5000)