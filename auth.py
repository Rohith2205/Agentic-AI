from functools import wraps
from flask import request, jsonify, g
import jwt
import os
import logging

logger = logging.getLogger(__name__)

# ── Config ────────────────────────────────────────────────────────────────────
# These must match exactly what your friend's auth server uses.
# Set them in your .env file:
#
#   JWT_SECRET=<the shared secret your friend uses to sign tokens>
#   JWT_ALGORITHM=HS256          # or RS256 if using public/private keys
#   JWT_USER_ID_FIELD=sub        # the claim name that holds the user id
#                                  (common values: "sub", "user_id", "id")

JWT_SECRET         = os.environ.get("JWT_SECRET", "")
JWT_ALGORITHM      = os.environ.get("JWT_ALGORITHM", "HS256")
JWT_USER_ID_FIELD  = os.environ.get("JWT_USER_ID_FIELD", "sub")


# ── Decorator ─────────────────────────────────────────────────────────────────

def require_auth(f):
    """
    Decorator that validates a Bearer JWT on every protected route.

    On success  → sets g.user_id (str) and g.jwt_payload (dict)
    On failure  → returns 401 JSON immediately

    Usage:
        @app.route("/ask", methods=["POST"])
        @require_auth
        def ask():
            user_id = g.user_id   # always available here
            ...
    """
    @wraps(f)
    def decorated(*args, **kwargs):
        user_id, error = _extract_user_id(request)
        if error:
            return jsonify({"error": error}), 401
        g.user_id = user_id
        return f(*args, **kwargs)
    return decorated


# ── Internal helpers ──────────────────────────────────────────────────────────

def _extract_user_id(req) -> tuple[str | None, str | None]:
    """
    Returns (user_id, None) on success or (None, error_message) on failure.
    Reads the Authorization header: "Bearer <token>"
    """
    auth_header = req.headers.get("Authorization", "")

    if not auth_header.startswith("Bearer "):
        return None, "Missing or malformed Authorization header. Expected: Bearer <token>"

    token = auth_header[7:].strip()

    if not JWT_SECRET:
        # Dev safety net — fail loudly if secret isn't configured
        logger.error("JWT_SECRET is not set. Auth will always fail.")
        return None, "Server misconfiguration: JWT_SECRET not set."

    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        g.jwt_payload = payload

        user_id = str(payload.get(JWT_USER_ID_FIELD, "")).strip()
        if not user_id:
            return None, f"JWT payload missing '{JWT_USER_ID_FIELD}' claim."

        return user_id, None

    except jwt.ExpiredSignatureError:
        return None, "Token has expired."
    except jwt.InvalidTokenError as e:
        logger.warning(f"Invalid JWT: {e}")
        return None, f"Invalid token: {e}"


def get_optional_user_id(req) -> str | None:
    """
    Non-blocking version — returns user_id or None.
    Use on routes where auth is optional.
    """
    user_id, _ = _extract_user_id(req)
    return user_id