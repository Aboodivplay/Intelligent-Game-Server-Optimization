# Offline logistic baseline

The dashboard runs an experimental six-input LSTM. This separate script fits a logistic classifier to reviewed exports from a single Forge or Fabric server. Its output stays in your working folder. Running it leaves the hosted model unchanged.

1. In Predictions, label confirmed server incidents and export the training data. Each export contains up to 10,000 samples. Combine overlapping exports from the same server, deduplicating timestamps and incident labels. Review gaps and confirm that healthy periods are covered. Keep the exports private.
2. Extract the ZIP, open a terminal in the extracted folder and install NumPy in your Python environment with `python -m pip install numpy`.
3. Run `python train.py minecraft-training.json --healthy-periods-reviewed` using the filename of your reviewed dataset. The script needs at least 2,000 eligible windows and ten incident records, with both classes represented in each split.
4. Read the metrics in `baseline-review.json`. A failed validation gate sets the threshold above one, disabling positive predictions. The test data is held out when choosing that threshold.

For each candidate, the script takes 12 measurements at five-second target times over the previous 55 seconds. It rejects missing grid points and checks coverage to a confirmed incident or the end of the five-minute forecast horizon. Features summarize CPU, heap, TPS and entities. Chronological splits use boundaries at 60 and 80 percent with a six-minute exclusion on each side. Normalization uses training data only. Scores from overlapping windows are correlated. Evaluate separate incidents and new sessions before making claims about performance.
