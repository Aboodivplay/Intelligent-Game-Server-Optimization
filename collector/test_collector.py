import json  # Load the Python modules json.
import io  # Load the Python modules io.
import tempfile  # Load the Python modules tempfile.
import time  # Load the Python modules time.
import unittest  # Load the Python modules unittest.
from datetime import datetime, timezone  # Import datetime, timezone from datetime.
from pathlib import Path  # Import Path from pathlib.
from uuid import uuid4  # Import uuid4 from uuid.

# Import QueueFull, Store, checked_sample, cloud_sender, make_handler, relay_one from collector.
from collector import QueueFull, Store, checked_sample, cloud_sender, make_handler, relay_one


SERVER = str(uuid4())  # Call str with uuid4(). Store the result in SERVER.
KEY = "b" * 64  # Assign 'b' * 64 to KEY.


def reading(at=None, platform="Forge"):  # Define reading(at=None, platform='Forge').
    at = time.time() if at is None else at  # Use time.time() for at when at is None, otherwise use at.
    # Return {'serverId': SERVER, 'sampleId': str(uuid4()), 'timestamp': datetime.fromtimestamp(at, timezone.utc).isoformat(), 'intervalSe… to the caller.
    return {"serverId": SERVER, "sampleId": str(uuid4()),
            "timestamp": datetime.fromtimestamp(at, timezone.utc).isoformat(),  # Call datetime.fromtimestamp(at, timezone.utc).isoformat.
            # Supply the literal "intervalSeconds": 2, "minecraftVersion": "1.20.1", "platform": platform to the enclosing reading expression.
            "intervalSeconds": 2, "minecraftVersion": "1.20.1", "platform": platform,
            # Supply the literal "cpu": 17, "memory": 44, "tps": 20, "mspt": 11.7, "entities": 25, "players": 3 to the enclosing reading expression.
            "cpu": 17, "memory": 44, "tps": 20, "mspt": 11.7, "entities": 25, "players": 3,
            # Supply the literal "memoryUsedMb": 900, "memoryMaxMb": 2048} to the enclosing reading expression.
            "memoryUsedMb": 900, "memoryMaxMb": 2048}


# Define request_in_process(handler, method, path, payload=None, token=KEY). Pass an HTTP/1.0 request through the real handler without opening a network port.
def request_in_process(handler, method, path, payload=None, token=KEY):
    """Pass an HTTP/1.0 request through the real handler without opening a network port."""
    # Use json.dumps(payload).encode() for body when payload is not None, otherwise use b''.
    body = json.dumps(payload).encode() if payload is not None else b""
    # Assign f'{method} {path} HTTP/1.0\r\nAuthorization: Bearer {token}\r\nContent-Type: application/json\r\nContent-Length: {len(body)}\… to headers.
    headers = (f"{method} {path} HTTP/1.0\r\nAuthorization: Bearer {token}\r\n"
               f"Content-Type: application/json\r\nContent-Length: {len(body)}\r\n\r\n")  # Call len with body.

    class Connection:  # Define Connection as a class.
        def __init__(self):  # Define __init__(self).
            self.response = bytearray()  # Call bytearray. Store the result in self.response.

        def makefile(self, mode, buffering):  # Define makefile(self, mode, buffering).
            return io.BytesIO(headers.encode() + body)  # Return io.BytesIO(headers.encode() + body) to the caller.

        def sendall(self, data):  # Define sendall(self, data).
            self.response.extend(data)  # Append the supplied entries through self.response with data.

        def settimeout(self, value):  # Define settimeout(self, value).
            pass  # Leave this branch or class body intentionally empty.

    connection = Connection()  # Call Connection. Store the result in connection.
    handler(connection, ("127.0.0.1", 0), None)  # Call handler with connection, ('127.0.0.1', 0), None.
    # Call connection.response.split with b'\r\n\r\n', 1. Store the result in (head, response).
    head, response = connection.response.split(b"\r\n\r\n", 1)
    return int(head.split()[1]), json.loads(response)  # Return (int(head.split()[1]), json.loads(response)) to the caller.


class CollectorTests(unittest.TestCase):  # Define CollectorTests as a subclass of unittest.TestCase.
    def setUp(self):  # Define setUp(self).
        folder = tempfile.TemporaryDirectory()  # Call tempfile.TemporaryDirectory. Store the result in folder.
        self.addCleanup(folder.cleanup)  # Call self.addCleanup with folder.cleanup.
        self.path = Path(folder.name) / "data.sqlite3"  # Assign Path(folder.name) / 'data.sqlite3' to self.path.
        self.store = Store(self.path, capacity=2)  # Call Store with self.path, capacity=2. Store the result in self.store.

    def accept(self, raw, relay=True):  # Define accept(self, raw, relay=True).
        sample, timestamp = checked_sample(raw, SERVER)  # Call checked_sample with raw, SERVER. Store the result in (sample, timestamp).
        return self.store.accept(sample, timestamp, relay)  # Return self.store.accept(sample, timestamp, relay) to the caller.

    def test_backlog_is_bounded_and_restart_preserves_order(self):  # Define test_backlog_is_bounded_and_restart_preserves_order(self).
        now = time.time()  # Read wall-clock time. Store the result in now.
        later, earlier = reading(now), reading(now - 2, "Fabric")  # Assign (reading(now), reading(now - 2, 'Fabric')) to (later, earlier).
        self.assertTrue(self.accept(later))  # Check the test expectation self.assertTrue using self.accept(later).
        self.assertTrue(self.accept(earlier))  # Check the test expectation self.assertTrue using self.accept(earlier).
        self.assertFalse(self.accept(earlier))  # Check the test expectation self.assertFalse using self.accept(earlier).
        with self.assertRaises(QueueFull):  # Enter self.assertRaises(QueueFull). Its context manager handles exit from the block.
            self.accept(reading())  # Call self.accept with reading().
        # Check relay_one(self.store, SERVER, lambda _: 503) equals 'retry'.
        self.assertEqual(relay_one(self.store, SERVER, lambda _: 503), "retry")
        restarted = Store(self.path)  # Call Store with self.path. Store the result in restarted.
        delivered = []  # Assign [] to delivered.

        def upstream(body):  # Define upstream(body).
            delivered.append(json.loads(body)["sampleId"])  # Append an entry through delivered with json.loads(body)['sampleId'].
            return 201  # Return 201 to the caller.

        for _ in range(2):  # Iterate over range(2) and bind each item to _.
            self.assertEqual(relay_one(restarted, SERVER, upstream), "next")  # Check relay_one(restarted, SERVER, upstream) equals 'next'.
        self.assertEqual(delivered, [earlier["sampleId"], later["sampleId"]])  # Check delivered equals [earlier['sampleId'], later['sampleId']].
        self.assertEqual(restarted.status(SERVER)["pending"], 0)  # Check restarted.status(SERVER)['pending'] equals 0.
        self.assertFalse(self.accept(later))  # Check the test expectation self.assertFalse using self.accept(later).
        self.assertEqual(self.store.status(SERVER)["samples"], 2)  # Check self.store.status(SERVER)['samples'] equals 2.

    # Define test_launch_id_survives_queue_restart_and_legacy_samples_stay_untagged(self).
    def test_launch_id_survives_queue_restart_and_legacy_samples_stay_untagged(self):
        launch = str(uuid4())  # Call str with uuid4(). Store the result in launch.
        sample = {**reading(), "worldSession": launch.upper()}  # Assign {**reading(), 'worldSession': launch.upper()} to sample.
        self.accept(sample)  # Call self.accept with sample.
        delivered = []  # Assign [] to delivered.
        def send(payload):  # Define send(payload).
            delivered.append(json.loads(payload))  # Append an entry through delivered with json.loads(payload).
            return 201  # Return 201 to the caller.
        self.assertEqual(relay_one(Store(self.path), SERVER, send), "next")  # Check relay_one(Store(self.path), SERVER, send) equals 'next'.
        self.assertEqual(delivered[0]["worldSession"], launch)  # Check delivered[0]['worldSession'] equals launch.
        # Check the test expectation self.assertNotIn using 'worldSession', checked_sample(reading(), SERVER)[0].
        self.assertNotIn("worldSession", checked_sample(reading(), SERVER)[0])
        # Iterate over ['', 'bad-id', 123, {}, launch.replace('-', '')] and bind each item to invalid.
        for invalid in ["", "bad-id", 123, {}, launch.replace("-", "")]:
            with self.assertRaises(ValueError):  # Enter self.assertRaises(ValueError). Its context manager handles exit from the block.
                # Call checked_sample with {**reading(), 'worldSession': invalid}, SERVER.
                checked_sample({**reading(), "worldSession": invalid}, SERVER)

    def test_unavailable_sensors_survive_the_relay(self):  # Define test_unavailable_sensors_survive_the_relay(self).
        sample = {**reading(), "cpu": None, "mspt": None}  # Assign {**reading(), 'cpu': None, 'mspt': None} to sample.
        self.accept(sample)  # Call self.accept with sample.
        delivered = []  # Assign [] to delivered.
        def send(payload):  # Define send(payload).
            delivered.append(json.loads(payload))  # Append an entry through delivered with json.loads(payload).
            return 201  # Return 201 to the caller.
        self.assertEqual(relay_one(self.store, SERVER, send), "next")  # Check relay_one(self.store, SERVER, send) equals 'next'.
        self.assertIsNone(delivered[0]["cpu"])  # Check the test expectation self.assertIsNone using delivered[0]['cpu'].
        self.assertIsNone(delivered[0]["mspt"])  # Check the test expectation self.assertIsNone using delivered[0]['mspt'].
        with self.assertRaises(ValueError):  # Enter self.assertRaises(ValueError). Its context manager handles exit from the block.
            checked_sample({**sample, "tps": None}, SERVER)  # Call checked_sample with {**sample, 'tps': None}, SERVER.

    # Define test_late_sample_does_not_move_latest_back_and_stale_at_three_intervals(self).
    def test_late_sample_does_not_move_latest_back_and_stale_at_three_intervals(self):
        now = round(time.time(), 3)  # Call round with time.time(), 3. Store the result in now.
        self.accept(reading(now), relay=False)  # Call self.accept with reading(now), relay=False.
        self.accept(reading(now - 60), relay=False)  # Call self.accept with reading(now - 60), relay=False.
        # Check the test expectation self.assertFalse using self.store.status(SERVER, now + 5.99)['stale'].
        self.assertFalse(self.store.status(SERVER, now+5.99)["stale"])
        # Check the test expectation self.assertTrue using self.store.status(SERVER, now + 6)['stale'].
        self.assertTrue(self.store.status(SERVER, now+6)["stale"])
        # Check the test expectation self.assertIsNone using self.store.oldest_pending(SERVER).
        self.assertIsNone(self.store.oldest_pending(SERVER))

    def test_bad_sample_cannot_block_following_delivery(self):  # Define test_bad_sample_cannot_block_following_delivery(self).
        self.accept(reading())  # Call self.accept with reading().
        self.assertEqual(relay_one(self.store, SERVER, lambda _: 422), "next")  # Check relay_one(self.store, SERVER, lambda _: 422) equals 'next'.
        self.assertEqual(self.store.status(SERVER)["rejected"], 1)  # Check self.store.status(SERVER)['rejected'] equals 1.
        self.accept(reading())  # Call self.accept with reading().
        # Check relay_one(self.store, SERVER, lambda _: 401) equals 'retry'.
        self.assertEqual(relay_one(self.store, SERVER, lambda _: 401), "retry")
        self.assertEqual(self.store.status(SERVER)["pending"], 1)  # Check self.store.status(SERVER)['pending'] equals 1.

    def test_local_listener(self):  # Define test_local_listener(self).
        # Call make_handler with self.store, SERVER, KEY, False. Store the result in handler.
        handler = make_handler(self.store, SERVER, KEY, False)

        def req(method, path, payload=None, token=KEY):  # Define req(method, path, payload=None, token=KEY).
            # Return request_in_process(handler, method, path, payload, token) to the caller.
            return request_in_process(handler, method, path, payload, token)

        sample = reading()  # Call reading. Store the result in sample.
        # Check req('POST', '/telemetry', sample, token='wrong')[0] equals 401.
        self.assertEqual(req("POST", "/telemetry", sample, token="wrong")[0], 401)
        # Check req('POST', '/telemetry', dict(sample, mspt=-1))[0] equals 400.
        self.assertEqual(req("POST", "/telemetry", dict(sample, mspt=-1))[0], 400)
        # Check req('POST', '/telemetry', dict(sample, serverId=str(uuid4())))[0] equals 400.
        self.assertEqual(req("POST", "/telemetry", dict(sample, serverId=str(uuid4())))[0], 400)
        self.assertEqual(req("GET", "/status", token="wrong")[0], 401)  # Check req('GET', '/status', token='wrong')[0] equals 401.
        self.assertEqual(req("POST", "/telemetry", sample)[0], 201)  # Check req('POST', '/telemetry', sample)[0] equals 201.
        # Check req('POST', '/telemetry', sample) equals (200, {'received': True, 'duplicate': True}).
        self.assertEqual(req("POST", "/telemetry", sample), (200, {"received": True, "duplicate": True}))
        self.assertEqual(req("GET", "/status")[1]["latest"], sample)  # Check req('GET', '/status')[1]['latest'] equals sample.

    def test_insecure_cloud_target_rejected(self):  # Define test_insecure_cloud_target_rejected(self).
        with self.assertRaises(ValueError):  # Enter self.assertRaises(ValueError). Its context manager handles exit from the block.
            cloud_sender("http://example.test/telemetry", KEY)  # Call cloud_sender with 'http://example.test/telemetry', KEY.


if __name__ == "__main__":  # Handle the case where __name__ == '__main__'.
    unittest.main()  # Call unittest.main.
