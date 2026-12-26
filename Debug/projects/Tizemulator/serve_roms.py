#!/usr/bin/env python3
"""Serve uma pasta de ROMs na rede local, com CORS, para a TV.
Uso:  python3 serve_roms.py /caminho/das/roms 8000
"""
import sys, os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

class H(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        super().end_headers()

folder = sys.argv[1] if len(sys.argv) > 1 else "."
port = int(sys.argv[2]) if len(sys.argv) > 2 else 8000
os.chdir(folder)
print(f"Servindo {os.path.abspath(folder)} em http://0.0.0.0:{port}")
ThreadingHTTPServer(("0.0.0.0", port), H).serve_forever()
