"""SQLite account/session/cloud-ciphertext storage for Finora V6.0."""
from __future__ import annotations
import hashlib
import hmac
import os
import secrets
import sqlite3
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

PASSWORD_ITERATIONS = 600_000

def utc_now() -> datetime:
    return datetime.now(timezone.utc)

def iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).isoformat()

def db_path() -> Path:
    return Path(os.environ.get('FINORA_DB_PATH', './data/finora.sqlite3')).expanduser().resolve()

def connect() -> sqlite3.Connection:
    path = db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(str(path), timeout=15)
    db.row_factory = sqlite3.Row
    db.execute('PRAGMA foreign_keys=ON')
    db.execute('PRAGMA busy_timeout=15000')
    return db

def init_db() -> None:
    with connect() as db:
        db.execute('PRAGMA journal_mode=WAL')
        db.executescript('''
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          email TEXT NOT NULL UNIQUE COLLATE NOCASE,
          salt BLOB NOT NULL,
          password_hash BLOB NOT NULL,
          iterations INTEGER NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS sessions (
          token_hash TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          created_at TEXT NOT NULL,
          expires_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);
        CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON sessions(expires_at);
        CREATE TABLE IF NOT EXISTS cloud_backups (
          user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
          encrypted_payload TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          size_bytes INTEGER NOT NULL
        );
        ''')

def normalize_email(email: str) -> str:
    value = email.strip().lower()
    if len(value) > 254 or value.count('@') != 1 or any(ch.isspace() for ch in value):
        raise ValueError('Enter a valid email address.')
    local, domain = value.split('@', 1)
    if not local or not domain or '.' not in domain or domain.startswith('.') or domain.endswith('.'):
        raise ValueError('Enter a valid email address.')
    return value

def password_digest(password: str, salt: bytes, iterations: int = PASSWORD_ITERATIONS) -> bytes:
    return hashlib.pbkdf2_hmac('sha256', password.encode('utf-8'), salt, iterations, dklen=32)

def create_owner(email: str, password: str) -> None:
    normalized = normalize_email(email)
    if len(password) < 14 or len(password) > 256:
        raise ValueError('Use a password between 14 and 256 characters.')
    init_db()
    salt = secrets.token_bytes(16)
    digest = password_digest(password, salt)
    with connect() as db:
        count = db.execute('SELECT COUNT(*) AS n FROM users').fetchone()['n']
        if count:
            raise ValueError('An owner account already exists. Public registration is disabled.')
        db.execute('INSERT INTO users(id,email,salt,password_hash,iterations,created_at) VALUES(?,?,?,?,?,?)',
                   (str(uuid.uuid4()), normalized, salt, digest, PASSWORD_ITERATIONS, iso(utc_now())))

def bootstrap_render_owner() -> None:
    """Restore a single owner from runtime configuration, not a plaintext password."""
    email = normalize_email(os.environ.get('FINORA_OWNER_EMAIL', ''))
    try:
        salt_hex, digest_hex = os.environ.get('FINORA_OWNER_VERIFIER', '').split(':')
        salt, digest = bytes.fromhex(salt_hex), bytes.fromhex(digest_hex)
        if len(salt) != 16 or len(digest) != 32:
            raise ValueError
    except ValueError:
        raise RuntimeError('Missing or invalid FINORA_OWNER_VERIFIER.') from None
    init_db()
    with connect() as db:
        db.execute('BEGIN IMMEDIATE')
        rows = db.execute('SELECT * FROM users').fetchall()
        if len(rows) > 1:
            raise RuntimeError('Expected only one owner account.')
        if rows:
            row = rows[0]
            if row['email'] != email or bytes(row['salt']) != salt or bytes(row['password_hash']) != digest or row['iterations'] != PASSWORD_ITERATIONS:
                db.execute('DELETE FROM sessions')
                db.execute('UPDATE users SET email=?, salt=?, password_hash=?, iterations=? WHERE id=?', (email, salt, digest, PASSWORD_ITERATIONS, row['id']))
        else:
            db.execute('INSERT INTO users(id,email,salt,password_hash,iterations,created_at) VALUES(?,?,?,?,?,?)', (str(uuid.uuid4()), email, salt, digest, PASSWORD_ITERATIONS, iso(utc_now())))


def get_user(email: str):
    init_db()
    with connect() as db:
        return db.execute('SELECT * FROM users WHERE email=? COLLATE NOCASE', (email,)).fetchone()

def verify_password(user, password: str) -> bool:
    if user is None or len(password) > 256:
        return False
    candidate = password_digest(password, bytes(user['salt']), int(user['iterations']))
    return hmac.compare_digest(candidate, bytes(user['password_hash']))

def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode('ascii')).hexdigest()

def create_session(user_id: str, ttl_hours: int = 12) -> tuple[str, datetime]:
    init_db()
    token = secrets.token_urlsafe(48)
    expires = utc_now() + timedelta(hours=ttl_hours)
    with connect() as db:
        db.execute('DELETE FROM sessions WHERE expires_at < ?', (iso(utc_now()),))
        db.execute('INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES(?,?,?,?)',
                   (token_hash(token), user_id, iso(utc_now()), iso(expires)))
    return token, expires

def session_user(token: str):
    if not token or len(token) > 256 or not token.isascii():
        return None
    init_db()
    now = iso(utc_now())
    with connect() as db:
        row = db.execute('''SELECT users.id, users.email, sessions.expires_at
                            FROM sessions JOIN users ON users.id=sessions.user_id
                            WHERE sessions.token_hash=? AND sessions.expires_at>?''',
                         (token_hash(token), now)).fetchone()
        return row

def revoke_session(token: str) -> None:
    if not token:
        return
    init_db()
    with connect() as db:
        db.execute('DELETE FROM sessions WHERE token_hash=?', (token_hash(token),))

def save_cloud_backup(user_id: str, payload: str, size_bytes: int) -> str:
    init_db()
    updated = iso(utc_now())
    with connect() as db:
        db.execute('''INSERT INTO cloud_backups(user_id,encrypted_payload,updated_at,size_bytes)
                      VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET
                      encrypted_payload=excluded.encrypted_payload,
                      updated_at=excluded.updated_at,size_bytes=excluded.size_bytes''',
                   (user_id, payload, updated, size_bytes))
    return updated

def get_cloud_backup(user_id: str):
    init_db()
    with connect() as db:
        return db.execute('SELECT encrypted_payload,updated_at,size_bytes FROM cloud_backups WHERE user_id=?',
                          (user_id,)).fetchone()
