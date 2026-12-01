"""Shared dispatcher for Finora's file-based Vercel Python Functions."""
import json
import os
from urllib.parse import urlsplit, parse_qs


def ready():
    return os.environ.get("FINORA_VERCEL_READY") == "1"


def response_for(operation, query):
    if not ready():
        return 503, {
            "detail": "Workspace not enabled. Configure Vercel Authentication for All Deployments first."
        }

    if operation == "status":
        return 200, {
            "authEnabled": False,
            "cloudBackupEnabled": False,
            "platformAuth": "vercel",
        }

    # Do not allow legacy Render/desktop authentication modes on Vercel.
    if any(
        os.environ.get(key) == "1"
        for key in ("FINORA_AUTH_ENABLED", "FINORA_RENDER_FREE", "FINORA_SERVE_UI")
    ):
        return 503, {
            "detail": "Remove legacy Render/desktop variables from this Vercel project."
        }

    from fastapi import HTTPException
    from backend import main

    params = parse_qs(query, keep_blank_values=True, max_num_fields=20)

    def arg(key, default=None):
        values = params.get(key, [])
        if len(values) > 1:
            raise HTTPException(400, "Duplicate parameter.")
        if values:
            return values[0]
        if default is not None:
            return default
        raise HTTPException(400, "Missing required parameter.")

    try:
        if operation == "prices":
            result = main.prices(arg("symbol"), arg("period", "1y"))
        elif operation == "risk-prices":
            result = main.risk_prices(arg("symbols"), arg("period", "1y"))
        elif operation == "fundamentals":
            result = main.fundamentals(arg("symbol"))
        elif operation == "dividends":
            result = main.dividends(arg("symbol"), arg("period", "5y"))
        else:
            return 404, {"detail": "Unknown route."}
        return 200, result
    except HTTPException as exc:
        return exc.status_code, {"detail": str(exc.detail)}


def dispatch(request_handler, operation):
    """Write a JSON response from a statically declared Vercel handler class."""
    try:
        status, data = response_for(operation, urlsplit(request_handler.path).query)
        body = json.dumps(data, allow_nan=False).encode("utf-8")
    except ValueError:
        status = 400
        body = b'{"detail":"Invalid request parameters."}'
    except Exception as exc:
        print(f"Finora Vercel function failed ({operation}): {type(exc).__name__}", flush=True)
        status = 502
        body = b'{"detail":"Market service unavailable."}'

    request_handler.send_response(status)
    request_handler.send_header("Content-Type", "application/json; charset=utf-8")
    request_handler.send_header("Cache-Control", "no-store")
    request_handler.send_header("X-Content-Type-Options", "nosniff")
    request_handler.send_header("Content-Length", str(len(body)))
    request_handler.end_headers()
    request_handler.wfile.write(body)
