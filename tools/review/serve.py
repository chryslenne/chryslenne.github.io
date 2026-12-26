"""Local review mode: serves the site with a drawing and comment toolbar.

Run: python tools/review/serve.py   (or double-click review.bat)
Notes are saved to review-notes/notes.json, which git ignores.
"""
import argparse
import json
import os
import re
import threading
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
TAG = b'<script src="/__review/review.js"></script>'
MAX_BODY = 1_000_000
LOCK = threading.Lock()


class Store:
    def __init__(self, path):
        self.path = path

    def read(self):
        if not self.path.exists():
            return {"next": 1, "notes": []}
        return json.loads(self.path.read_text(encoding="utf-8"))

    def write(self, data):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, self.path)

    def put(self, note):
        with LOCK:
            data = self.read()
            for i, old in enumerate(data["notes"]):
                if old["id"] == note["id"]:
                    data["notes"][i] = {**old, **note}
                    break
            else:
                if not note.get("n"):
                    note["n"] = data["next"]
                    data["next"] += 1
                data["notes"].append(note)
                data["notes"].sort(key=lambda x: x["n"])
            self.write(data)
            return data

    def delete(self, note_id):
        with LOCK:
            data = self.read()
            data["notes"] = [n for n in data["notes"] if n["id"] != note_id]
            self.write(data)
            return data


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, store, **kwargs):
        self.store = store
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *args):
        pass

    def reply(self, body, kind="application/json", status=200):
        if not isinstance(body, bytes):
            body = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", kind + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def allowed(self):
        """Only this PC's own page may talk to the server."""
        port = self.server.server_port
        hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}
        origin = self.headers.get("Origin")
        if self.headers.get("Host") in hosts and (
            origin is None or origin in {"http://" + h for h in hosts}
        ):
            return True
        self.reply({"error": "forbidden"}, status=403)
        return False

    def note_id(self):
        m = re.fullmatch(r"/__review/notes/([\w-]{1,64})", self.path)
        if not m:
            self.reply({"error": "not found"}, status=404)
        return m and m[1]

    def do_HEAD(self):
        self.reply({"error": "use GET"}, status=405)

    def do_GET(self):
        if not self.allowed():
            return
        path = unquote(urlsplit(self.path).path)
        if path == "/__review/review.js":
            return self.reply((HERE / "review.js").read_bytes(), "text/javascript")
        if path == "/__review/notes":
            with LOCK:
                try:
                    return self.reply(self.store.read())
                except ValueError as e:
                    return self.reply({"error": f"notes.json is broken: {e}"}, status=500)
        if any(p.startswith(".") for p in re.split(r"[\\/]", path)):
            return self.reply({"error": "not found"}, status=404)
        file = Path(self.translate_path(self.path))
        if file.is_dir() and path.endswith("/"):
            file /= "index.html"
        if file.suffix == ".html" and file.is_file():
            html = file.read_bytes()
            at = html.rfind(b"</body>")
            html = html[:at] + TAG + html[at:] if at >= 0 else html + TAG
            return self.reply(html, "text/html")
        super().do_GET()

    def do_PUT(self):
        if not self.allowed():
            return
        note_id = self.note_id()
        if not note_id:
            return
        size = int(self.headers.get("Content-Length") or 0)
        if not 0 < size <= MAX_BODY:
            return self.reply({"error": "bad size"}, status=413)
        try:
            note = json.loads(self.rfile.read(size))
            if not isinstance(note, dict):
                raise ValueError("note must be an object")
            note["id"] = note_id
            self.reply(self.store.put(note))
        except ValueError as e:
            self.reply({"error": str(e)}, status=400)

    def do_DELETE(self):
        if not self.allowed():
            return
        note_id = self.note_id()
        if note_id:
            try:
                self.reply(self.store.delete(note_id))
            except ValueError as e:
                self.reply({"error": str(e)}, status=500)


class Server(ThreadingHTTPServer):
    request_queue_size = 128  # the default of 5 drops files when a page asks for many at once
    daemon_threads = True


def main():
    ap = argparse.ArgumentParser(description="Review the site with shapes and comments")
    ap.add_argument("--port", type=int, default=8080)
    ap.add_argument("--notes", type=Path, default=ROOT / "review-notes" / "notes.json")
    ap.add_argument("--no-open", action="store_true", help="do not open the browser")
    a = ap.parse_args()
    server = Server(("127.0.0.1", a.port), partial(Handler, store=Store(a.notes)))
    url = f"http://127.0.0.1:{a.port}/"
    print(f"Review mode: {url}\nNotes: {a.notes}\nCtrl+C to stop", flush=True)
    if not a.no_open:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
