"""Exercise the shipped JAR on a stock, loopback-only Forge server."""
import argparse
import hashlib
import hmac
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from queue import Empty, SimpleQueue
import re
import shutil
import subprocess
import tempfile
import threading
import time
import uuid


def wait_for(read, description, process, timeout=120):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        value = read()
        if value:
            return value
        if process.poll() is not None:
            raise RuntimeError("Forge exited while waiting for " + description)
        time.sleep(.25)
    raise TimeoutError("Timed out waiting for " + description)


def check_distance_cycle(samples, offers, process):
    """Follow the packaged connector's HTTP receipts on the disposable dedicated world."""
    initial = samples[-1]["distance"]
    session = samples[-1]["worldSession"]
    assert initial == 6 and not samples[-1]["verified"]

    def request(number, before, after, operation, result, expired=False):
        offers.put((number, before, after, operation, expired))
        expected = f"{number},{result},{after if result == 'applied' else before}"
        return wait_for(lambda: next((sample for sample in reversed(samples)
                                     if sample.get("receipt") == expected), None),
                        f"{operation} receipt {number}", process, 25)

    refused = request(1, initial, initial-1, "reduce", "refused", expired=True)
    assert refused["distance"] == initial
    reduced = request(2, initial, initial-1, "reduce", "applied")
    restored_after = time.monotonic() + 31
    assert reduced["distance"] == initial-1 and not reduced["verified"]
    early = request(3, initial-1, initial, "restore", "refused")
    assert early["distance"] == initial-1
    wait_for(lambda: time.monotonic() >= restored_after, "30-second cooldown", process, 40)
    restored = request(4, initial-1, initial, "restore", "applied")
    assert restored["distance"] == initial and restored["verified"]
    assert all(item["worldSession"] == session for item in samples)
    print(f"Verified Forge distance {initial} -> {initial-1} -> {initial}, expired request and cooldown receipts.")


def exercise(server, jar, game):
    world_id = str(uuid.uuid4())
    code = ""
    samples = []
    offers = SimpleQueue()
    agent_key = None
    paired = threading.Event()
    console = []
    tokens = re.compile(r"\b[0-9A-Z]+(?:-[A-F0-9]{4}){4}\b", re.I)

    class Collector(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def do_POST(self):
            nonlocal agent_key
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            reply, status = {}, 202
            ticket = None
            if self.path == "/pairings/finish" and code:
                secret = self.headers.get("Authorization", "").removeprefix("Bearer ")
                proof = hashlib.sha256(f"igso-pair-v1/{body['minute']}/{secret}".encode()).hexdigest()
                if code.split("-", 1)[1].replace("-", "").lower() == proof[:16]:
                    reply, status = {"serverId": world_id}, 200
                    agent_key = hashlib.sha256(("igso-agent-v1/" + secret).encode()).hexdigest()
                    paired.set()
            if self.path == "/telemetry" and body.get("serverId") == world_id:
                if not agent_key or not hmac.compare_digest(self.headers.get("Authorization", ""), "Bearer " + agent_key):
                    self.send_error(401)
                    return
                samples.append(body)
                status = 200
                try:
                    number, before, after, operation, expired = offers.get_nowait()
                except Empty:
                    pass
                else:
                    now = time.time_ns() // 1_000_000
                    issued = now-4000 if expired else now
                    expires = now-1000 if expired else now+9000
                    ticket = ",".join(map(str, (body["worldSession"], number, issued, expires, before, after,
                                                4, 10, 30, operation, now+3000, "permit")))
            data = json.dumps(reply).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            if ticket:
                self.send_header("X-IGSO-Distance", ticket)
            self.end_headers()
            self.wfile.write(data)

    with ThreadingHTTPServer(("127.0.0.1", 0), Collector) as collector:
        threading.Thread(target=collector.serve_forever, daemon=True).start()
        (server / "mods").mkdir(exist_ok=True)
        shutil.copy2(jar, server / "mods" / jar.name)
        (server / "eula.txt").write_text("eula=true\n")
        (server / "server.properties").write_text(
            "server-ip=127.0.0.1\nserver-port=0\nview-distance=6\nsimulation-distance=6\n"
            "spawn-chunk-radius=0\npause-when-empty-seconds=-1\n")
        (server / "user_jvm_args.txt").write_text(
            f"-Xms512M\n-Xmx2G\n-Digso.api.url=http://127.0.0.1:{collector.server_port}\n")
        process = subprocess.Popen(["bash", "run.sh", "nogui"], cwd=server,
                                   stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                   stderr=subprocess.STDOUT, text=True, errors="replace", bufsize=1)
        def capture():
            for line in process.stdout:
                console.append(line.rstrip())
        threading.Thread(target=capture, daemon=True).start()
        def command(line):
            process.stdin.write(line + "\n")
            process.stdin.flush()
        def settings():
            for file in (server / "config" / "igso-worlds").glob("*/igso.properties"):
                props = dict(line.split("=", 1) for line in file.read_text().splitlines()
                             if "=" in line and not line.startswith("#"))
                if props:
                    return props
            return {}
        try:
            wait_for(lambda: any("Done (" in line for line in console), "world startup", process, 220)
            wait_for(settings, "connector startup", process)
            assert "pairing-code" not in settings(), "The connector announced a code on startup"
            command("igso code")
            code = wait_for(lambda: settings().get("pairing-code"), "private pairing code", process)
            assert tokens.fullmatch(code), "Unexpected pairing code format"
            command("igso code")
            wait_for(lambda: any("seconds before requesting" in line for line in console), "cooldown", process)
            wait_for(paired.is_set, "pairing proof", process)
            wait_for(lambda: len(samples) >= 2, "two telemetry uploads", process)
            assert all(s["platform"] == "Forge" and s["minecraftVersion"] == game for s in samples)
            assert len({s["sampleId"] for s in samples}) >= 2
            assert all(s["playerMap"]["hostPaired"] for s in samples)
            assert settings()["server-id"] == world_id and "pairing-code" not in settings()
            if game == "1.20.1":
                check_distance_cycle(samples, offers, process)
                assert "simulation-distance=6" in (server / "server.properties").read_text().splitlines()
            assert not any(tokens.search(line) for line in console), "A code was written to the console log"
            print(f"Verified packaged Forge {game} startup, private command, cooldown, pairing and heartbeats.")
        except Exception:
            for line in console:
                if re.search(r"(NoSuchMethodError|NoClassDefFoundError|Unknown command|IGSO sampling stopped|Missing.*dependenc|mandatory dependenc|requires.*Forge|Exception in thread|Could not find or load main class)", line, re.I):
                    print(tokens.sub("[redacted]", line)[:350])
            raise
        finally:
            if process.poll() is None:
                command("stop")
                try:
                    process.wait(timeout=45)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()
            collector.shutdown()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("jar", type=Path)
    parser.add_argument("installer", type=Path)
    parser.add_argument("game")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="igso-forge-") as temp:
        root = Path(temp)
        subprocess.run(["java", "-jar", str(args.installer.resolve()), "--installServer"],
                       cwd=root, check=True, timeout=420)
        exercise(root, args.jar.resolve(), args.game)
