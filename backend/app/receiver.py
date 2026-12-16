"""Opt-in Docker-only receiver. Log identifiers, never customer data or secrets."""

import hmac, json, os, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

secret = os.environ["LOCAL_HOOK_SECRET"].encode()


class Receiver(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        stamp = self.headers.get("X-Timestamp", "")
        size = int(self.headers.get("Content-Length", "0"))
        if (
            self.path != "/events"
            or not 0 < size <= 65536
            or not stamp.isdigit()
            or abs(time.time() - int(stamp)) > 300
        ):
            self.send_error(400)
            return
        body = self.rfile.read(size)
        sig = hmac.digest(secret, stamp.encode() + b"." + body, "sha256").hex()
        if not hmac.compare_digest(
            self.headers.get("X-Signature", ""), "sha256=" + sig
        ):
            self.send_error(403)
            return
        event = json.loads(body)
        print("Verified POST", event["event_id"], event["type"], flush=True)
        self.send_response(204)
        self.end_headers()


if __name__ == "__main__":
    if len(secret) < 32:
        raise SystemExit("Run scripts/setup.ps1 first")
    ThreadingHTTPServer(("0.0.0.0", 8099), Receiver).serve_forever()
