"""Serves this game. Computer: python tools/serve.py  ->  http://localhost:8791/
Phone on the same Wi-Fi: python tools/serve.py --phone  ->  prints an https address.
Phones only share the tilt sensor with https pages, so --phone makes a throwaway certificate (needs openssl, which
comes with Git); the phone warns about it once."""
import functools, http.server, os, shutil, socket, ssl, subprocess, sys, tempfile

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
PHONE = "--phone" in sys.argv


class Handler(http.server.SimpleHTTPRequestHandler):
    def send_head(self):
        if "/." in self.translate_path(self.path).replace("\\", "/").replace(os.path.abspath(ROOT).replace("\\", "/"), ""):
            return self.send_error(404)  # never hand out .git
        return super().send_head()

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *args):
        pass


handler = functools.partial(Handler, directory=os.path.abspath(ROOT))
if not PHONE:
    print("The Grate Race: http://localhost:8791/", flush=True)
    http.server.ThreadingHTTPServer(("127.0.0.1", 8791), handler).serve_forever()

openssl = shutil.which("openssl") or r"C:\Program Files\Git\usr\bin\openssl.exe"
with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
    s.connect(("192.0.2.1", 9))  # sends nothing: just asks which address this computer uses
    ip = s.getsockname()[0]
with tempfile.TemporaryDirectory() as d:
    cert, key = os.path.join(d, "c.pem"), os.path.join(d, "k.pem")
    subprocess.run([openssl, "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "30", "-subj", "/CN=reef-rocket",
                    "-addext", f"subjectAltName=IP:{ip}", "-keyout", key, "-out", cert], check=True, capture_output=True)
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(cert, key)
server = http.server.ThreadingHTTPServer(("0.0.0.0", 8792), handler)
server.socket = ctx.wrap_socket(server.socket, server_side=True, do_handshake_on_connect=False)
print(f"The Grate Race on your phone: https://{ip}:8792/", flush=True)
server.serve_forever()
