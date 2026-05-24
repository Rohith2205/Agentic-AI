from pymongo import MongoClient, ASCENDING, DESCENDING
from pymongo.errors import ConnectionFailure
from datetime import datetime, timezone
import os
import logging

logger = logging.getLogger(__name__)

# ── Connection ────────────────────────────────────────────────────────────────
_client = None
_db = None

def get_db():
    global _client, _db
    if _db is not None:
        return _db

    mongo_uri = os.environ.get("MONGODB_URI")
    if not mongo_uri:
        raise RuntimeError("MONGODB_URI environment variable is not set.")

    try:
        _client = MongoClient(mongo_uri, serverSelectionTimeoutMS=5000)
        _client.admin.command("ping")          # Verify connection
        _db = _client[os.environ.get("MONGODB_DB_NAME", "urbansense")]
        _ensure_indexes(_db)
        logger.info("MongoDB connected successfully.")
        return _db
    except ConnectionFailure as e:
        raise RuntimeError(f"MongoDB connection failed: {e}")


def _ensure_indexes(db):
    """Create indexes once on startup for fast lookups."""
    # sessions: look up by user_id, sorted by created_at
    db.sessions.create_index([("user_id", ASCENDING), ("created_at", DESCENDING)])
    db.sessions.create_index([("session_id", ASCENDING)], unique=True)

    # messages: look up all messages in a session, in order
    db.messages.create_index([("session_id", ASCENDING), ("timestamp", ASCENDING)])
    db.messages.create_index([("user_id", ASCENDING)])


# ── Session helpers ───────────────────────────────────────────────────────────

def create_or_get_session(session_id: str, user_id: str) -> dict:
    """
    Upsert a session document. Returns the session doc.
    A session stores metadata; messages live in their own collection.
    """
    db = get_db()
    now = datetime.now(timezone.utc)

    db.sessions.update_one(
        {"session_id": session_id},
        {
            "$setOnInsert": {
                "session_id": session_id,
                "user_id": user_id,
                "created_at": now,
            },
            "$set": {"last_active": now},
        },
        upsert=True,
    )
    return db.sessions.find_one({"session_id": session_id})


def get_user_sessions(user_id: str, limit: int = 20) -> list:
    """Return the most recent sessions for a user (metadata only)."""
    db = get_db()
    cursor = (
        db.sessions.find(
            {"user_id": user_id},
            {"_id": 0, "session_id": 1, "created_at": 1, "last_active": 1, "title": 1},
        )
        .sort("last_active", DESCENDING)
        .limit(limit)
    )
    return list(cursor)


def set_session_title(session_id: str, title: str):
    """Optionally store the first user message as the session title."""
    db = get_db()
    db.sessions.update_one(
        {"session_id": session_id, "title": {"$exists": False}},
        {"$set": {"title": title[:80]}},   # cap at 80 chars
    )


# ── Message helpers ───────────────────────────────────────────────────────────

def save_message(session_id: str, user_id: str, role: str, text: str):
    """
    Save a single message.
    role must be 'user' or 'assistant'.
    """
    db = get_db()
    db.messages.insert_one(
        {
            "session_id": session_id,
            "user_id": user_id,
            "role": role,                          # 'user' | 'assistant'
            "text": text,
            "timestamp": datetime.now(timezone.utc),
        }
    )


def get_session_messages(session_id: str) -> list:
    """Return all messages for a session in chronological order."""
    db = get_db()
    cursor = db.messages.find(
        {"session_id": session_id},
        {"_id": 0, "role": 1, "text": 1, "timestamp": 1},
    ).sort("timestamp", ASCENDING)

    return [
        {
            "role": doc["role"],
            "text": doc["text"],
            "timestamp": doc["timestamp"].isoformat(),
        }
        for doc in cursor
    ]


def delete_session(session_id: str, user_id: str) -> bool:
    """Delete a session and all its messages (ownership checked)."""
    db = get_db()
    result = db.sessions.delete_one({"session_id": session_id, "user_id": user_id})
    if result.deleted_count:
        db.messages.delete_many({"session_id": session_id})
        return True
    return False