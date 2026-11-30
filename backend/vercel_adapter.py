"""File-based Vercel Functions adapter; no account DB or financial records.
Vercel Authentication (All Deployments) is the actual access boundary.
FINORA_VERCEL_READY is an operator readiness switch, not authentication.
"""
import json
import os
from http.server import BaseHTTPRequestHandler
from urllib.parse import urlsplit, parse_qs


def ready():
    return os.environ.get('FINORA_VERCEL_READY') == '1'


def response_for(operation, query):
    if not ready():
        return 503, {'detail': 'Workspace not enabled. Configure Vercel Authentication for All Deployments first.'}
    if operation == 'status':
        return 200, {'authEnabled': False, 'cloudBackupEnabled': False, 'platformAuth': 'vercel'}
    # Never initialize the old SQLite login or desktop static-file server here.
    if any(os.environ.get(k) == '1' for k in ('FINORA_AUTH_ENABLED', 'FINORA_RENDER_FREE', 'FINORA_SERVE_UI')):
        return 503, {'detail': 'Remove legacy Render/desktop variables from this Vercel project.'}
    from fastapi import HTTPException
    from backend import main
    params = parse_qs(query, keep_blank_values=True, max_num_fields=20)
    def arg(key, default=None):
        values = params.get(key, [])
        if len(values) > 1: raise HTTPException(400, 'Duplicate parameter.')
        if values: return values[0]
        if default is not None: return default
        raise HTTPException(400, 'Missing required parameter.')
    try:
        if operation == 'prices': result = main.prices(arg('symbol'), arg('period', '1y'))
        elif operation == 'risk-prices': result = main.risk_prices(arg('symbols'), arg('period', '1y'))
        elif operation == 'fundamentals': result = main.fundamentals(arg('symbol'))
        elif operation == 'dividends': result = main.dividends(arg('symbol'), arg('period', '5y'))
        else: return 404, {'detail': 'Unknown route.'}
        return 200, result
    except HTTPException as exc:
        return exc.status_code, {'detail': str(exc.detail)}


def make_handler(operation):
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            try:
                status, data = response_for(operation, urlsplit(self.path).query)
                body = json.dumps(data, allow_nan=False).encode('utf-8')
            except ValueError:
                status, body = 400, b'{"detail":"Invalid request parameters."}'
            except Exception:
                status, body = 502, b'{"detail":"Market service unavailable."}'
            self.send_response(status)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
    return Handler
