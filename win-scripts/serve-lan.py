#!/usr/bin/env python3
"""HTTPS server for playing on other devices on the home network (e.g. the iPad).

Serves the emulator build with the cross-origin isolation headers WASM threads need; browsers only
allow those threads in a secure context, hence HTTPS with a certificate from lan-cert/ (a local CA
made for this PC). Also serves:
  /ca.crt                 the local CA, to install on the iPad (removes the certificate warning)
  /games/<token>/         download links for the dumps in the ROM folder; <token> is a random secret
                          kept in lan-cert/token.txt so the dumps are not open to everyone on the network
usage: python -I serve-lan.py <site-dir> <rom-dir> [port]   (default port 8443)"""
import functools
import html
import http.server
import os
import secrets
import shutil
import ssl
import sys
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
CERT_DIR = os.path.join(HERE, 'lan-cert')
GAME_EXTS = ('.3ds', '.cci', '.cxi', '.app', '.3dsx', '.cia', '.zip', '.7z')


def load_token():
    path = os.path.join(CERT_DIR, 'token.txt')
    if os.path.exists(path):
        with open(path) as f:
            token = f.read().strip()
        if token:
            return token
    token = secrets.token_urlsafe(9)
    with open(path, 'w') as f:
        f.write(token)
    return token


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      '.wasm': 'application/wasm', '.js': 'text/javascript', '.mjs': 'text/javascript'}
    rom_dir = None
    token = None

    def end_headers(self):
        self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
        self.send_header('Cross-Origin-Embedder-Policy', 'require-corp')
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def send_bytes(self, body, content_type, extra=()):
        self.send_response(200)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(body)))
        for name, value in extra:
            self.send_header(name, value)
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(body)

    def games(self):
        return sorted(name for name in os.listdir(self.rom_dir)
                      if name.lower().endswith(GAME_EXTS) and os.path.isfile(os.path.join(self.rom_dir, name)))

    def do_POST(self):
        # /__report: performance summaries from pages opened with ?report=1, one JSON line each,
        # appended to reports/device-reports.jsonl next to this script.
        if self.path != '/__report':
            return self.send_error(404)
        length = int(self.headers.get('Content-Length', 0))
        if length <= 0 or length > 256 * 1024:
            return self.send_error(413)
        body = self.rfile.read(length).decode('utf-8', 'replace').replace('\n', ' ')
        os.makedirs(os.path.join(HERE, 'reports'), exist_ok=True)
        with open(os.path.join(HERE, 'reports', 'device-reports.jsonl'), 'a', encoding='utf-8') as f:
            f.write(f'{{"from":"{self.client_address[0]}","report":{body}}}\n')
        self.send_response(204)
        self.end_headers()
        return None

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        path = urllib.parse.unquote(self.path.split('?', 1)[0].split('#', 1)[0])
        if path == '/ca.crt':
            with open(os.path.join(CERT_DIR, 'ca.crt'), 'rb') as f:
                return self.send_bytes(f.read(), 'application/x-x509-ca-cert')
        prefix = f'/games/{self.token}/'
        if path.startswith('/games/'):
            if not path.startswith(prefix) and path != prefix[:-1]:
                return self.send_error(404)
            name = path[len(prefix):]
            if not name:
                rows = ''.join(
                    f'<li><a href="{urllib.parse.quote(n)}" download>{html.escape(n)}</a> '
                    f'<span>{os.path.getsize(os.path.join(self.rom_dir, n)) / 2**20:.0f} MB</span></li>'
                    for n in self.games())
                page = f'''<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Giochi</title><style>body{{font:16px system-ui;background:#111418;color:#e8eaed;padding:16px;max-width:600px;margin:auto}}
a{{color:#8ab4f8;font-size:1.1rem}}li{{margin:14px 0}}span{{color:#9aa0a6}}</style>
<h1>Your games</h1><p>Tap to download to the Files app, then open it from the emulator with “Open ROM…”.</p>
<ul>{rows}</ul><p><a href="/">→ Open the emulator</a></p>'''
                return self.send_bytes(page.encode(), 'text/html; charset=utf-8')
            if name not in self.games():
                return self.send_error(404)
            full = os.path.join(self.rom_dir, name)
            size = os.path.getsize(full)
            self.send_response(200)
            self.send_header('Content-Type', 'application/octet-stream')
            self.send_header('Content-Length', str(size))
            self.send_header('Content-Disposition', f"attachment; filename*=UTF-8''{urllib.parse.quote(name)}")
            self.end_headers()
            if self.command != 'HEAD':
                with open(full, 'rb') as f:
                    try:
                        shutil.copyfileobj(f, self.wfile, 1 << 20)
                    except (BrokenPipeError, ConnectionResetError, ssl.SSLError):
                        pass
            return None
        return super().do_GET()

    def log_message(self, fmt, *args):
        if '/games/' in self.path or self.path == '/ca.crt':
            sys.stdout.write(f'{self.client_address[0]} {self.command} {self.path.split("/")[-1] or "list"}\n')
            sys.stdout.flush()


if __name__ == '__main__':
    if len(sys.argv) < 3 or not os.path.isdir(sys.argv[1]) or not os.path.isdir(sys.argv[2]):
        sys.exit(__doc__)
    port = int(sys.argv[3]) if len(sys.argv) > 3 else 8443
    Handler.rom_dir = os.path.abspath(sys.argv[2])
    Handler.token = load_token()
    server = http.server.ThreadingHTTPServer(
        ('0.0.0.0', port), functools.partial(Handler, directory=os.path.abspath(sys.argv[1])))
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(os.path.join(CERT_DIR, 'server.crt'), os.path.join(CERT_DIR, 'server.key'))
    server.socket = context.wrap_socket(server.socket, server_side=True)
    print(f'emulator:  https://192.168.137.1:{port}/', flush=True)
    print(f'games:     https://192.168.137.1:{port}/games/{Handler.token}/', flush=True)
    print(f'CA cert:   https://192.168.137.1:{port}/ca.crt', flush=True)
    server.serve_forever()
