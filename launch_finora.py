"""Windows desktop launcher. One loopback-only Uvicorn process, same browser origin."""
import json
import os
from pathlib import Path
import socket
import sys
import threading
import time
import urllib.request
import webbrowser

ROOT = Path(__file__).resolve().parent
PORT = 5173
URL = f'http://localhost:{PORT}/'

def main():
    os.chdir(ROOT)
    os.environ['FINORA_SERVE_UI'] = '1'
    os.environ['FINORA_AUTH_ENABLED'] = '0'  # local desktop mode stays loopback-only
    sys.path.insert(0, str(ROOT / 'backend'))
    if not (ROOT / 'dist' / 'index.html').is_file():
        print('Build missing. Run Start_Finora.cmd.')
        return 1
    # Vite may have bound IPv6 localhost instead of IPv4. Refuse either.
    try:
        with socket.create_connection(('::1', PORT), timeout=0.3):
            print('Port 5173 is occupied on IPv6. Stop the old Vite/Finora terminal with Ctrl+C.')
            return 1
    except OSError:
        pass
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        if os.name == 'nt':
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        sock.bind(('127.0.0.1', PORT))
        sock.listen(128)
    except OSError:
        sock.close()
        print('Port 5173 is occupied. Stop the old Vite/Finora terminal with Ctrl+C, then try again.')
        return 1
    stop = threading.Event()
    def open_browser():
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        for _ in range(100):
            if stop.is_set(): return
            try:
                with opener.open(f'http://127.0.0.1:{PORT}/api/desktop-status', timeout=0.5) as res:
                    data = json.load(res)
                if data.get('mode') == 'desktop' and data.get('version') == '6.0':
                    if not stop.is_set(): webbrowser.open(URL)
                    return
            except (OSError, ValueError):
                pass
            if stop.wait(0.2): return
        if not stop.is_set(): print('Open manually: '+URL)
    try:
        import uvicorn
        from main import app
        config = uvicorn.Config(app, host='127.0.0.1', port=PORT, proxy_headers=False)
        server = uvicorn.Server(config)
        print('Finora V6.0 | '+URL+' | Ctrl+C to stop. Keep this window open.', flush=True)
        threading.Thread(target=open_browser, daemon=True).start()
        server.run(sockets=[sock])
        return 0 if server.started else 1
    finally:
        stop.set()
        sock.close()

if __name__ == '__main__':
    raise SystemExit(main())
