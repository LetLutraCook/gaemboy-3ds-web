#!/usr/bin/env python3
"""Serve a directory on 127.0.0.1 only, with the cross-origin isolation headers that WASM threads need
(COOP/COEP/CORP -> SharedArrayBuffer), the .wasm MIME type, and no caching.
Same headers as gaemboy-3ds-web/azahar-web/scripts/serve.py, which listens on every interface instead.
usage: python -I serve-coi.py <directory> [port] [rom-dir]   (default port 8766)
rom-dir, for local testing only, is served read-only at /_roms/<file name>."""
import functools
import http.server
import os
import sys


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      '.wasm': 'application/wasm', '.js': 'text/javascript', '.mjs': 'text/javascript'}

    rom_dir = None

    def translate_path(self, path):
        clean = path.split('?', 1)[0].split('#', 1)[0]
        if self.rom_dir and clean.startswith('/_roms/'):
            return os.path.join(self.rom_dir, os.path.basename(clean))
        return super().translate_path(path)

    dump_dir = None

    def do_POST(self):
        # Test-only sink: POST /__dump?name=<file> stores the body under dump_dir (shader sources, logs).
        if not self.dump_dir or not self.path.startswith('/__dump'):
            self.send_response(404); self.end_headers(); return
        name = os.path.basename(self.path.split('name=', 1)[-1].split('&', 1)[0]) or 'dump.txt'
        body = self.rfile.read(int(self.headers.get('Content-Length', 0)))
        os.makedirs(self.dump_dir, exist_ok=True)
        with open(os.path.join(self.dump_dir, name), 'wb') as f:
            f.write(body)
        self.send_response(204); self.end_headers()

    def end_headers(self):
        self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
        self.send_header('Cross-Origin-Embedder-Policy', 'require-corp')
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def log_message(self, fmt, *args):
        pass


if __name__ == '__main__':
    if len(sys.argv) < 2 or not os.path.isdir(sys.argv[1]):
        sys.exit(__doc__)
    root = os.path.abspath(sys.argv[1])
    port = int(sys.argv[2]) if len(sys.argv) > 2 else 8766
    if len(sys.argv) > 3:
        Handler.rom_dir = os.path.abspath(sys.argv[3])
    if len(sys.argv) > 4:
        Handler.dump_dir = os.path.abspath(sys.argv[4])
    server = http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(Handler, directory=root))
    print(f'serving {root} on http://127.0.0.1:{port}/', flush=True)
    server.serve_forever()
