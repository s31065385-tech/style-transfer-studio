
import os
import io
import re
import sqlite3
from functools import wraps
from pathlib import Path

import requests
from flask import Flask, request, jsonify, send_file
from werkzeug.security import generate_password_hash, check_password_hash
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address
from flask_cors import CORS
from dotenv import load_dotenv

# Always load the .env file located beside this app.py
ENV_FILE = Path(__file__).resolve().parent / ".env"
load_dotenv(dotenv_path=ENV_FILE, override=True)

app = Flask(__name__)
limiter = Limiter(get_remote_address, app=app, default_limits=[])
app.config["MAX_CONTENT_LENGTH"] = 31 * 1024 * 1024
APP_SECRET_KEY = os.getenv("APP_SECRET_KEY", "")
if not APP_SECRET_KEY and (os.getenv("FLASK_ENV") == "production" or os.getenv("RENDER")) :
    raise RuntimeError("APP_SECRET_KEY must be set in production.")
TOKEN_SERIALIZER = URLSafeTimedSerializer(APP_SECRET_KEY or "local-development-only-change-me", salt="style-transfer-auth")
TOKEN_MAX_AGE = 60 * 60 * 12  # 12 hours
DB_PATH = os.getenv("DB_PATH", str(Path(__file__).resolve().parent / "users.sqlite3"))

def db_connection():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    Path(DB_PATH).parent.mkdir(parents=True, exist_ok=True)
    with db_connection() as conn:
        conn.execute("""CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE COLLATE NOCASE,
            password_hash TEXT NOT NULL,
            token_version INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )""")
        columns = {row[1] for row in conn.execute("PRAGMA table_info(users)").fetchall()}
        if "token_version" not in columns:
            conn.execute("ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0")

def issue_token(user_id):
    with db_connection() as conn:
        user = conn.execute("SELECT token_version FROM users WHERE id = ?", (user_id,)).fetchone()
    return TOKEN_SERIALIZER.dumps({"user_id": user_id, "token_version": user["token_version"]})

def current_user():
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        return None
    try:
        payload = TOKEN_SERIALIZER.loads(auth[7:], max_age=TOKEN_MAX_AGE)
    except (BadSignature, SignatureExpired):
        return None
    with db_connection() as conn:
        user = conn.execute("SELECT id, name, email, token_version FROM users WHERE id = ?", (payload.get("user_id"),)).fetchone()
        if not user or user["token_version"] != payload.get("token_version"):
            return None
        return user

def login_required(fn):
    @wraps(fn)
    def wrapped(*args, **kwargs):
        user = current_user()
        if not user:
            return jsonify({"error": "Please sign in to continue.", "code": "AUTH_REQUIRED"}), 401
        request.current_user = user
        return fn(*args, **kwargs)
    return wrapped

init_db()

# Environment configuration
API_KEY = os.getenv("TRYONCLOUD_API_KEY", "").strip()

def get_mock_mode():
    value = os.getenv("TRYONCLOUD_MOCK", "true")
    return value.strip().lower() in ("true", "1", "yes", "on")

MOCK_MODE = get_mock_mode()

FRONTEND_ORIGIN = os.getenv(
    "FRONTEND_ORIGIN",
    "http://localhost:5173"
)

CORS(
    app,
    resources={
        r"/api/*": {
            "origins": [FRONTEND_ORIGIN, "http://localhost:5173", "http://127.0.0.1:5173"],
            "allow_headers": ["Content-Type", "Authorization"],
            "methods": ["GET", "POST", "OPTIONS"]
        }
    }
)

# TryOnCloud API
TRYON_URL = "https://www.tryoncloud.com/api/v1/generate"


@app.post("/api/auth/signup")
@limiter.limit("5 per minute")
def signup():
    data = request.get_json(silent=True) or {}
    name = str(data.get("name", "")).strip()
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))
    if len(name) < 2 or len(name) > 80:
        return jsonify({"error": "Please enter a name between 2 and 80 characters."}), 400
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        return jsonify({"error": "Please enter a valid email address."}), 400
    if len(password) < 8:
        return jsonify({"error": "Password must be at least 8 characters."}), 400
    try:
        with db_connection() as conn:
            cur = conn.execute(
                "INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)",
                (name, email, generate_password_hash(password))
            )
            user_id = cur.lastrowid
    except sqlite3.IntegrityError:
        return jsonify({"error": "An account with this email already exists. Please sign in."}), 409
    return jsonify({"token": issue_token(user_id), "user": {"id": user_id, "name": name, "email": email}}), 201

@app.post("/api/auth/login")
@limiter.limit("5 per minute")
def login():
    data = request.get_json(silent=True) or {}
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))
    with db_connection() as conn:
        user = conn.execute("SELECT id, name, email, password_hash FROM users WHERE email = ?", (email,)).fetchone()
    if not user or not check_password_hash(user["password_hash"], password):
        return jsonify({"error": "Email or password is incorrect."}), 401
    return jsonify({"token": issue_token(user["id"]), "user": {"id": user["id"], "name": user["name"], "email": user["email"]}})

@app.get("/api/auth/me")
@login_required
def auth_me():
    user = request.current_user
    return jsonify({"user": {"id": user["id"], "name": user["name"], "email": user["email"]}})

@app.post("/api/auth/logout")
@login_required
def logout():
    # Incrementing the version revokes all existing tokens for this account.
    with db_connection() as conn:
        conn.execute("UPDATE users SET token_version = token_version + 1 WHERE id = ?", (request.current_user["id"],))
    return jsonify({"ok": True})

@app.get("/api/health")
def health():
    return jsonify({
        "ok": True,
        "provider": "TryOnCloud",
        "configured": bool(API_KEY),
        "mock": MOCK_MODE
    })


@app.post("/api/try-on")
@login_required
def try_on():

    if not API_KEY:
        return jsonify({
            "error": "API key missing. Check backend/.env",
            "code": "API_KEY_MISSING"
        }), 503

    person = request.files.get("person_image")
    garment = request.files.get("garment_image")

    if not person or not garment:
        return jsonify({
            "error": "Both person_image and garment_image are required."
        }), 400

    person_bytes = person.read()
    garment_bytes = garment.read()

    if not person_bytes or not garment_bytes:
        return jsonify({
            "error": "Uploaded image is empty."
        }), 400

    files = {
        "person_image": (
            person.filename or "person.jpg",
            io.BytesIO(person_bytes),
            person.mimetype or "image/jpeg"
        ),
        "garment_image": (
            garment.filename or "garment.jpg",
            io.BytesIO(garment_bytes),
            garment.mimetype or "image/jpeg"
        )
    }

    headers = {
        "X-API-KEY": API_KEY
    }

    params = {}

    # Only send mock parameter when mock mode is enabled
    if MOCK_MODE:
        params["mock"] = "true"

    try:
        response = requests.post(
            TRYON_URL,
            headers=headers,
            files=files,
            params=params,
            timeout=(15, 120)
        )

        response.raise_for_status()

    except requests.Timeout:
        return jsonify({
            "error": "TryOnCloud request timed out.",
            "code": "REQUEST_TIMEOUT"
        }), 504

    except requests.RequestException as exc:

        status = (
            exc.response.status_code
            if exc.response is not None
            else 502
        )

        try:
            detail = exc.response.json() if exc.response is not None else {}
        except ValueError:
            detail = {}

        if not isinstance(detail, dict):
            detail = {}

        return jsonify({
            "error": detail.get(
                "error",
                "TryOnCloud API request failed."
            ),
            "code": detail.get(
                "code",
                "PROVIDER_ERROR"
            ),
            "provider_status": status,
            "request_id": (
                exc.response.headers.get("X-Request-Id")
                if exc.response is not None
                else None
            )
        }), status if 400 <= status < 600 else 502

    content_type = response.headers.get(
        "Content-Type", ""
    ).split(";")[0].strip().lower()

    if not content_type.startswith("image/"):
        return jsonify({
            "error": "TryOnCloud did not return an image.",
            "code": "INVALID_PROVIDER_RESPONSE"
        }), 502

    return send_file(
        io.BytesIO(response.content),
        mimetype=content_type,
        as_attachment=False,
        download_name="virtual-try-on.png"
    )


if __name__ == "__main__":

    print("--------------------------------")
    print("SMART TRIAL ROOM BACKEND")
    print("--------------------------------")
    print("API configured:", bool(API_KEY))
    print("Mock mode:", MOCK_MODE)
    print("API endpoint:", TRYON_URL)
    print("--------------------------------")

    app.run(
        host="0.0.0.0",
        port=int(os.getenv("PORT", "5000")),
        debug=os.getenv("FLASK_DEBUG", "false").lower() == "true"
    )
