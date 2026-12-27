"""Run a 60-second simulated upstream outage on the actual local HTTP/SQLite path."""

import json  # Load the Python modules json.
import argparse  # Load the Python modules argparse.
import tempfile  # Load the Python modules tempfile.
import threading  # Load the Python modules threading.
import time  # Load the Python modules time.
from contextlib import closing, nullcontext  # Import closing, nullcontext from contextlib.
from http.client import HTTPConnection  # Import HTTPConnection from http.client.
from http.server import HTTPServer  # Import HTTPServer from http.server.
from pathlib import Path  # Import Path from pathlib.

from collector import Store, make_handler, relay_loop  # Import Store, make_handler, relay_loop from collector.
from test_collector import KEY, SERVER, reading, request_in_process  # Import KEY, SERVER, reading, request_in_process from test_collector.


def run(in_process=False):  # Define run(in_process=False).
    with tempfile.TemporaryDirectory() as temp:  # Enter tempfile.TemporaryDirectory() as temp. Its context manager handles exit from the block.
        path = Path(temp) / "experiment.sqlite3"  # Assign Path(temp) / 'experiment.sqlite3' to path.
        store = Store(path, capacity=40)  # Call Store with path, capacity=40. Store the result in store.
        actual, expected = [], []  # Assign ([], []) to (actual, expected).
        start = time.monotonic()  # Read a clock that only advances through time. Store the result in start.

        def upstream(body):  # Define upstream(body).
            if time.monotonic() - start < 60:  # Handle the case where time.monotonic() - start < 60.
                return 503  # Return 503 to the caller.
            actual.append(json.loads(body)["sampleId"])  # Append an entry through actual with json.loads(body)['sampleId'].
            return 201  # Return 201 to the caller.

        def start_worker(current):  # Define start_worker(current).
            stop = threading.Event()  # Call threading.Event. Store the result in stop.
            # Call threading.Thread with target=relay_loop, args=(current, SERVER, upstream, stop). Store the result in thread.
            thread = threading.Thread(target=relay_loop, args=(current, SERVER, upstream, stop))
            thread.start()  # Start the worker or process through thread.
            return stop, thread  # Return (stop, thread) to the caller.

        handler = make_handler(store, SERVER, KEY, True)  # Call make_handler with store, SERVER, KEY, True. Store the result in handler.
        # Enter nullcontext() if in_process else HTTPServer(('127.0.0.1', 0), handler) as http. Its context manager handles exit from the block.
        with (nullcontext() if in_process else HTTPServer(("127.0.0.1", 0), handler)) as http:
            if http:  # Handle the case where http.
                # Call threading.Thread with target=http.serve_forever. Store the result in listener.
                listener = threading.Thread(target=http.serve_forever)
                listener.start()  # Start the worker or process through listener.
            stop, worker = start_worker(store)  # Call start_worker with store. Store the result in (stop, worker).
            try:  # Start the operation whose errors are handled below.
                for i in range(30):  # Iterate over range(30) and bind each item to i.
                    # Pause the worker through time with max(0, start + 2 * i - time.monotonic()).
                    time.sleep(max(0, start + 2*i - time.monotonic()))
                    if i == 15:  # Handle the case where i == 15.
                        stop.set()  # Call stop.set.
                        worker.join()  # Wait for the worker to finish through worker.
                        stop, worker = start_worker(Store(path))  # Call start_worker with Store(path). Store the result in (stop, worker).
                    # Call reading with platform='Fabric' if i % 2 else 'Forge'. Store the result in sample.
                    sample = reading(platform="Fabric" if i % 2 else "Forge")
                    if in_process:  # Handle the case where in_process.
                        # Require request_in_process(handler, 'POST', '/telemetry', sample)[0] == 201; an assertion failure stops this check.
                        assert request_in_process(handler, "POST", "/telemetry", sample)[0] == 201
                    else:  # Handle the alternative when the preceding condition is false.
                        # Enter closing(HTTPConnection('127.0.0.1', http.server_port, timeout=5)) as client. Its context manager handles exit from the block.
                        with closing(HTTPConnection("127.0.0.1", http.server_port, timeout=5)) as client:
                            # Call client.request with 'POST', '/telemetry', json.dumps(sample), {'Content-Type': 'application/json', 'Authorization': 'Bearer ' + KEY}.
                            client.request("POST", "/telemetry", json.dumps(sample),
                                           # Supply {"Content-Type": "application/json", "Authorization": "Bearer "+KEY}) as part of run.
                                           {"Content-Type": "application/json", "Authorization": "Bearer "+KEY})
                            response = client.getresponse()  # Call client.getresponse. Store the result in response.
                            assert response.status == 201  # Require response.status == 201; an assertion failure stops this check.
                            response.read()  # Call response.read.
                    expected.append(sample["sampleId"])  # Append an entry through expected with sample['sampleId'].
                peak = store.status(SERVER)["pending"]  # Assign store.status(SERVER)['pending'] to peak.
                # Repeat while len(actual) < len(expected) and time.monotonic() - start < 90.
                while len(actual) < len(expected) and time.monotonic() - start < 90:
                    time.sleep(.1)  # Pause the worker through time with 0.1.
                elapsed = time.monotonic() - start - 60  # Assign time.monotonic() - start - 60 to elapsed.
                assert peak == 30 and actual == expected  # Require peak == 30 and actual == expected; an assertion failure stops this check.
                # Require store.status(SERVER)['pending'] == 0 and elapsed < 30; an assertion failure stops this check.
                assert store.status(SERVER)["pending"] == 0 and elapsed < 30
                # Call print with f'60 s outage; worker restarted at 30 s; peak queue {peak}/40; {len(actual)} unique samples delivered in order; cleared in {e….
                print(f"60 s outage; worker restarted at 30 s; peak queue {peak}/40; "
                      f"{len(actual)} unique samples delivered in order; cleared in {elapsed:.2f} s after recovery.")  # Call len with actual.
            finally:  # Run cleanup when the preceding operation finishes or raises an error.
                stop.set()  # Call stop.set.
                worker.join()  # Wait for the worker to finish through worker.
                if http:  # Handle the case where http.
                    http.shutdown()  # Call http.shutdown.
                    listener.join()  # Wait for the worker to finish through listener.


if __name__ == "__main__":  # Handle the case where __name__ == '__main__'.
    parser = argparse.ArgumentParser(description=__doc__)  # Call argparse.ArgumentParser with description=__doc__. Store the result in parser.
    # Register a command-line option through parser with '--in-process', action='store_true', help='Use an in-memory HTTP connection'.
    parser.add_argument("--in-process", action="store_true", help="Use an in-memory HTTP connection")
    run(parser.parse_args().in_process)  # Run the requested operation with parser.parse_args().in_process.
