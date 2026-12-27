"""Exercise the shipped JAR on a stock, loopback-only Forge server."""
import argparse  # Loads argparse for this module.
import hashlib  # Loads hashlib for this module.
import hmac  # Loads hmac for this module.
# Loads from http.server BaseHTTPRequestHandler, ThreadingHTTPServer for this module.
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json  # Loads json for this module.
from pathlib import Path  # Loads from pathlib Path for this module.
from queue import Empty, SimpleQueue  # Loads from queue Empty, SimpleQueue for this module.
import re  # Loads re for this module.
import shutil  # Loads shutil for this module.
import subprocess  # Loads subprocess for this module.
import tempfile  # Loads tempfile for this module.
import threading  # Loads threading for this module.
import time  # Loads time for this module.
import uuid  # Loads uuid for this module.


def wait_for(read, description, process, timeout=120):  # Define wait_for() with the arguments supplied by the caller.
    deadline = time.monotonic() + timeout  # Sets deadline to time.monotonic() + timeout.
    while time.monotonic() < deadline:  # Keep polling until the monotonic deadline expires.
        value = read()  # Sets value to read().
        if value:  # Checks value before continuing this branch.
            return value  # Returns value.
        if process.poll() is not None:  # Checks process.poll() is not None before continuing this branch.
            # Stops this path with raise RuntimeError("Forge exited while waiting for " + description).
            raise RuntimeError("Forge exited while waiting for " + description)
        time.sleep(.25)  # Calls time.sleep in wait_for() with .25.
    raise TimeoutError("Timed out waiting for " + description)  # Stops this path with raise TimeoutError("Timed out waiting for " + description).


def check_distance_cycle(samples, offers, process):  # Define check_distance_cycle() with the arguments supplied by the caller.
    """Follow the packaged connector's HTTP receipts on the disposable dedicated world."""
    initial = samples[-1]["distance"]  # Sets initial to samples[-1]["distance"].
    session = samples[-1]["worldSession"]  # Sets session to samples[-1]["worldSession"].
    assert initial == 6 and not samples[-1]["verified"]  # Requires this condition to pass — initial == 6 and not samples[-1]["verified"].

    def request(number, before, after, operation, result, expired=False):  # Define request() with the arguments supplied by the caller.
        offers.put((number, before, after, operation, expired))  # Calls offers.put in request() with (number, before, after, operation, expired.
        # Sets expected to f"{number},{result},{after if result == 'applied' else before}".
        expected = f"{number},{result},{after if result == 'applied' else before}"
        # Returns wait_for(lambda: next((sample for sample in reversed(samples).
        return wait_for(lambda: next((sample for sample in reversed(samples)
                                     # Checks sample.get("receipt") == expected), None), before continuing this branch.
                                     if sample.get("receipt") == expected), None),
                        f"{operation} receipt {number}", process, 25)  # Include the operation and receipt number in the failure report.

    # Sets refused to request(1, initial, initial-1, "reduce", "refused", expired=True).
    refused = request(1, initial, initial-1, "reduce", "refused", expired=True)
    assert refused["distance"] == initial  # Requires this condition to pass — refused["distance"] == initial.
    reduced = request(2, initial, initial-1, "reduce", "applied")  # Sets reduced to request(2, initial, initial-1, "reduce", "applied").
    restored_after = time.monotonic() + 31  # Sets restored_after to time.monotonic() + 31.
    # Requires this condition to pass — reduced["distance"] == initial-1 and not reduced["verified"].
    assert reduced["distance"] == initial-1 and not reduced["verified"]
    early = request(3, initial-1, initial, "restore", "refused")  # Sets early to request(3, initial-1, initial, "restore", "refused").
    assert early["distance"] == initial-1  # Requires this condition to pass — early["distance"] == initial-1.
    # Calls wait_for in request() with lambda: time.monotonic() >= restored_after, "30-second cooldown", process, 40.
    wait_for(lambda: time.monotonic() >= restored_after, "30-second cooldown", process, 40)
    restored = request(4, initial-1, initial, "restore", "applied")  # Sets restored to request(4, initial-1, initial, "restore", "applied").
    # Requires this condition to pass — restored["distance"] == initial and restored["verified"].
    assert restored["distance"] == initial and restored["verified"]
    # Requires this condition to pass — all(item["worldSession"] == session for item in samples.
    assert all(item["worldSession"] == session for item in samples)
    # Reports the operation result — f"Verified Forge distance {initial} -> {initial-1} -> {initial}, expired request and cooldown receipts.".
    print(f"Verified Forge distance {initial} -> {initial-1} -> {initial}, expired request and cooldown receipts.")


def exercise(server, jar, game):  # Define exercise() with the arguments supplied by the caller.
    world_id = str(uuid.uuid4())  # Sets world_id to str(uuid.uuid4()).
    code = ""  # Sets code to "".
    samples = []  # Sets samples to [].
    offers = SimpleQueue()  # Sets offers to SimpleQueue().
    agent_key = None  # Sets agent_key to None.
    paired = threading.Event()  # Sets paired to threading.Event().
    console = []  # Sets console to [].
    tokens = re.compile(r"\b[0-9A-Z]+(?:-[A-F0-9]{4}){4}\b", re.I)  # Sets tokens to re.compile(r"\b[0-9A-Z]+(?:-[A-F0-9]{4}){4}\b", re.I).

    class Collector(BaseHTTPRequestHandler):  # Handle HTTP requests from the test server.
        def log_message(self, *_):  # Define log_message() with the arguments supplied by the caller.
            pass  # Suppress the default HTTP log output.

        def do_POST(self):  # Define do_POST() with the arguments supplied by the caller.
            nonlocal agent_key  # Share the agent key with the enclosing test.
            # Sets body to json.loads(self.rfile.read(int(self.headers["Content-Length"]))).
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            reply, status = {}, 202  # Default to an empty accepted response.
            ticket = None  # Sets ticket to None.
            if self.path == "/pairings/finish" and code:  # Checks self.path == "/pairings/finish" and code before continuing this branch.
                # Sets secret to self.headers.get("Authorization", "").removeprefix("Bearer ").
                secret = self.headers.get("Authorization", "").removeprefix("Bearer ")
                # Sets proof to hashlib.sha256(f"igso-pair-v1/{body['minute']}/{secret}".encode()).hexdigest().
                proof = hashlib.sha256(f"igso-pair-v1/{body['minute']}/{secret}".encode()).hexdigest()
                # Checks code.split("-", 1)[1].replace("-", "").lower() == proof[:16] before continuing this branch.
                if code.split("-", 1)[1].replace("-", "").lower() == proof[:16]:
                    reply, status = {"serverId": world_id}, 200  # Return the credentials used by the simulated server.
                    # Sets agent_key to hashlib.sha256(("igso-agent-v1/" + secret).encode()).hexdigest().
                    agent_key = hashlib.sha256(("igso-agent-v1/" + secret).encode()).hexdigest()
                    paired.set()  # Calls paired.set in do_POST() with no arguments.
            # Checks self.path == "/telemetry" and body.get("serverId") == world_id before continuing this branch.
            if self.path == "/telemetry" and body.get("serverId") == world_id:
                # Checks not agent_key or not hmac.compare_digest(self.headers.get("Authorization", ""), "Bearer " + agent_key) before continuing this branch.
                if not agent_key or not hmac.compare_digest(self.headers.get("Authorization", ""), "Bearer " + agent_key):
                    self.send_error(401)  # Calls self.send_error in do_POST() with 401.
                    return  # Exit do_POST() without returning a value.
                samples.append(body)  # Calls samples.append in do_POST() with body.
                status = 200  # Sets status to 200.
                try:  # Start the operation whose errors are handled below.
                    number, before, after, operation, expired = offers.get_nowait()  # Unpack the action number, old and new values and operation.
                except Empty:  # Handles a failure from the previous operation in do_POST().
                    pass  # Leave the current state unchanged in this branch.
                else:  # Handle the alternative when the preceding condition is false.
                    now = time.time_ns() // 1_000_000  # Sets now to time.time_ns() // 1_000_000.
                    issued = now-4000 if expired else now  # Sets issued to now-4000 if expired else now.
                    expires = now-1000 if expired else now+9000  # Sets expires to now-1000 if expired else now+9000.
                    # Sets ticket to ",".join(map(str, (body["worldSession"], number, issued, expires, before, after,.
                    ticket = ",".join(map(str, (body["worldSession"], number, issued, expires, before, after,
                                                # Finish the action ticket with limits, operation and permit expiry.
                                                4, 10, 30, operation, now+3000, "permit")))
            data = json.dumps(reply).encode()  # Sets data to json.dumps(reply).encode().
            self.send_response(status)  # Calls self.send_response in do_POST() with status.
            self.send_header("Content-Type", "application/json")  # Calls self.send_header in do_POST() with "Content-Type", "application/json".
            self.send_header("Content-Length", str(len(data)))  # Calls self.send_header in do_POST() with "Content-Length", str(len(data.
            if ticket:  # Checks ticket before continuing this branch.
                self.send_header("X-IGSO-Distance", ticket)  # Calls self.send_header in do_POST() with "X-IGSO-Distance", ticket.
            self.end_headers()  # Calls self.end_headers in do_POST() with no arguments.
            self.wfile.write(data)  # Calls self.wfile.write in do_POST() with data.

    with ThreadingHTTPServer(("127.0.0.1", 0), Collector) as collector:  # Opens a managed resource for this block and releases it on exit.
        # Calls threading.Thread in do_POST() with target=collector.serve_forever, daemon=True).start(.
        threading.Thread(target=collector.serve_forever, daemon=True).start()
        (server / "mods").mkdir(exist_ok=True)  # Create the directory for (server / "mods").
        shutil.copy2(jar, server / "mods" / jar.name)  # Calls shutil.copy2 in do_POST() with jar, server / "mods" / jar.name.
        (server / "eula.txt").write_text("eula=true\n")  # Write the generated source or settings to (server / "eula.txt").
        (server / "server.properties").write_text(  # Write the generated source or settings to (server / "server.properties").
            "server-ip=127.0.0.1\nserver-port=0\nview-distance=6\nsimulation-distance=6\n"  # Bind the test server to the local machine.
            "spawn-chunk-radius=0\npause-when-empty-seconds=-1\n")  # Limit startup work and configure the temporary world.
        (server / "user_jvm_args.txt").write_text(  # Write the generated source or settings to (server / "user_jvm_args.txt").
            # Set the initial and maximum Java heap for the test server.
            f"-Xms512M\n-Xmx2G\n-Digso.api.url=http://127.0.0.1:{collector.server_port}\n")
        # Sets process to subprocess.Popen(["bash", "run.sh", "nogui"], cwd=server,.
        process = subprocess.Popen(["bash", "run.sh", "nogui"], cwd=server,
                                   stdin=subprocess.PIPE, stdout=subprocess.PIPE,  # Sets stdin to subprocess.PIPE, stdout=subprocess.PIPE,.
                                   # Sets stderr to subprocess.STDOUT, text=True, errors="replace", bufsize=1).
                                   stderr=subprocess.STDOUT, text=True, errors="replace", bufsize=1)
        def capture():  # Define capture() with the arguments supplied by the caller.
            for line in process.stdout:  # Repeats the block for line in process.stdout.
                console.append(line.rstrip())  # Calls console.append in capture() with line.rstrip(.
        threading.Thread(target=capture, daemon=True).start()  # Calls threading.Thread in capture() with target=capture, daemon=True).start(.
        def command(line):  # Define command() with the arguments supplied by the caller.
            process.stdin.write(line + "\n")  # Calls process.stdin.write in command() with line + "\n".
            process.stdin.flush()  # Calls process.stdin.flush in command() with no arguments.
        def settings():  # Define settings() with the arguments supplied by the caller.
            # Repeats the block for file in (server / "config" / "igso-worlds").glob("* /igso.properties").
            for file in (server / "config" / "igso-worlds").glob("*/igso.properties"):
                # Sets props to dict(line.split("=", 1) for line in file.read_text().splitlines().
                props = dict(line.split("=", 1) for line in file.read_text().splitlines()
                             # Checks "=" in line and not line.startswith("#")) before continuing this branch.
                             if "=" in line and not line.startswith("#"))
                if props:  # Checks props before continuing this branch.
                    return props  # Returns props.
            return {}  # Returns {}.
        try:  # Start the operation whose errors are handled below.
            # Calls wait_for in settings() with lambda: any("Done (" in line for line in console), "world startup", process, 220.
            wait_for(lambda: any("Done (" in line for line in console), "world startup", process, 220)
            wait_for(settings, "connector startup", process)  # Calls wait_for in settings() with settings, "connector startup", process.
            # Requires this condition to pass — "pairing-code" not in settings(), "The connector announced a code on startup".
            assert "pairing-code" not in settings(), "The connector announced a code on startup"
            command("igso code")  # Calls command in settings() with "igso code".
            # Sets code to wait_for(lambda: settings().get("pairing-code"), "private pairing code", process).
            code = wait_for(lambda: settings().get("pairing-code"), "private pairing code", process)
            # Requires this condition to pass — tokens.fullmatch(code), "Unexpected pairing code format".
            assert tokens.fullmatch(code), "Unexpected pairing code format"
            command("igso code")  # Calls command in settings() with "igso code".
            # Calls wait_for in settings() with lambda: any("seconds before requesting" in line for line in console), "cooldown", process.
            wait_for(lambda: any("seconds before requesting" in line for line in console), "cooldown", process)
            wait_for(paired.is_set, "pairing proof", process)  # Calls wait_for in settings() with paired.is_set, "pairing proof", process.
            # Calls wait_for in settings() with lambda: len(samples) >= 2, "two telemetry uploads", process.
            wait_for(lambda: len(samples) >= 2, "two telemetry uploads", process)
            # Requires this condition to pass — all(s["platform"] == "Forge" and s["minecraftVersion"] == game for s in samples.
            assert all(s["platform"] == "Forge" and s["minecraftVersion"] == game for s in samples)
            assert len({s["sampleId"] for s in samples}) >= 2  # Requires this condition to pass — len({s["sampleId"] for s in samples}) >= 2.
            # Requires this condition to pass — all(s["playerMap"]["hostPaired"] for s in samples.
            assert all(s["playerMap"]["hostPaired"] for s in samples)
            # Requires this condition to pass — settings()["server-id"] == world_id and "pairing-code" not in settings(.
            assert settings()["server-id"] == world_id and "pairing-code" not in settings()
            if game == "1.20.1":  # Checks game == "1.20.1" before continuing this branch.
                check_distance_cycle(samples, offers, process)  # Calls check_distance_cycle in settings() with samples, offers, process.
                # Requires this condition to pass — "simulation-distance=6" in (server / "server.properties").read_text().splitlines(.
                assert "simulation-distance=6" in (server / "server.properties").read_text().splitlines()
            # Requires this condition to pass — not any(tokens.search(line) for line in console), "A code was written to the console log".
            assert not any(tokens.search(line) for line in console), "A code was written to the console log"
            # Reports the operation result — f"Verified packaged Forge {game} startup, private command, cooldown, pairing and heartbeats.".
            print(f"Verified packaged Forge {game} startup, private command, cooldown, pairing and heartbeats.")
        except Exception:  # Handles a failure from the previous operation in settings().
            for line in console:  # Repeats the block for line in console.
                # Checks re.search(r"(NoSuchMethodError|NoClassDefFoundError|Unknown command|IGSO sampling stopped|Missing.*dependenc|mandat… before continuing this branch.
                if re.search(r"(NoSuchMethodError|NoClassDefFoundError|Unknown command|IGSO sampling stopped|Missing.*dependenc|mandatory dependenc|requires.*Forge|Exception in thread|Could not find or load main class)", line, re.I):
                    print(tokens.sub("[redacted]", line)[:350])  # Reports the operation result — tokens.sub("[redacted]", line)[:350].
            raise  # Send the same exception back to the caller.
        finally:  # Starts cleanup that runs even if the preceding step failed.
            if process.poll() is None:  # Checks process.poll() is None before continuing this branch.
                command("stop")  # Calls command in settings() with "stop".
                try:  # Start the operation whose errors are handled below.
                    process.wait(timeout=45)  # Calls process.wait in settings() with timeout=45.
                except subprocess.TimeoutExpired:  # Handles a failure from the previous operation in settings().
                    process.kill()  # Calls process.kill in settings() with no arguments.
                    process.wait()  # Calls process.wait in settings() with no arguments.
            collector.shutdown()  # Calls collector.shutdown in settings() with no arguments.


if __name__ == "__main__":  # Checks __name__ == "__main__" before continuing this branch.
    parser = argparse.ArgumentParser()  # Sets parser to argparse.ArgumentParser().
    parser.add_argument("jar", type=Path)  # Calls parser.add_argument in settings() with "jar", type=Path.
    parser.add_argument("installer", type=Path)  # Calls parser.add_argument in settings() with "installer", type=Path.
    parser.add_argument("game")  # Calls parser.add_argument in settings() with "game".
    args = parser.parse_args()  # Sets args to parser.parse_args().
    with tempfile.TemporaryDirectory(prefix="igso-forge-") as temp:  # Opens a managed resource for this block and releases it on exit.
        root = Path(temp)  # Sets root to Path(temp).
        # Calls subprocess.run in settings() with ["java", "-jar", str(args.installer.resolve()), "--installServer"],.
        subprocess.run(["java", "-jar", str(args.installer.resolve()), "--installServer"],
                       cwd=root, check=True, timeout=420)  # Sets cwd to root, check=True, timeout=420).
        exercise(root, args.jar.resolve(), args.game)  # Calls exercise in settings() with root, args.jar.resolve(), args.game.
