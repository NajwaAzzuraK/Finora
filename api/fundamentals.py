from http.server import BaseHTTPRequestHandler
from backend.vercel_adapter import dispatch


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        dispatch(self, "fundamentals")
