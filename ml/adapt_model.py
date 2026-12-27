"""Adapt Ayham's saved LSTM to the six sensors on our servers and a five-minute target.

Usage: python ml/adapt_model.py <GP folder> --output <model.json>
Requires numpy, pandas and pyfive==0.4.0. Inputs in the original GP folder are read-only.
"""
import argparse  # Load the Python modules argparse.
import hashlib  # Load the Python modules hashlib.
import json  # Load the Python modules json.
import tempfile  # Load the Python modules tempfile.
import zipfile  # Load the Python modules zipfile.
from pathlib import Path  # Import Path from pathlib.

import numpy as np  # Load the Python modules numpy as np.
import pandas as pd  # Load the Python modules pandas as pd.
import pyfive  # Load the Python modules pyfive.

# Assign ['cpu_usage_percent', 'ram_usage_percent', 'tps', 'mspt', 'entity_count', 'player_count'] to FEATURES.
FEATURES = ["cpu_usage_percent", "ram_usage_percent", "tps", "mspt", "entity_count", "player_count"]
# Assign ['cpu', 'memory', 'tps', 'mspt', 'entities', 'players'] to LIVE_FIELDS.
LIVE_FIELDS = ["cpu", "memory", "tps", "mspt", "entities", "players"]
WINDOW = 60  # Assign 60 to WINDOW.
STEP_SECONDS = 5  # Assign 5 to STEP_SECONDS.
TARGET = "crash_within_5min"  # Assign 'crash_within_5min' to TARGET.
THRESHOLD = 0.8  # Assign 0.8 to THRESHOLD.


# [Sync] Load the recurrent weights from the saved model.
def read_encoder(folder):
    """Keep the trained memory gates and hidden layer. Select the six measured input rows by name."""
    # Decode JSON text through json with (folder / 'models/config.json').read_text(). Store the result in config.
    config = json.loads((folder / "models/config.json").read_text())
    rows = [config["features"].index(name) for name in FEATURES]  # Assign [config['features'].index(name) for name in FEATURES] to rows.
    assert config["window"] == WINDOW  # Require config['window'] == WINDOW; an assertion failure stops this check.
    checkpoint = folder / "models/lstm_model.keras"  # Assign folder / 'models/lstm_model.keras' to checkpoint.
    # Enter tempfile.TemporaryDirectory() as directory, zipfile.ZipFile(checkpoint) as archive. Its context manager handles exit from the block.
    with tempfile.TemporaryDirectory() as directory, zipfile.ZipFile(checkpoint) as archive:
        # Call archive.extract with 'model.weights.h5', directory. Store the result in weights.
        weights = archive.extract("model.weights.h5", directory)
        with pyfive.File(weights) as h5:  # Enter pyfive.File(weights) as h5. Its context manager handles exit from the block.
            # [Sync] Load one named array from the saved encoder.
            def read(path):
                # Return np.array(h5['layers/' + path][:], dtype=np.float32) to the caller.
                return np.array(h5["layers/" + path][:], dtype=np.float32)
            kernel = read("lstm/cell/vars/0")[rows]  # Assign read('lstm/cell/vars/0')[rows] to kernel.
            recurrent = read("lstm/cell/vars/1")  # Call read with 'lstm/cell/vars/1'. Store the result in recurrent.
            bias = read("lstm/cell/vars/2")  # Call read with 'lstm/cell/vars/2'. Store the result in bias.
            hidden = read("dense/vars/0")  # Call read with 'dense/vars/0'. Store the result in hidden.
            offset = read("dense/vars/1")  # Call read with 'dense/vars/1'. Store the result in offset.
    # Require kernel.shape == (6, 128) and recurrent.shape == (32, 128) and (hidden.shape == (32, 16)); an assertion failure stops this check.
    assert kernel.shape == (6,128) and recurrent.shape == (32,128) and hidden.shape == (32,16)
    return kernel, recurrent, bias, hidden, offset  # Return (kernel, recurrent, bias, hidden, offset) to the caller.


# [Sync] Map a bounded model input to a score between zero and one.
def sigmoid(x):
    return 1 / (1 + np.exp(-np.clip(x, -60, 60)))  # Return 1 / (1 + np.exp(-np.clip(x, -60, 60))) to the caller.


# [Sync] Convert measurement sequences into recurrent feature vectors.
def encode(windows, encoder):
    """Run the saved Keras LSTM with fresh state for each five-minute observation window."""
    kernel, recurrent, bias, hidden, offset = encoder  # Assign encoder to (kernel, recurrent, bias, hidden, offset).
    inputs = windows @ kernel + bias  # Assign windows @ kernel + bias to inputs.
    # Call np.zeros with (len(windows), recurrent.shape[0]), dtype=np.float32. Store the result in h.
    h = np.zeros((len(windows), recurrent.shape[0]), dtype=np.float32)
    cell = np.zeros_like(h)  # Call np.zeros_like with h. Store the result in cell.
    for step in range(WINDOW):  # Iterate over range(WINDOW) and bind each item to step.
        # Call np.split with inputs[:, step] + h @ recurrent, 4, axis=1. Store the result in (i, f, candidate, o).
        i, f, candidate, o = np.split(inputs[:, step] + h @ recurrent, 4, axis=1)
        cell = sigmoid(f) * cell + sigmoid(i) * np.tanh(candidate)  # Assign sigmoid(f) * cell + sigmoid(i) * np.tanh(candidate) to cell.
        h = sigmoid(o) * np.tanh(cell)  # Assign sigmoid(o) * np.tanh(cell) to h.
    return np.maximum(h @ hidden + offset, 0)  # Return np.maximum(h @ hidden + offset, 0) to the caller.


# [Sync] Build normalized sequences and labels for one data split.
def windows_for_split(frame, mean, scale, encoder):
    encoded, targets, sessions = [], [], []  # Assign ([], [], []) to (encoded, targets, sessions).
    for name, group in frame.groupby("session_id"):  # Iterate over frame.groupby('session_id') and bind each item to (name, group).
        times = pd.to_datetime(group.timestamp, utc=True)  # Call pd.to_datetime with group.timestamp, utc=True. Store the result in times.
        # Handle the case where not times.diff().iloc[1:].eq(pd.Timedelta(seconds=STEP_SECONDS)).all().
        if not times.diff().iloc[1:].eq(pd.Timedelta(seconds=STEP_SECONDS)).all():
            # Raise ValueError(f'Unexpected sampling gap in {name}') and leave the normal execution path.
            raise ValueError(f"Unexpected sampling gap in {name}")
        # A crash ends the session. An uneventful window needs a full future horizon to label it.
        # Call np.flatnonzero with group.event_confirmed.to_numpy(). Store the result in event.
        event = np.flatnonzero(group.event_confirmed.to_numpy())
        # Use int(event[0]) for stop when len(event), otherwise use len(group) - WINDOW.
        stop = int(event[0]) if len(event) else len(group) - WINDOW
        ends = np.arange(WINDOW - 1, stop)  # Call np.arange with WINDOW - 1, stop. Store the result in ends.
        if not len(ends):  # Handle the case where not len(ends).
            continue  # Skip the rest of this iteration and move to the next item.
        # Convert the array element type through ((group[FEATURES].to_numpy() - mean) / scale) with np.float32. Store the result in values.
        values = ((group[FEATURES].to_numpy() - mean) / scale).astype(np.float32)
        for start in range(0, len(ends), 128):  # Iterate over range(0, len(ends), 128) and bind each item to start.
            batch = ends[start:start + 128]  # Assign ends[start:start + 128] to batch.
            indices = batch[:, None] + np.arange(1 - WINDOW, 1)  # Assign batch[:, None] + np.arange(1 - WINDOW, 1) to indices.
            encoded.append(encode(values[indices], encoder))  # Append an entry through encoded with encode(values[indices], encoder).
        targets.extend(group[TARGET].to_numpy()[ends])  # Append the supplied entries through targets with group[TARGET].to_numpy()[ends].
        sessions.extend([name] * len(ends))  # Append the supplied entries through sessions with [name] * len(ends).
    # Return (np.concatenate(encoded), np.array(targets), np.array(sessions)) to the caller.
    return np.concatenate(encoded), np.array(targets), np.array(sessions)


# [Sync] Fit the crash classifier on the encoded training examples.
def fit_output(features, labels):
    """Fit a regularized logistic output to the five-minute labels using training sessions only."""
    # Compute the arithmetic mean through features with axis=0, dtype=np.float64. Store the result in mean.
    mean = features.mean(axis=0, dtype=np.float64)
    # Call np.maximum with features.std(axis=0, dtype=np.float64), 1e-06. Store the result in scale.
    scale = np.maximum(features.std(axis=0, dtype=np.float64), 1e-6)
    # Call np.column_stack with ((features - mean) / scale, np.ones(len(labels))). Store the result in x.
    x = np.column_stack(((features - mean) / scale, np.ones(len(labels))))
    weights = np.zeros(x.shape[1])  # Call np.zeros with x.shape[1]. Store the result in weights.
    penalty = np.diag([0.001] * (x.shape[1] - 1) + [0.0])  # Call np.diag with [0.001] * (x.shape[1] - 1) + [0.0]. Store the result in penalty.
    for _ in range(40):  # Iterate over range(40) and bind each item to _.
        p = sigmoid(x @ weights)  # Call sigmoid with x @ weights. Store the result in p.
        gradient = x.T @ (p - labels) / len(x) + penalty @ weights  # Assign x.T @ (p - labels) / len(x) + penalty @ weights to gradient.
        # Assign x.T @ ((p * (1 - p))[:, None] * x) / len(x) + penalty to curvature.
        curvature = x.T @ ((p * (1 - p))[:, None] * x) / len(x) + penalty
        step = np.linalg.solve(curvature, gradient)  # Call np.linalg.solve with curvature, gradient. Store the result in step.
        weights -= step  # Update weights by subtracting step.
        if np.max(np.abs(step)) < 1e-7:  # Handle the case where np.max(np.abs(step)) < 1e-07.
            break  # Exit the nearest loop.
    # Fold the output scaler into one weight vector so serving uses the same calculation.
    kernel = weights[:-1] / scale  # Assign weights[:-1] / scale to kernel.
    return kernel, float(weights[-1] - mean @ kernel)  # Return (kernel, float(weights[-1] - mean @ kernel)) to the caller.


# [Sync] Measure classifier performance for the supplied sessions.
def evaluate(features, labels, sessions, head, bias):
    scores = sigmoid(features @ head + bias)  # Call sigmoid with features @ head + bias. Store the result in scores.
    flagged = scores >= THRESHOLD  # Assign scores >= THRESHOLD to flagged.
    tp = int(np.sum(flagged & (labels == 1)))  # Call int with np.sum(flagged & (labels == 1)). Store the result in tp.
    fp = int(np.sum(flagged & (labels == 0)))  # Call int with np.sum(flagged & (labels == 0)). Store the result in fp.
    positives = int(labels.sum())  # Call int with labels.sum(). Store the result in positives.
    order = np.argsort(-scores, kind="stable")  # Call np.argsort with -scores, kind='stable'. Store the result in order.
    ordered = labels[order]  # Assign labels[order] to ordered.
    # Call np.flatnonzero with np.r_[np.diff(scores[order]) != 0, True]. Store the result in ends.
    ends = np.flatnonzero(np.r_[np.diff(scores[order]) != 0, True])
    hits = np.cumsum(ordered)[ends]  # Assign np.cumsum(ordered)[ends] to hits.
    # Assign (np.diff(np.r_[0, hits]) * hits / (ends + 1)).sum() / positives to average_precision.
    average_precision = (np.diff(np.r_[0, hits]) * hits / (ends + 1)).sum() / positives
    # Return dict(sessions=len(set(sessions)), windows=len(labels), positive_windows=positives, true_positive=tp, false_positive=fp, false… to the caller.
    return dict(sessions=len(set(sessions)), windows=len(labels), positive_windows=positives,
                # Supply true_positive=tp, false_positive=fp, false_negative=positives-tp as part of evaluate.
                true_positive=tp, false_positive=fp, false_negative=positives-tp,
                true_negative=int(len(labels)-positives-fp), precision=tp/max(1,tp+fp),  # Call int with len(labels) - positives - fp.
                recall=tp/positives, average_precision=float(average_precision),  # Call float with average_precision.
                crash_sessions_warned=len(set(sessions[flagged & (labels==1)])),  # Call len with set(sessions[flagged & (labels == 1)]).
                crash_sessions=len(set(sessions[labels==1])))  # Call len with set(sessions[labels == 1]).


# [Sync] Adapt the crash model and export the resulting parameters.
def main():
    parser = argparse.ArgumentParser(description=__doc__)  # Call argparse.ArgumentParser with description=__doc__. Store the result in parser.
    parser.add_argument("folder", type=Path)  # Register a command-line option through parser with 'folder', type=Path.
    # Register a command-line option through parser with '--output', type=Path, required=True.
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()  # Parse the command-line arguments through parser. Store the result in args.
    source = args.folder / "data/synthetic_telemetry.csv"  # Assign args.folder / 'data/synthetic_telemetry.csv' to source.
    # Sort rows by the specified field through pd.read_csv(source) with ['session_id', 'timestamp']. Store the result in df.
    df = pd.read_csv(source).sort_values(["session_id","timestamp"])
    # Handle the case where not df.data_origin.eq('synthetic_simulation').all() or df.groupby('session_id').split.nunique().max() != 1 or df.duplicated([….
    if (not df.data_origin.eq("synthetic_simulation").all() or
            df.groupby("session_id").split.nunique().max() != 1 or  # Call df.groupby('session_id').split.nunique().max.
            df.duplicated(["session_id","timestamp"]).any()):  # Call df.duplicated(['session_id', 'timestamp']).any.
        # Raise ValueError('Check data origin, split boundaries and duplicate samples.') and leave the normal execution path.
        raise ValueError("Check data origin, split boundaries and duplicate samples.")
    train = df[df.split == "train"]  # Assign df[df.split == 'train'] to train.
    mean = train[FEATURES].mean().to_numpy()  # Call train[FEATURES].mean().to_numpy. Store the result in mean.
    # Call train[FEATURES].std(ddof=0).replace(0, 1).to_numpy. Store the result in scale.
    scale = train[FEATURES].std(ddof=0).replace(0,1).to_numpy()
    encoder = read_encoder(args.folder)  # Call read_encoder with args.folder. Store the result in encoder.
    # Call windows_for_split with train, mean, scale, encoder. Store the result in (x, y, sessions).
    x, y, sessions = windows_for_split(train, mean, scale, encoder)
    head, bias = fit_output(x, y)  # Call fit_output with x, y. Store the result in (head, bias).
    metrics = {"train": evaluate(x,y,sessions,head,bias)}  # Assign {'train': evaluate(x, y, sessions, head, bias)} to metrics.
    for split in ["validation","test"]:  # Iterate over ['validation', 'test'] and bind each item to split.
        # Call windows_for_split with df[df.split == split], mean, scale, encoder. Store the result in (x, y, sessions).
        x,y,sessions = windows_for_split(df[df.split == split], mean, scale, encoder)
        metrics[split] = evaluate(x,y,sessions,head,bias)  # Call evaluate with x, y, sessions, head, bias. Store the result in metrics[split].
    # Call dict with version='igso-lstm-5m-v1', fields=LIVE_FIELDS, steps=WINDOW, stepSeconds=STEP_SECONDS, horizonMinutes=5 and 9 more. Store the result in model.
    model = dict(version="igso-lstm-5m-v1", fields=LIVE_FIELDS, steps=WINDOW, stepSeconds=STEP_SECONDS,
                 horizonMinutes=5, mean=mean.tolist(), scale=scale.tolist(),  # Call mean.tolist.
                 inputKernel=encoder[0].tolist(), recurrentKernel=encoder[1].tolist(),  # Call encoder[0].tolist.
                 gateBias=encoder[2].tolist(), hiddenKernel=encoder[3].tolist(), hiddenBias=encoder[4].tolist(),  # Call encoder[2].tolist.
                 outputKernel=head.tolist(), outputBias=bias)  # Call head.tolist.
    # Write the generated source or settings to args.output.
    args.output.write_text(json.dumps(model, separators=(",",":"), allow_nan=False)+"\n", encoding="utf-8")
    print(json.dumps(metrics, indent=2))  # Call print with json.dumps(metrics, indent=2).
    # Call print with 'Checkpoint SHA-256:', hashlib.sha256((args.folder / 'models/lstm_model.keras').read_bytes()).hexdigest().
    print("Checkpoint SHA-256:", hashlib.sha256((args.folder/"models/lstm_model.keras").read_bytes()).hexdigest())
    # Call print with 'Dataset SHA-256:', hashlib.sha256(source.read_bytes()).hexdigest().
    print("Dataset SHA-256:", hashlib.sha256(source.read_bytes()).hexdigest())


if __name__ == "__main__":  # Handle the case where __name__ == '__main__'.
    main()  # Call main.
