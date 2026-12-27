"""Loopback telemetry receiver for one Forge or Fabric server. Python 3.10+."""

import argparse  # Load the Python modules argparse.
import hmac  # Load the Python modules hmac.
import json  # Load the Python modules json.
import math  # Load the Python modules math.
import re  # Load the Python modules re.
import sqlite3  # Load the Python modules sqlite3.
import sys  # Load the Python modules sys.
import threading  # Load the Python modules threading.
import time  # Load the Python modules time.
from contextlib import closing  # Import closing from contextlib.
from datetime import datetime  # Import datetime from datetime.
from http.server import BaseHTTPRequestHandler, HTTPServer  # Import BaseHTTPRequestHandler, HTTPServer from http.server.
from pathlib import Path  # Import Path from pathlib.
from urllib.error import HTTPError, URLError  # Import HTTPError, URLError from urllib.error.
from urllib.parse import urlsplit  # Import urlsplit from urllib.parse.
from urllib.request import HTTPRedirectHandler, Request, build_opener  # Import HTTPRedirectHandler, Request, build_opener from urllib.request.
from uuid import UUID  # Import UUID from uuid.


class QueueFull(Exception):  # Define QueueFull as a subclass of Exception.
    pass  # Leave this branch or class body intentionally empty.


def checked_sample(raw, server_id):  # Define checked_sample(raw, server_id).
    """Keep aggregate measurements only. Use the sampling time, even during retries."""
    # Handle the case where not isinstance(raw, dict) or raw.get('serverId') != server_id.
    if not isinstance(raw, dict) or raw.get("serverId") != server_id:
        raise ValueError("Wrong server ID")  # Raise ValueError('Wrong server ID') and leave the normal execution path.
    # Assign {'serverId': server_id, 'sampleId': str(UUID(raw['sampleId']))} to sample.
    sample = {"serverId": server_id, "sampleId": str(UUID(raw["sampleId"]))}
    session = raw.get("worldSession")  # Look up the key with its optional fallback through raw with 'worldSession'. Store the result in session.
    if session is not None:  # Handle the case where session is not None.
        # Handle the case where not isinstance(session, str) or not re.fullmatch('[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}', session).
        if not isinstance(session, str) or not re.fullmatch(r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}", session):
            raise ValueError("Invalid world launch ID")  # Raise ValueError('Invalid world launch ID') and leave the normal execution path.
        sample["worldSession"] = session.lower()  # Call session.lower. Store the result in sample['worldSession'].
    # Call datetime.fromisoformat with raw['timestamp'].replace('Z', '+00:00'). Store the result in timestamp.
    timestamp = datetime.fromisoformat(raw["timestamp"].replace("Z", "+00:00"))
    if timestamp.tzinfo is None:  # Handle the case where timestamp.tzinfo is None.
        raise ValueError("Timestamp needs a timezone")  # Raise ValueError('Timestamp needs a timezone') and leave the normal execution path.
    captured = timestamp.timestamp()  # Call timestamp.timestamp. Store the result in captured.
    if not 0 < captured <= time.time() + 60:  # Handle the case where not 0 < captured <= time.time() + 60.
        raise ValueError("Invalid sample time")  # Raise ValueError('Invalid sample time') and leave the normal execution path.
    sample["timestamp"] = raw["timestamp"]  # Assign raw['timestamp'] to sample['timestamp'].
    # Iterate over {'cpu': 100, 'memory': 100, 'tps': 20, 'mspt': 1000000, 'entities': 10000000, 'players': 1000000, 'intervalSeconds': 5, 'memo… and bind each item to (field, maximum).
    for field, maximum in {"cpu": 100, "memory": 100, "tps": 20, "mspt": 1000000,
                           # Supply the literal "entities": 10000000, "players": 1000000, "intervalSeconds": 5 to the enclosing checked_sample expression.
                           "entities": 10000000, "players": 1000000, "intervalSeconds": 5,
                           # Continue checked_sample using .items with memoryUsedMb, memoryMaxMb, items.
                           "memoryUsedMb": 1000000000, "memoryMaxMb": 1000000000}.items():
        value = raw[field]  # Assign raw[field] to value.
        if value is None and field in ("cpu", "mspt"):  # Handle the case where value is None and field in ('cpu', 'mspt').
            sample[field] = None  # Assign None to sample[field].
            continue  # Skip the rest of this iteration and move to the next item.
        # Handle the case where type(value) not in (int, float) or not math.isfinite(value) or (not 0 <= value <= maximum).
        if type(value) not in (int, float) or not math.isfinite(value) or not 0 <= value <= maximum:
            raise ValueError(f"Invalid {field}")  # Raise ValueError(f'Invalid {field}') and leave the normal execution path.
        # Handle the case where field in ('entities', 'players', 'intervalSeconds') and type(value) is not int.
        if field in ("entities", "players", "intervalSeconds") and type(value) is not int:
            # Raise ValueError(f'Expected a whole number for {field}') and leave the normal execution path.
            raise ValueError(f"Expected a whole number for {field}")
        sample[field] = value  # Assign value to sample[field].
    # Handle the case where sample['intervalSeconds'] < 1 or raw['platform'] not in ('Fabric', 'Forge').
    if sample["intervalSeconds"] < 1 or raw["platform"] not in ("Fabric", "Forge"):
        # Raise ValueError('Invalid sample interval or platform') and leave the normal execution path.
        raise ValueError("Invalid sample interval or platform")
    # Handle the case where not re.fullmatch('\\d{1,3}\\.\\d{1,3}(\\.\\d{1,3})?', raw['minecraftVersion']).
    if not re.fullmatch(r"\d{1,3}\.\d{1,3}(\.\d{1,3})?", raw["minecraftVersion"]):
        raise ValueError("Invalid game version")  # Raise ValueError('Invalid game version') and leave the normal execution path.
    # Update the stored mapping or state through sample with platform=raw['platform'], minecraftVersion=raw['minecraftVersion'].
    sample.update(platform=raw["platform"], minecraftVersion=raw["minecraftVersion"])
    return sample, captured  # Return (sample, captured) to the caller.


class Store:  # Define Store as a class.
    def __init__(self, path, capacity=300):  # Define __init__(self, path, capacity=300).
        self.path, self.capacity = path, capacity  # Assign (path, capacity) to (self.path, self.capacity).
        self.live_map = None  # Latest only. Location data never enters the telemetry archive.  # Assign None to self.live_map.
        with closing(sqlite3.connect(path)) as db:  # Enter closing(sqlite3.connect(path)) as db. Its context manager handles exit from the block.
            db.execute("pragma journal_mode = WAL")  # Execute SQL through db: pragma journal_mode = WAL.
            # Row 2 · Execute SQL through db: create table if not exists samples ( server_id text not null, sample_id text not null, captured real not null, payload text not n….
            # Row 3 · Define the columns and constraints for samples.
            # Row 4 · Supply server_id text not null, sample_id text not null as part of __init__.
            # Row 5 · Supply captured real not null, payload text not null, state text not null as part of __init__.
            # Row 6 · Continue __init__ using key with primary, server_id, sample_id.
            # Row 7 · Complete the argument list.
            # Row 8 · Define the columns and constraints for crash_reports.
            # Row 9 · Continue __init__ using key with server_id, text, not, report_id, payload and 1 more.
            # Row 10 · Complete the argument list.
            # Row 11 · Continue __init__ using samples with create, index, not, exists, sample_time and 3 more.
            # Row 12 · Continue __init__ using samples with create, index, not, exists, delivery_queue and 4 more.
            db.executescript("""
                create table if not exists samples (
                    server_id text not null, sample_id text not null,
                    captured real not null, payload text not null, state text not null,
                    primary key (server_id, sample_id)
                );
                create table if not exists crash_reports (
                    server_id text not null, report_id text not null, payload text not null, primary key (server_id,report_id)
                );
                create index if not exists sample_time on samples(server_id, captured);
                create index if not exists delivery_queue on samples(server_id, state, captured);
            """)

    def accept(self, sample, captured, relay):  # Define accept(self, sample, captured, relay).
        server_id = sample["serverId"]  # Assign sample['serverId'] to server_id.
        # Encode a value as JSON text through json with sample, separators=(',', ':'). Store the result in payload.
        payload = json.dumps(sample, separators=(",", ":"))
        # Enter closing(sqlite3.connect(self.path)) as db, db. Its context manager handles exit from the block.
        with closing(sqlite3.connect(self.path)) as db, db:
            # Check the limit and save under the same lock, before acknowledging the agent.
            db.execute("begin immediate")  # Execute SQL through db: begin immediate.
            # Call db.execute('select 1 from samples where server_id=? and sample_id=?', (server_id, sample['sampleId'])).fetchone. Store the result in exists.
            exists = db.execute("select 1 from samples where server_id=? and sample_id=?",
                                # Continue accept using .fetchone with server_id, sample, sampleId, fetchone.
                                (server_id, sample["sampleId"])).fetchone()
            if exists:  # Handle the case where exists.
                return False  # Return False to the caller.
            if relay:  # Handle the case where relay.
                # Assign db.execute("select count(*) from samples where server_id=? and state='pending'", (server_id,)).fetchone()[0] to pending.
                pending = db.execute("select count(*) from samples where server_id=? and state='pending'",
                                     (server_id,)).fetchone()[0]  # Continue accept using .fetchone with server_id, fetchone.
                if pending >= self.capacity:  # Handle the case where pending >= self.capacity.
                    raise QueueFull  # Raise QueueFull and leave the normal execution path.
            # Execute SQL through db: insert into samples values(?,?,?,?,?). Set (server_id, sample['sampleId'], captured, payload, 'pending' if relay else 'local').
            db.execute("insert into samples values(?,?,?,?,?)",
                       # Supply (server_id, sample["sampleId"], captured, payload, "pending" if relay else "local")) as part of accept.
                       (server_id, sample["sampleId"], captured, payload, "pending" if relay else "local"))
        return True  # Return True to the caller.

    def oldest_pending(self, server_id):  # Define oldest_pending(self, server_id).
        # Enter closing(sqlite3.connect(self.path)) as db. Its context manager handles exit from the block.
        with closing(sqlite3.connect(self.path)) as db:
            # Row 2 · Return db.execute("select sample_id, payload from samples where server_id=? and state='pending'\n order by captured, sample_id limit… to the caller.
            # Row 3 · Continue oldest_pending using .fetchone with order, by, captured, sample_id, limit and 2 more.
            return db.execute("""select sample_id, payload from samples where server_id=? and state='pending'
                                 order by captured, sample_id limit 1""", (server_id,)).fetchone()

    def mark(self, server_id, sample_id, state):  # Define mark(self, server_id, sample_id, state).
        # Enter closing(sqlite3.connect(self.path)) as db, db. Its context manager handles exit from the block.
        with closing(sqlite3.connect(self.path)) as db, db:
            # Execute SQL through db: update samples set state=? where server_id=? and sample_id=? and state='pending'. Set (state, server_id, sample_id).
            db.execute("update samples set state=? where server_id=? and sample_id=? and state='pending'",
                       (state, server_id, sample_id))  # Supply (state, server_id, sample_id)) as part of mark.

    def status(self, server_id, now=None):  # Define status(self, server_id, now=None).
        # Enter closing(sqlite3.connect(self.path)) as db. Its context manager handles exit from the block.
        with closing(sqlite3.connect(self.path)) as db:
            # Call dict with db.execute('select state,count(*) from samples where server_id=? group by state', (server_id,)). Store the result in counts.
            counts = dict(db.execute("select state,count(*) from samples where server_id=? group by state",
                                     (server_id,)))  # Supply (server_id,))) as part of status.
            # Call db.execute('select captured,payload from samples where server_id=? order by captured desc limit 1', (server_id,)).fetchone. Store the result in row.
            row = db.execute("select captured,payload from samples where server_id=? order by captured desc limit 1",
                             (server_id,)).fetchone()  # Continue status using .fetchone with server_id, fetchone.
        latest = json.loads(row[1]) if row else None  # Use json.loads(row[1]) for latest when row, otherwise use None.
        # Use (time.time() if now is None else now) - row[0] for age when row, otherwise use None.
        age = (time.time() if now is None else now) - row[0] if row else None
        # Return {'latest': latest, 'stale': not row or age >= 3 * latest['intervalSeconds'], 'samples': sum(counts.values()), 'pending': coun… to the caller.
        return {"latest": latest, "stale": not row or age >= 3 * latest["intervalSeconds"],
                "samples": sum(counts.values()), "pending": counts.get("pending", 0),  # Call sum with counts.values().
                # Look up the key with its optional fallback through counts with 'rejected', 0.
                "rejected": counts.get("rejected", 0), "queueCapacity": self.capacity}


class NoRedirect(HTTPRedirectHandler):  # Define NoRedirect as a subclass of HTTPRedirectHandler.
    # The bearer key only belongs to the configured service.
    def redirect_request(self, req, fp, code, msg, headers, newurl):  # Define redirect_request(self, req, fp, code, msg, headers, newurl).
        return None  # Return None to the caller.


def cloud_sender(url, key):  # Define cloud_sender(url, key).
    endpoint = urlsplit(url)  # Call urlsplit with url. Store the result in endpoint.
    # Handle the case where endpoint.scheme != 'https' or not endpoint.hostname or endpoint.username or endpoint.password or endpoint.fragment.
    if endpoint.scheme != "https" or not endpoint.hostname or endpoint.username or endpoint.password or endpoint.fragment:
        # Raise ValueError('The cloud endpoint must be an HTTPS telemetry URL') and leave the normal execution path.
        raise ValueError("The cloud endpoint must be an HTTPS telemetry URL")
    client = build_opener(NoRedirect)  # Call build_opener with NoRedirect. Store the result in client.

    def send(payload):  # Define send(payload).
        # Call Request with url, data=payload.encode(), headers={'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key}. Store the result in req.
        req = Request(url, data=payload.encode(), headers={"Content-Type": "application/json",
                                                         # Supply the literal "Authorization": "Bearer " + key}) to the enclosing send expression.
                                                         "Authorization": "Bearer " + key})
        try:  # Start the operation whose errors are handled below.
            # Enter client.open(req, timeout=5) as response. Its context manager handles exit from the block.
            with client.open(req, timeout=5) as response:
                return response.status  # Return response.status to the caller.
        except HTTPError as exc:  # Handle HTTPError as exc.
            exc.close()  # Close the resource through exc.
            return exc.code  # Return exc.code to the caller.
        except (OSError, URLError):  # Handle (OSError, URLError).
            return 0  # Return 0 to the caller.
    return send  # Return send to the caller.


def relay_one(store, server_id, send):  # Relay one queued reading for the given server.
    row = store.oldest_pending(server_id)  # Find the oldest reading still waiting for delivery.
    if not row:  # Check whether the queue has any pending item.
        return "idle"  # Report an idle relay when the queue is empty.
    sample_id, payload = row  # Unpack the pending sample ID and serialized JSON.
    current = store.live_map  # Read the latest temporary map held in memory.
    if current and current[0] == sample_id and current[1] > time.time():  # Use a map only for the same sample and before its expiry.
        payload = json.dumps({**json.loads(payload), "playerMap": current[2]})  # Attach that map to the JSON payload for this transmission.
    status = send(payload)  # Send the payload and keep the upstream HTTP status.
    if 200 <= status < 300:  # Treat any HTTP 2xx response as a successful delivery.
        store.mark(server_id, sample_id, "sent")  # Mark this sample as sent in the local store.
    elif status in (400, 413, 422):  # Identify a permanent validation or payload-size rejection.
        store.mark(server_id, sample_id, "rejected")  # Mark that reading rejected so it leaves the retry path.
        # Log the rejected sample ID and response status to standard error.
        print(f"Upstream rejected sample {sample_id} (HTTP {status})", file=sys.stderr)
    else:  # Handle the alternative when the preceding condition is false.
        return "retry"  # Keep this reading pending for another delivery attempt.
    return "next"  # Signal that the worker can proceed to the next reading.


def relay_loop(store, server_id, send, stop):  # Define relay_loop(store, server_id, send, stop).
    delay = 1  # Assign 1 to delay.
    while not stop.is_set():  # Repeat while not stop.is_set().
        try:  # Start the operation whose errors are handled below.
            result = relay_one(store, server_id, send)  # Call relay_one with store, server_id, send. Store the result in result.
        except sqlite3.Error:  # Handle sqlite3.Error.
            result = "retry"  # Assign 'retry' to result.
        if result == "retry":  # Handle the case where result == 'retry'.
            stop.wait(delay)  # Call stop.wait with delay.
            delay = min(8, delay * 2)  # Call min with 8, delay * 2. Store the result in delay.
        else:  # Handle the alternative when the preceding condition is false.
            delay = 1  # Assign 1 to delay.
            if result == "idle":  # Handle the case where result == 'idle'.
                stop.wait(.2)  # Call stop.wait with 0.2.


def make_handler(store, server_id, key, relay, send_report=None):  # Define make_handler(store, server_id, key, relay, send_report=None).
    class CollectorHandler(BaseHTTPRequestHandler):  # Define CollectorHandler as a subclass of BaseHTTPRequestHandler.
        timeout = 5  # Assign 5 to timeout.

        def log_message(self, *args):  # Define log_message(self, *args).
            pass  # Leave this branch or class body intentionally empty.

        def reply(self, status, data):  # Define reply(self, status, data).
            body = json.dumps(data).encode()  # Call json.dumps(data).encode. Store the result in body.
            self.send_response(status)  # Write the HTTP response status through self with status.
            # Set the HTTP response header through self with 'Content-Type', 'application/json'.
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))  # Set the HTTP response header through self with 'Content-Length', str(len(body)).
            self.send_header("Cache-Control", "no-store")  # Set the HTTP response header through self with 'Cache-Control', 'no-store'.
            if status == 503:  # Handle the case where status == 503.
                self.send_header("Retry-After", "2")  # Set the HTTP response header through self with 'Retry-After', '2'.
            self.end_headers()  # End the HTTP header section through self.
            self.wfile.write(body)  # Call self.wfile.write with body.

        def authorized(self):  # Define authorized(self).
            # Call self.headers.get('Authorization', '').encode. Store the result in supplied.
            supplied = self.headers.get("Authorization", "").encode()
            # Handle the case where hmac.compare_digest(supplied, ('Bearer ' + key).encode()).
            if hmac.compare_digest(supplied, ("Bearer " + key).encode()):
                return True  # Return True to the caller.
            self.reply(401, {"error": "Agent key required"})  # Call self.reply with 401, {'error': 'Agent key required'}.
            return False  # Return False to the caller.

        def do_POST(self):  # Define do_POST(self).
            if not self.authorized():  # Handle the case where not self.authorized().
                return  # Exit do_POST() without returning a value.
            if self.path != "/telemetry":  # Handle the case where self.path != '/telemetry'.
                return self.reply(404, {"error": "Unknown endpoint"})  # Return self.reply(404, {'error': 'Unknown endpoint'}) to the caller.
            # Handle the case where self.headers.get_content_type() != 'application/json'.
            if self.headers.get_content_type() != "application/json":
                return self.reply(415, {"error": "JSON required"})  # Return self.reply(415, {'error': 'JSON required'}) to the caller.
            try:  # Start the operation whose errors are handled below.
                # Call int with self.headers.get('Content-Length', '0'). Store the result in length.
                length = int(self.headers.get("Content-Length", "0"))
                if not 0 < length <= 65536:  # Handle the case where not 0 < length <= 65536.
                    # Return self.reply(413, {'error': 'Invalid sample size'}) to the caller.
                    return self.reply(413, {"error": "Invalid sample size"})
                raw = json.loads(self.rfile.read(length))  # Decode JSON text through json with self.rfile.read(length). Store the result in raw.
                # Handle the case where isinstance(raw, dict) and raw.get('event') == 'server-crash'.
                if isinstance(raw, dict) and raw.get("event") == "server-crash":
                    # Handle the case where raw.get('serverId') != server_id or not re.fullmatch('[a-f0-9]{64}', raw.get('reportId', '')).
                    if raw.get("serverId") != server_id or not re.fullmatch(r"[a-f0-9]{64}", raw.get("reportId", "")):
                        raise ValueError("Invalid report")  # Raise ValueError('Invalid report') and leave the normal execution path.
                    # Assign ('serverId', 'event', 'reportId', 'timestamp', 'category', 'exceptions', 'frames') to allowed.
                    allowed = ("serverId", "event", "reportId", "timestamp", "category", "exceptions", "frames")
                    report = {field: raw[field] for field in allowed}  # Assign {field: raw[field] for field in allowed} to report.
                    # Iterate over ('missingAttribute', 'entityType') and bind each item to resource.
                    for resource in ("missingAttribute", "entityType"):
                        # Handle the case where isinstance(raw.get(resource), str) and re.fullmatch('[a-z0-9_.-]{1,60}:[a-z0-9_./-]{1,80}', raw[resource]).
                        if isinstance(raw.get(resource),str) and re.fullmatch(r"[a-z0-9_.-]{1,60}:[a-z0-9_./-]{1,80}",raw[resource]):
                            report[resource] = raw[resource]  # Assign raw[resource] to report[resource].
                    # Iterate over (('exceptions', 6), ('frames', 8)) and bind each item to (field, limit).
                    for field, limit in (("exceptions", 6), ("frames", 8)):
                        # Handle the case where not isinstance(report[field], list) or len(report[field]) > limit or (not all((isinstance(v, str) and re.fullmatch('[\\w.$]{1….
                        if not isinstance(report[field], list) or len(report[field]) > limit or not all(
                                isinstance(v, str) and re.fullmatch(r"[\w.$]{1,240}", v) for v in report[field]):  # Call isinstance with v, str.
                            # Raise ValueError('Invalid report excerpt') and leave the normal execution path.
                            raise ValueError("Invalid report excerpt")
                    # Handle the case where report['category'] not in ('server_error', 'server_tick', 'ticking_entity', 'ticking_block', 'watchdog').
                    if report["category"] not in ("server_error","server_tick","ticking_entity","ticking_block","watchdog"):
                        raise ValueError("Invalid category")  # Raise ValueError('Invalid category') and leave the normal execution path.
                    # Call datetime.fromisoformat with report['timestamp'].replace('Z', '+00:00').
                    datetime.fromisoformat(report["timestamp"].replace("Z", "+00:00"))
                    payload = json.dumps(report)  # Encode a value as JSON text through json with report. Store the result in payload.
                    # Handle the case where relay and (not send_report or not 200 <= send_report(payload) < 300).
                    if relay and (not send_report or not 200 <= send_report(payload) < 300):
                        # Return self.reply(503, {'error': 'Crash report delivery pending'}) to the caller.
                        return self.reply(503, {"error":"Crash report delivery pending"})
                    # Enter closing(sqlite3.connect(store.path)) as db, db. Its context manager handles exit from the block.
                    with closing(sqlite3.connect(store.path)) as db, db:
                        # Execute SQL through db: insert or ignore into crash_reports values(?,?,?). Set (server_id, report['reportId'], payload).
                        db.execute("insert or ignore into crash_reports values(?,?,?)", (server_id,report["reportId"],payload))
                    return self.reply(201, {"received":True})  # Return self.reply(201, {'received': True}) to the caller.
                # Call checked_sample with raw, server_id. Store the result in (sample, captured).
                sample, captured = checked_sample(raw, server_id)
                if isinstance(raw.get("playerMap"), dict):  # Handle the case where isinstance(raw.get('playerMap'), dict).
                    # Assign (sample['sampleId'], captured + 3 * sample['intervalSeconds'], raw['playerMap']) to store.live_map.
                    store.live_map = (sample["sampleId"], captured + 3*sample["intervalSeconds"], raw["playerMap"])
                created = store.accept(sample, captured, relay)  # Call store.accept with sample, captured, relay. Store the result in created.
                # Return self.reply(201 if created else 200, {'received': True, 'duplicate': not created}) to the caller.
                return self.reply(201 if created else 200, {"received": True, "duplicate": not created})
            except QueueFull:  # Handle QueueFull.
                # Return self.reply(503, {'error': 'Local delivery queue full'}) to the caller.
                return self.reply(503, {"error": "Local delivery queue full"})
            # Handle (AttributeError, KeyError, TypeError, ValueError, OverflowError).
            except (AttributeError, KeyError, TypeError, ValueError, OverflowError):
                # Return self.reply(400, {'error': 'Invalid telemetry sample'}) to the caller.
                return self.reply(400, {"error": "Invalid telemetry sample"})
            except sqlite3.Error:  # Handle sqlite3.Error.
                # Return self.reply(503, {'error': 'Local storage unavailable'}) to the caller.
                return self.reply(503, {"error": "Local storage unavailable"})

        def do_GET(self):  # Define do_GET(self).
            if not self.authorized():  # Handle the case where not self.authorized().
                return  # Exit do_GET() without returning a value.
            if self.path != "/status":  # Handle the case where self.path != '/status'.
                return self.reply(404, {"error": "Unknown endpoint"})  # Return self.reply(404, {'error': 'Unknown endpoint'}) to the caller.
            try:  # Start the operation whose errors are handled below.
                return self.reply(200, store.status(server_id))  # Return self.reply(200, store.status(server_id)) to the caller.
            except sqlite3.Error:  # Handle sqlite3.Error.
                # Return self.reply(503, {'error': 'Local storage unavailable'}) to the caller.
                return self.reply(503, {"error": "Local storage unavailable"})
    return CollectorHandler  # Return CollectorHandler to the caller.


def main():  # Define main().
    parser = argparse.ArgumentParser(description=__doc__)  # Call argparse.ArgumentParser with description=__doc__. Store the result in parser.
    # Register a command-line option through parser with '--config', type=Path, default=Path('config/igso.properties').
    parser.add_argument("--config", type=Path, default=Path("config/igso.properties"))
    # Register a command-line option through parser with '--db', default='igso-telemetry.sqlite3'.
    parser.add_argument("--db", default="igso-telemetry.sqlite3")
    parser.add_argument("--port", type=int, default=8765)  # Register a command-line option through parser with '--port', type=int, default=8765.
    # Register a command-line option through parser with '--capacity', type=int, default=300, help='Maximum undelivered cloud samples'.
    parser.add_argument("--capacity", type=int, default=300, help="Maximum undelivered cloud samples")
    # Register a command-line option through parser with '--upstream', help='Optional HTTPS URL of the published /telemetry endpoint'.
    parser.add_argument("--upstream", help="Optional HTTPS URL of the published /telemetry endpoint")
    args = parser.parse_args()  # Parse the command-line arguments through parser. Store the result in args.
    try:  # Start the operation whose errors are handled below.
        # Call dict with (line.strip().split('=', 1) for line in args.config.read_text(encoding='utf-8-sig').splitlines() if line.strip() and (not lin….
        cfg = dict(line.strip().split("=", 1) for line in args.config.read_text(encoding="utf-8-sig").splitlines()
                   if line.strip() and not line.lstrip().startswith(("#", "!")) and "=" in line)  # Call line.strip.
        server_id = str(UUID(cfg["server-id"].strip()))  # Call str with UUID(cfg['server-id'].strip()). Store the result in server_id.
        key = cfg["agent-key"].strip()  # Call cfg['agent-key'].strip. Store the result in key.
        # Handle the case where not re.fullmatch('[a-fA-F0-9]{64}', key) or args.capacity < 1.
        if not re.fullmatch("[a-fA-F0-9]{64}", key) or args.capacity < 1:
            # Raise ValueError('Expected a 64-character hex agent key and positive queue capacity') and leave the normal execution path.
            raise ValueError("Expected a 64-character hex agent key and positive queue capacity")
        # Use cloud_sender(args.upstream, key) for send when args.upstream, otherwise use None.
        send = cloud_sender(args.upstream, key) if args.upstream else None
        store = Store(args.db, args.capacity)  # Call Store with args.db, args.capacity. Store the result in store.
        # Call HTTPServer with ('127.0.0.1', args.port), make_handler(store, server_id, key, bool(send), send). Store the result in http.
        http = HTTPServer(("127.0.0.1", args.port), make_handler(store, server_id, key, bool(send), send))
    except (KeyError, ValueError, OSError, sqlite3.Error) as exc:  # Handle (KeyError, ValueError, OSError, sqlite3.Error) as exc.
        parser.exit(2, f"Cannot start collector: {exc}\n")  # Call parser.exit with 2, f'Cannot start collector: {exc}\n'.
    stop = threading.Event()  # Call threading.Event. Store the result in stop.
    # Use threading.Thread(target=relay_loop, args=(store, server_id, send, stop)) for worker when send, otherwise use None.
    worker = threading.Thread(target=relay_loop, args=(store, server_id, send, stop)) if send else None
    with http:  # Enter http. Its context manager handles exit from the block.
        if worker:  # Handle the case where worker.
            worker.start()  # Start the worker or process through worker.
        # Call print with f"Listening at http://127.0.0.1:{http.server_port}/telemetry. Cloud relay {('enabled' if send else 'disabled')}.", flush=True.
        print(f"Listening at http://127.0.0.1:{http.server_port}/telemetry. Cloud relay {'enabled' if send else 'disabled'}.", flush=True)
        try:  # Start the operation whose errors are handled below.
            http.serve_forever()  # Process incoming requests until shutdown through http.
        except KeyboardInterrupt:  # Handle KeyboardInterrupt.
            pass  # Leave this branch or class body intentionally empty.
        finally:  # Run cleanup when the preceding operation finishes or raises an error.
            stop.set()  # Call stop.set.
            if worker:  # Handle the case where worker.
                worker.join()  # Wait for the worker to finish through worker.


if __name__ == "__main__":  # Handle the case where __name__ == '__main__'.
    main()  # Call main.
