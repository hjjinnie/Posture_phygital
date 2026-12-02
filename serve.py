#!/usr/bin/env python3
"""Serves this folder on http://localhost:8785 (or the port given) and saves study data.

GET  serves files and tells the browser to recheck them on every load, so edits always show up on reload
     (plain `python3 -m http.server` lets Chrome keep running stale modules).
GET  /data/  participants as JSON [{participant, files, updated}], and
GET  /data/<participant>/  the participant's files as JSON [{name, bytes, updated}], as the hosted API (the dashboard
     reads these with ?data=local).
POST /assign?study=2[&test=1]  the next Study 2 participant number (P01, P02... or test1, test2...), counted in
     data/_counters.json, as the hosted /api/assign.
POST /data/<participant>/<file>?mode=append|write|replace  stores study data under data/<participant>/.
     append adds the request body to the end of the file; write replaces it, first moving any existing file to
     <name>.<timestamp>.bak so a re-run never destroys a recording or calibration; replace overwrites (for files
     the app regenerates, like the scored CSVs). Only accepts requests from this machine.
"""
import functools, http.server, json, os, re, sys, threading, time
from urllib.parse import urlparse, parse_qs

ROOT = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(ROOT, "data")
PATH = re.compile(r"^/data/([A-Za-z0-9_-]{1,40})/([A-Za-z0-9_.-]{1,80}\.(?:jsonl|csv|json))$")
DIR = re.compile(r"^/data/([A-Za-z0-9_-]{1,40})/$")
COUNTER_LOCK = threading.Lock()
MAX_BODY = 64 << 20


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def send_json(self, obj):
        body = json.dumps(obj).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/__study_ping":   # lets the app check it can save study data here
            self.send_response(204)
            self.end_headers()
            return
        if urlparse(self.path).path == "/data/":   # participants, as the hosted API's GET /api/data/
            out = []
            for pid in sorted(os.listdir(DATA)) if os.path.isdir(DATA) else []:
                folder = os.path.join(DATA, pid)
                names = [n for n in os.listdir(folder) if PATH.match(f"/data/{pid}/{n}")] if os.path.isdir(folder) and DIR.match(f"/data/{pid}/") else []
                if names:
                    out.append({"participant": pid, "files": len(names), "updated": time.strftime("%Y-%m-%dT%H:%M:%SZ",
                                time.gmtime(max(os.path.getmtime(os.path.join(folder, n)) for n in names)))})
            return self.send_json(out)
        m = DIR.match(urlparse(self.path).path)
        if m:   # a participant's files
            folder = os.path.join(DATA, m.group(1))
            names = sorted(os.listdir(folder)) if os.path.isdir(folder) else []
            return self.send_json([{"name": n, "bytes": os.path.getsize(os.path.join(folder, n)),
                                    "updated": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(os.path.getmtime(os.path.join(folder, n))))}
                                   for n in names if PATH.match(f"/data/{m.group(1)}/{n}")])
        super().do_GET()

    def do_POST(self):
        url = urlparse(self.path)
        if url.path == "/assign" and self.client_address[0] in ("127.0.0.1", "::1"):
            q = parse_qs(url.query)
            if q.get("study", [""])[0] != "2":
                return self.send_error(400)
            test = q.get("test", [""])[0] == "1"
            path = os.path.join(DATA, "_counters.json")
            with COUNTER_LOCK:
                os.makedirs(DATA, exist_ok=True)
                counters = json.load(open(path)) if os.path.exists(path) else {}
                key = "study2-test" if test else "study2"
                counters[key] = counters.get(key, 0) + 1
                json.dump(counters, open(path, "w"))
            n = counters[key]
            return self.send_json({"number": f"test{n}" if test else f"P{n:02d}"})
        m = PATH.match(url.path)
        if not m or self.client_address[0] not in ("127.0.0.1", "::1"):
            return self.send_error(403 if m else 404)
        mode = parse_qs(url.query).get("mode", ["append"])[0]
        n = int(self.headers.get("Content-Length") or 0)
        if mode not in ("append", "write", "replace") or n > MAX_BODY:
            return self.send_error(400)
        body = self.rfile.read(n)
        folder = os.path.join(DATA, m.group(1))
        os.makedirs(folder, exist_ok=True)
        path = os.path.join(folder, m.group(2))
        if mode == "write" and os.path.exists(path):
            os.replace(path, f"{path}.{time.strftime('%Y%m%d-%H%M%S')}.bak")
        with open(path, "ab" if mode == "append" else "wb") as f:   # write and replace both start the file afresh
            f.write(body)
            f.flush()
            os.fsync(f.fileno())
        self.send_response(204)
        self.end_headers()

    def log_request(self, code="-", size="-"):
        if self.command != "POST":   # keep the console readable during a 22-minute session
            super().log_request(code, size)


port = int(sys.argv[1]) if len(sys.argv) > 1 else 8785
print(f"Posture Buddy: http://localhost:{port}  (study data: {DATA})", flush=True)
http.server.ThreadingHTTPServer(("", port), functools.partial(Handler, directory=ROOT)).serve_forever()
