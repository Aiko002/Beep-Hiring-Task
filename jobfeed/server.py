"""HTTP endpoint for the job search: GET /jobs?city=Pune&q=analyst

Run from the repo root:  python -m jobfeed.server
Listens on http://127.0.0.1:8000 (set HOST / PORT to change it).
Uses only the Python standard library, so there is nothing to install.
"""
import json, os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from jobfeed.feed import load, search

DATA_PATH = Path(__file__).resolve().parent.parent / "data" / "jobs.json"
JOBS = load(DATA_PATH)

class JobsHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        url = urlsplit(self.path)
        if url.path.rstrip("/") != "/jobs":
            return self._send_json(404, {"error": "not found"})
        params = parse_qs(url.query)
        city = params.get("city", [None])[0]
        q = params.get("q", [None])[0]
        self._send_json(200, search(JOBS, city=city, role_contains=q))

    def _send_json(self, status, body):
        data = json.dumps(body).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

def main():
    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", "8000"))
    server = ThreadingHTTPServer((host, port), JobsHandler)
    print(f"Serving http://{host}:{port}/jobs")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()

if __name__ == "__main__":
    main()
