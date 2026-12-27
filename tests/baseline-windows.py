"""Check the offline baseline's time grid and future labels on two connector cadences."""
# Load the trainer without running its command-line entry point.
import runpy  # Loads runpy for this module.
# Produce unambiguous UTC timestamps from elapsed seconds.
from datetime import datetime, timezone  # Loads from datetime datetime, timezone for this module.
# Resolve the trainer relative to the repository checkout.
from pathlib import Path  # Loads from pathlib Path for this module.

# Read the production function used to convert an export into windows.
# Sets windows to runpy.run_path(str(Path(__file__).resolve().parents[1] / "ml/baseline/train.py"))["windows"].
windows = runpy.run_path(str(Path(__file__).resolve().parents[1] / "ml/baseline/train.py"))["windows"]


# Match the timestamp representation accepted by the trainer.
def stamp(seconds):  # Define stamp() with the arguments supplied by the caller.
    # Express the synthetic clock in UTC.
    return datetime.fromtimestamp(seconds, timezone.utc).isoformat()  # Returns datetime.fromtimestamp(seconds, timezone.utc).isoformat().


# Build a single session with an optional confirmed incident.
def dataset(seconds, incident=None):  # Define dataset() with the arguments supplied by the caller.
    # Increasing CPU values make the selected lookback duration easy to check.
    # Sets rows to [dict(timestamp=stamp(t), cpu=t / 10, memory=50, tps=20, entities=3) for t in seconds].
    rows = [dict(timestamp=stamp(t), cpu=t / 10, memory=50, tps=20, entities=3) for t in seconds]
    # Keep the incident absent for the verified healthy case.
    # Sets labels to [] if incident is None else [dict(occurred_at=stamp(incident))].
    labels = [] if incident is None else [dict(occurred_at=stamp(incident))]
    # Match the samples and incidents keys in the dashboard export.
    return dict(samples=rows, incidents=labels)  # Returns dict(samples=rows, incidents=labels).


# Compare the feature vector at the first complete window for both cadences.
for interval in (1, 5):  # Repeats the block for interval in (1, 5).
    # Each healthy input has exactly 300 seconds of follow-up at the first anchor.
    # Split the test dataset into time windows and keep the requested outputs.
    features, labels, anchors = windows(dataset(range(0, 356, interval)))
    # Twelve points five seconds apart span 55 seconds.
    # Requires this condition to pass — anchors.tolist() == [55.0] and labels.tolist() == [0].
    assert anchors.tolist() == [55.0] and labels.tolist() == [0]
    # CPU increases by 5.5 percentage points over the input window.
    assert features[0, 12] == 5.5  # Requires this condition to pass — features[0, 12] == 5.5.
    # A confirmed crash supplies a positive label even when collection ends there.
    # Split the test dataset into time windows and keep the requested outputs.
    _, labels, anchors = windows(dataset(range(0, 101, interval), incident=100))
    # Windows before the event are positive and the crash itself is excluded.
    # Requires this condition to pass — len(labels) and labels.min() == 1 and anchors.max() < 100.
    assert len(labels) and labels.min() == 1 and anchors.max() < 100

# A gap in follow-up must prevent an unobserved period being labeled healthy.
_, labels, _ = windows(dataset([*range(0, 101), *range(120, 356)]))  # Split the test dataset into time windows and keep the requested outputs.
# No window has enough continuous coverage before and after its anchor.
assert len(labels) == 0  # Requires this condition to pass — len(labels) == 0.
