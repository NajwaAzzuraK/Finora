"""Private, single-owner authentication and opaque encrypted cloud-backup API."""
from __future__ import annotations
import base64
import json
import os
import re
import time
from collections import defaultdict, deque
from threading import Lock
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
try:
    from .auth_store import (create_session, get_cloud_backup, get_user, revoke_session,
                             save_cloud_backup, session_user, verify_password)
except ImportError:
    from auth_store import (create_session, get_cloud_backup, get_user, revoke_session,
                            save_cloud_backup, session_user, verify_password)

router = APIRouter()
COOKIE = 'finora_session'
MAX_CLOUD_BYTES = 16 * 1024 * 1024
login_attempts: dict[str, deque[float]] = defaultdict(deque)
login_lock = Lock()

def render_mode() -> bool:
    return os.environ.get('RENDER', '').lower() == 'true' or bool(os.environ.get('RENDER_EXTERNAL_HOSTNAME')) or os.environ.get('FINORA_RENDER_FREE') == '1'

def cloud_enabled() -> bool:
    return auth_enabled() and not render_mode()

def require_cloud():
    if not cloud_enabled():
        raise HTTPException(503, 'Cloud backup is disabled on ephemeral hosting. Export an encrypted file instead.')

def auth_enabled() -> bool:
    return os.environ.get('FINORA_AUTH_ENABLED', '0').strip() == '1'

def require_enabled():
    if not auth_enabled():
        raise HTTPException(404, 'Private account mode is not enabled.')

def public_origin() -> str:
    return (os.environ.get('RENDER_EXTERNAL_URL', '') if render_mode() else os.environ.get('FINORA_PUBLIC_ORIGIN', '')).strip().rstrip('/')

def check_origin(request: Request):
    expected = public_origin()
    supplied = request.headers.get('origin', '').strip().rstrip('/')
    if not expected or not supplied or supplied != expected:
        raise HTTPException(403, 'Request origin is not allowed.')

def cookie_secure() -> bool:
    return render_mode() or os.environ.get('FINORA_COOKIE_SECURE', '1').strip() == '1'

def session_ttl() -> int:
    try:
        return max(1, min(72, int(os.environ.get('FINORA_SESSION_TTL_HOURS', '12'))))
    except ValueError:
        return 12

def current_user(request: Request):
    require_enabled()
    token = request.cookies.get(COOKIE, '')
    row = session_user(token)
    if row is None:
        raise HTTPException(401, 'Please sign in again.')
    return {'id': row['id'], 'email': row['email']}

def throttle_key(request: Request, email: str) -> str:
    # Rate-limit by client IP so changing email strings cannot bypass the throttle.
    return request.client.host if request.client else 'unknown'

def check_login_limit(key: str):
    now = time.monotonic()
    with login_lock:
        q = login_attempts[key]
        while q and now - q[0] > 900:
            q.popleft()
        if len(q) >= 5:
            raise HTTPException(429, 'Too many sign-in attempts. Wait 15 minutes and try again.')

def record_failed_login(key: str):
    with login_lock:
        login_attempts[key].append(time.monotonic())

def clear_login_attempts(key: str):
    with login_lock:
        login_attempts.pop(key, None)

class LoginBody(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=256)

@router.get('/api/auth/status')
def auth_status():
    enabled = auth_enabled()
    return {'authEnabled': enabled, 'cloudBackupEnabled': cloud_enabled(), 'sessionTtlHours': session_ttl()}

@router.post('/api/auth/login')
def login(body: LoginBody, request: Request, response: Response):
    require_enabled(); check_origin(request)
    email = body.email.strip().lower()
    key = throttle_key(request, email)
    check_login_limit(key)
    user = get_user(email)
    if not verify_password(user, body.password):
        record_failed_login(key)
        raise HTTPException(401, 'Email or password is incorrect.')
    clear_login_attempts(key)
    token, expires = create_session(user['id'], session_ttl())
    response.set_cookie(COOKIE, token, max_age=session_ttl()*3600, expires=expires,
                        httponly=True, secure=cookie_secure(), samesite='strict', path='/')
    return {'ok': True, 'email': user['email'], 'expiresAt': expires.isoformat()}

@router.get('/api/auth/me')
def me(user=Depends(current_user)):
    return {'email': user['email']}

@router.post('/api/auth/logout')
def logout(request: Request, response: Response, user=Depends(current_user)):
    check_origin(request)
    token = request.cookies.get(COOKIE, '')
    revoke_session(token)
    response.delete_cookie(COOKIE, path='/', secure=cookie_secure(), httponly=True, samesite='strict')
    return {'ok': True}

def validate_envelope(raw) -> tuple[str, int]:
    if not isinstance(raw, dict):
        raise HTTPException(400, 'Encrypted backup envelope must be an object.')
    if raw.get('format') != 'finora-encrypted-backup' or raw.get('version') != 1 or raw.get('cipher') != 'AES-256-GCM' or raw.get('kdf') != 'PBKDF2-SHA-256' or raw.get('iterations') != 310000:
        raise HTTPException(400, 'Unsupported encrypted backup format.')
    if not isinstance(raw.get('createdAt'), str) or not raw['createdAt']:
        raise HTTPException(400, 'Encrypted backup timestamp is missing.')
    try:
        datetime.fromisoformat(raw['createdAt'].replace('Z', '+00:00'))
        salt = base64.b64decode(raw.get('salt', ''), validate=True)
        iv = base64.b64decode(raw.get('iv', ''), validate=True)
        ciphertext = base64.b64decode(raw.get('ciphertext', ''), validate=True)
    except Exception as exc:
        raise HTTPException(400, 'Encrypted backup binary fields are invalid.') from exc
    if len(salt) != 16 or len(iv) != 12 or len(ciphertext) < 16 or len(ciphertext) > 10*1024*1024:
        raise HTTPException(400, 'Encrypted backup fields exceed supported limits.')
    packed = json.dumps(raw, separators=(',', ':'), ensure_ascii=False)
    size = len(packed.encode('utf-8'))
    if size > MAX_CLOUD_BYTES:
        raise HTTPException(413, 'Encrypted backup is larger than 12 MB.')
    return packed, size

@router.get('/api/cloud-backup/meta')
def cloud_backup_meta(user=Depends(current_user)):
    require_cloud()
    row = get_cloud_backup(user['id'])
    if row is None:
        return {'hasBackup': False, 'updatedAt': None, 'sizeBytes': 0}
    return {'hasBackup': True, 'updatedAt': row['updated_at'], 'sizeBytes': row['size_bytes']}

@router.put('/api/cloud-backup')
async def cloud_backup_upload(request: Request, user=Depends(current_user)):
    require_cloud()
    check_origin(request)
    length = request.headers.get('content-length')
    if length and length.isdigit() and int(length) > MAX_CLOUD_BYTES:
        raise HTTPException(413, 'Encrypted backup is larger than 12 MB.')
    body = await request.body()
    if len(body) > MAX_CLOUD_BYTES:
        raise HTTPException(413, 'Encrypted backup is larger than 12 MB.')
    try:
        parsed = json.loads(body)
    except Exception as exc:
        raise HTTPException(400, 'Invalid JSON request.') from exc
    if not isinstance(parsed, dict) or set(parsed) != {'backup'}:
        raise HTTPException(400, 'Expected one encrypted backup envelope.')
    packed, size = validate_envelope(parsed['backup'])
    updated = save_cloud_backup(user['id'], packed, size)
    return {'ok': True, 'updatedAt': updated, 'sizeBytes': size,
            'storage': 'encrypted-client-side-ciphertext'}

@router.get('/api/cloud-backup/download')
def cloud_backup_download(user=Depends(current_user)):
    require_cloud()
    row = get_cloud_backup(user['id'])
    if row is None:
        raise HTTPException(404, 'No encrypted cloud backup has been uploaded yet.')
    try:
        backup = json.loads(row['encrypted_payload'])
    except Exception as exc:
        raise HTTPException(500, 'Stored backup could not be read.') from exc
    return {'backup': backup, 'updatedAt': row['updated_at'], 'sizeBytes': row['size_bytes']}
