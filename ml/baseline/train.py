"""Readable first forecasting baseline. Uses only reviewed, real server exports.
This offline logistic model provides a comparison for the hosted LSTM.
Run python train.py minecraft-training.json --healthy-periods-reviewed
"""
import argparse  # Load the Python modules argparse.
import json  # Load the Python modules json.
from datetime import datetime  # Import datetime from datetime.
from pathlib import Path  # Import Path from pathlib.
import numpy as np  # Load the Python modules numpy as np.

SIGNALS = ["cpu", "memory", "tps", "entities"]  # Assign ['cpu', 'memory', 'tps', 'entities'] to SIGNALS.

def seconds(value):  # Define seconds(value).
    # Return datetime.fromisoformat(value.replace('Z', '+00:00')).timestamp() to the caller.
    return datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()

def windows(data):  # Define windows(data).
    # Call sorted with data['samples'], key=lambda row: row['timestamp']. Store the result in rows.
    rows = sorted(data["samples"], key=lambda row: row["timestamp"])
    # Call sorted with (seconds(event['occurred_at']) for event in data['incidents']). Store the result in events.
    events = sorted(seconds(event["occurred_at"]) for event in data["incidents"])
    # Call np.array with [seconds(row['timestamp']) for row in rows]. Store the result in times.
    times = np.array([seconds(row["timestamp"]) for row in rows])
    # Call np.array with [[float(row[key]) for key in SIGNALS] for row in rows]. Store the result in values.
    values = np.array([[float(row[key]) for key in SIGNALS] for row in rows])
    # Handle the case where not np.isfinite(values).all() or len(set(times)) != len(times).
    if not np.isfinite(values).all() or len(set(times)) != len(times):
        # Raise ValueError('Samples must have unique times and finite measurements.') and leave the normal execution path.
        raise ValueError("Samples must have unique times and finite measurements.")
    features, labels, anchors = [], [], []  # Assign ([], [], []) to (features, labels, anchors).
    for index in range(11, len(rows)):  # Iterate over range(11, len(rows)) and bind each item to index.
        # Align the 12 inputs to five-second timestamps even on a one-second connector.
        grid = times[index] - np.arange(11, -1, -1) * 5  # Assign times[index] - np.arange(11, -1, -1) * 5 to grid.
        # Choose the most recent reading at or before each target time.
        positions = np.searchsorted(times, grid, side="right") - 1  # Assign np.searchsorted(times, grid, side='right') - 1 to positions.
        # Require enough history, unique inputs and a recent observation at every point.
        # Handle the case where positions[0] < 0 or np.any(np.diff(positions) <= 0) or np.any(grid - times[positions] >= 5).
        if positions[0] < 0 or np.any(np.diff(positions) <= 0) or np.any(grid - times[positions] >= 5):
            continue  # Skip the rest of this iteration and move to the next item.
        # Exclude measurements collected during the recovery period after an incident.
        # Handle the case where any((times[index] - 300 <= event <= times[index] for event in events)).
        if any(times[index]-300 <= event <= times[index] for event in events):
            continue  # Skip the rest of this iteration and move to the next item.
        # A confirmed event establishes the positive label. A negative needs the entire future horizon.
        # Call next with (event for event in events if 0 < event - times[index] <= 300), None. Store the result in upcoming.
        upcoming = next((event for event in events if 0 < event-times[index] <= 300), None)
        # For healthy windows require an observation at or beyond the end of the forecast.
        # Use upcoming for horizon when upcoming is not None, otherwise use times[index] + 300.
        horizon = upcoming if upcoming is not None else times[index] + 300
        # Stop at the first measurement at or after the horizon.
        last = np.searchsorted(times, horizon)  # Call np.searchsorted with times, horizon. Store the result in last.
        # An unobserved ending cannot establish a negative label.
        # Handle the case where upcoming is None and (last == len(times) or times[last] - horizon > 10).
        if upcoming is None and (last == len(times) or times[last] - horizon > 10):
            continue  # Skip the rest of this iteration and move to the next item.
        # Check coverage through the incident or the first confirmed healthy endpoint.
        end = horizon if upcoming is not None else times[last]  # Use horizon for end when upcoming is not None, otherwise use times[last].
        # Include all intermediate measurements when checking for interruptions.
        coverage = np.append(times[index:last], end)  # Append an entry through np with times[index:last], end. Store the result in coverage.
        # A gap longer than ten seconds makes the future outcome ambiguous.
        if np.any(np.diff(coverage) > 10):  # Handle the case where np.any(np.diff(coverage) > 10).
            continue  # Skip the rest of this iteration and move to the next item.
        # Summarize the selected measurements in chronological order.
        block = values[positions]  # Assign values[positions] to block.
        # Append an entry through features with np.concatenate([block[-1], block.mean(0), block.max(0), block[-1] - block[0]]).
        features.append(np.concatenate([block[-1], block.mean(0), block.max(0), block[-1]-block[0]]))
        # Mark windows that end before a confirmed incident within the forecast horizon.
        labels.append(int(upcoming is not None))  # Append an entry through labels with int(upcoming is not None).
        anchors.append(times[index])  # Append an entry through anchors with times[index].
    # Return (np.array(features), np.array(labels), np.array(anchors)) to the caller.
    return np.array(features), np.array(labels), np.array(anchors)

def metrics(labels, scores, threshold):  # Define metrics(labels, scores, threshold).
    predicted = scores >= threshold  # Assign scores >= threshold to predicted.
    tp = int(((labels == 1) & predicted).sum())  # Call int with ((labels == 1) & predicted).sum(). Store the result in tp.
    fp = int(((labels == 0) & predicted).sum())  # Call int with ((labels == 0) & predicted).sum(). Store the result in fp.
    fn = int(((labels == 1) & ~predicted).sum())  # Call int with ((labels == 1) & ~predicted).sum(). Store the result in fn.
    tn = int(((labels == 0) & ~predicted).sum())  # Call int with ((labels == 0) & ~predicted).sum(). Store the result in tn.
    # Return dict(tp=tp, fp=fp, fn=fn, tn=tn, precision=tp / max(1, tp + fp), recall=tp / max(1, tp + fn), false_positive_rate=fp / max(1,… to the caller.
    return dict(tp=tp, fp=fp, fn=fn, tn=tn, precision=tp/max(1,tp+fp), recall=tp/max(1,tp+fn), false_positive_rate=fp/max(1,fp+tn))

def train(data, reviewed):  # Define train(data, reviewed).
    if not reviewed:  # Handle the case where not reviewed.
        # Raise ValueError('Review healthy coverage and label all known incidents before treating unlabeled periods as healthy.') and leave the normal execution path.
        raise ValueError("Review healthy coverage and label all known incidents before treating unlabeled periods as healthy.")
    x,y,t = windows(data)  # Call windows with data. Store the result in (x, y, t).
    if len(x) < 2000 or len(data["incidents"]) < 10:  # Handle the case where len(x) < 2000 or len(data['incidents']) < 10.
        # Raise ValueError('Collect at least 2000 valid windows and 10 labeled server incidents across multiple sessions.
        raise ValueError("Collect at least 2000 valid windows and 10 labeled server incidents across multiple sessions. More independent incidents are strongly recommended.")
    # Time-ordered split with a 6-minute embargo: windows and future labels do not cross boundaries.
    first,second = t[int(len(t)*.6)],t[int(len(t)*.8)]  # Assign (t[int(len(t) * 0.6)], t[int(len(t) * 0.8)]) to (first, second).
    # Assign [t < first - 360, (t > first + 360) & (t < second - 360), t > second + 360] to masks.
    masks = [t < first-360, (t > first+360)&(t < second-360), t > second+360]
    # Handle the case where any((sum(mask) < 100 or len(np.unique(y[mask])) < 2 for mask in masks)).
    if any(sum(mask)<100 or len(np.unique(y[mask]))<2 for mask in masks):
        # Raise ValueError('Train, validation and test periods must each contain failures and healthy samples after the embargo.') and leave the normal execution path.
        raise ValueError("Train, validation and test periods must each contain failures and healthy samples after the embargo.")
    mean,std = x[masks[0]].mean(0),x[masks[0]].std(0)  # Assign (x[masks[0]].mean(0), x[masks[0]].std(0)) to (mean, std).
    std[std<1e-6]=1  # Assign 1 to std[std < 1e-06].
    z=(x-mean)/std  # Assign (x - mean) / std to z.
    a,b=z[masks[0]],y[masks[0]]  # Assign (z[masks[0]], y[masks[0]]) to (a, b).
    weights=np.zeros(a.shape[1]);bias=0.0  # Call np.zeros with a.shape[1]. Store the result in weights. Assign 0.0 to bias.
    # Fixed training budget; test data never chooses epochs or model parameters.
    for _ in range(1500):  # Iterate over range(1500) and bind each item to _.
        score=1/(1+np.exp(-np.clip(a@weights+bias,-30,30)))  # Assign 1 / (1 + np.exp(-np.clip(a @ weights + bias, -30, 30))) to score.
        error=score-b  # Assign score - b to error.
        weights-=.03*(a.T@error/len(a)+.001*weights)  # Update weights by subtracting 0.03 * (a.T @ error / len(a) + 0.001 * weights).
        bias-=.03*error.mean()  # Update bias by subtracting 0.03 * error.mean().
    score=1/(1+np.exp(-np.clip(z@weights+bias,-30,30)))  # Assign 1 / (1 + np.exp(-np.clip(z @ weights + bias, -30, 30))) to score.
    choices=[]  # Assign [] to choices.
    for threshold in np.arange(.5,1,.01):  # Iterate over np.arange(0.5, 1, 0.01) and bind each item to threshold.
        # Call metrics with y[masks[1]], score[masks[1]], threshold. Store the result in result.
        result=metrics(y[masks[1]],score[masks[1]],threshold)
        # Handle the case where result['precision'] >= 0.95 and result['false_positive_rate'] <= 0.01 and (result['tp'] >= 20).
        if result["precision"]>=.95 and result["false_positive_rate"]<=.01 and result["tp"]>=20:
            choices.append((result["recall"],float(threshold)))  # Append an entry through choices with (result['recall'], float(threshold)).
    # Use max(choices)[1] for threshold when choices, otherwise use 1.01.
    threshold=max(choices)[1] if choices else 1.01  # No alerts if the validation gate fails.
    test=metrics(y[masks[2]],score[masks[2]],threshold)  # Call metrics with y[masks[2]], score[masks[2]], threshold. Store the result in test.
    # Call dict with model='logistic temporal baseline', horizon_seconds=300, threshold=threshold, validation_gate_passed=bool(choices), held_out_test=test and 3 more.
    report=dict(model="logistic temporal baseline", horizon_seconds=300, threshold=threshold,
        validation_gate_passed=bool(choices), held_out_test=test, split="chronological 60/20/20 with 360-second embargo",  # Call bool with choices.
        # Combine the surrounding condition with deployment_ready=False, note="Sample metrics are correlated within incidents.
        deployment_ready=False, note="Sample metrics are correlated within incidents. Require incident-level review and a prospective shadow trial. Zero observed false positives is not a future guarantee.")
    # Call dict with signals=SIGNALS, feature_order='last,mean,max,delta over 12 five-second samples', mean=mean.tolist(), scale=std.tolist(), weights=weights.tolist() and 3 more.
    artifact=dict(signals=SIGNALS,feature_order="last,mean,max,delta over 12 five-second samples",mean=mean.tolist(),scale=std.tolist(),weights=weights.tolist(),bias=float(bias),threshold=threshold,report=report)
    return artifact  # Return artifact to the caller.

if __name__ == "__main__":  # Handle the case where __name__ == '__main__'.
    parser=argparse.ArgumentParser(description=__doc__)  # Call argparse.ArgumentParser with description=__doc__. Store the result in parser.
    # Register a command-line option through parser with 'dataset'. Register a command-line option through parser with '--healthy-periods-reviewed', action='store_true'.
    parser.add_argument("dataset");parser.add_argument("--healthy-periods-reviewed",action="store_true")
    # Write beside the working directory’s input files in an extracted download.
    # Register a command-line option through parser with '--output', default='baseline-review.json'.
    parser.add_argument("--output",default="baseline-review.json")
    args=parser.parse_args()  # Parse the command-line arguments through parser. Store the result in args.
    try:  # Start the operation whose errors are handled below.
        # Call train with json.loads(Path(args.dataset).read_text()), args.healthy_periods_reviewed. Store the result in artifact.
        artifact=train(json.loads(Path(args.dataset).read_text()),args.healthy_periods_reviewed)
        Path(args.output).write_text(json.dumps(artifact,indent=2))  # Write the generated source or settings to Path(args.output).
        print(json.dumps(artifact["report"],indent=2))  # Call print with json.dumps(artifact['report'], indent=2).
    except (ValueError,KeyError) as error:  # Handle (ValueError, KeyError) as error.
        # Raise SystemExit('Not ready for training: ' + str(error)) and leave the normal execution path.
        raise SystemExit("Not ready for training: "+str(error))
