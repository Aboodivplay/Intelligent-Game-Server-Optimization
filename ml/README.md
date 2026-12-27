# IGSO prediction models

## Five-minute Minecraft crash forecast

The private dashboard scores one server at a time. Forge or Fabric sends CPU load, Java heap usage, tick rate, milliseconds per tick, entities and players. The workspace API arranges the newest continuous readings on the five-second grid used in training. Sixty readings feed the LSTM. The Predictions tab shows the score, the operator's threshold, the model version and the timestamp of the last input. The threshold controls the on-screen status. The API calculates and saves a forecast as fresh telemetry arrives. The owner can view the latest result in Predictions.

## What changed from the original model

Ayham's supplied Keras checkpoint used eight inputs and a ten-minute target. The published mods collect six of those inputs. The adaptation selects the corresponding six input-weight rows, keeps the trained recurrent gates and 16-unit hidden layer, and fits a new logistic output for the supplied five-minute labels. The pipeline fits input and output normalization on training sessions. Loaded chunks and GC pause time are excluded. The model maps dataset RAM percentage to the agent's Java heap percentage. Check that these measurements behave comparably on real servers.

The API starts a new window after a telemetry interruption or a change in loader, game version or sampling interval. Faster agents contribute the nearest observed reading to each five-second grid point. A stale, incomplete or mismatched window yields a status message. The score is experimental and has not been calibrated against actual Minecraft crashes.

## Reproduce the adaptation

Install Python, NumPy, pandas and pyfive 0.4.0 in a virtual environment. From the project root, run:

```sh
python ml/adapt_model.py "/path/to/GP" --output supabase/functions/igso-api/crash-model.json
node --test tests/prediction.test.mjs
```

The input folder must contain the original `models/lstm_model.keras`, `models/config.json` and `data/synthetic_telemetry.csv`. The adaptation reads the checkpoint tensors and uses the dataset's predefined session splits. It skips confirmed crash rows and excludes end-of-session negatives without a full five minutes of follow-up. It prints the evaluation and source checksums. The JavaScript tests check serving scores against the Python calculation for two distinct sequences.

## Synthetic evaluation at a score threshold of 0.80

| Split | Sessions | Windows | Precision | Recall | Average precision |
| --- | ---: | ---: | ---: | ---: | ---: |
| Training | 84 | 20,950 | 98.9% | 52.2% | 95.1% |
| Validation | 24 | 5,775 | 99.7% | 46.8% | 92.7% |
| Test | 12 | 2,901 | 88.2% | 49.7% | 88.8% |

The test set contained 360 positive windows. The model flagged 179 correctly, missed 181 and flagged 24 negative windows. Three of the six simulated crash sessions received at least one warning during the five minutes before the crash. Overlapping windows share readings, so 2,901 windows do not represent 2,901 independent incidents. Real-server validation is still pending. Email alerts require a configured sender.

Original checkpoint SHA-256: `6e0b8f2e3e1a73f6be37f8b32403bfb10dd1f7f9c2f67a51794f6e31171c3855`.

The [offline logistic baseline](baseline/README.md) uses reviewed exports from an individual server. Its source matches the downloadable training ZIP. Its report stays local.

## Slowdown model evaluation

Use Node.js 22.6 or later from the project root. Keep exports private. Use one server, at least three separate, non-overlapping launches and enough normal and pre-slowdown observations in each split. Never assign new launch IDs to old data.

```sh
node "ml/BD slowdown.mjs" first.json second.json third.json > candidate.json
node "ml/BD verify-candidate.mjs" candidate.json first.json second.json third.json
```

Use a UTF-8 shell such as Command Prompt on Windows. Save the original exports in the same order and record the Git revision and Node version. The trainer reserves the newest launches for testing and the preceding group for validation. Only training observations determine scaling and coefficients.

1. Have a reviewer run the second command against the original files. It repeats training and compares every serialized field, including coefficients, launch lists and metrics. Even a whitespace edit to an export changes the dataset digest.
2. Stop on any error. Review event counts, precision, recall, lead times and the trend comparison. The candidate uses a fixed 0.80 threshold. Both validation and test must reach 80% event precision and recall. Passing these checks cannot establish that the supplied telemetry is genuine.
3. In a checkpoint deployment, submit the candidate under Remediation. Compare the returned model version with the review output before selecting it as owner. Submission alone does not activate the model. The API performs additional identity and split checks. Local replay is a review step and is not enforced by the API.
4. Restore the trend baseline to withdraw a model. Check automatic mode separately after switching. Retain the review output with the dataset version.

Run `node --test tests/slowdown.test.mjs` for a synthetic evaluation. The SQL in [model-promotion.sql](../tests/model-promotion.sql) tests owner selection, version mismatch and restoration in a rolled-back fixture. Neither test measures field accuracy.

### Alert threshold selection

Run the following command with the same exports in the same order.

```sh
node "ml/BD slowdown.mjs" --thresholds first.json second.json third.json > threshold-review.json
```

The report compares 50% through 99% on the validation launches. A setting needs at least 80% precision and 80% recall. Among qualifying settings, the highest F1 wins. Ties favor the setting closest to 80%, then the higher threshold. A null suggestion means no setting qualified.

Check the suggested setting once on the separate test launches. Compare the warning lead time and false alerts per normal hour against the trend rule. If precision or recall is missing, or either falls below 80%, collect new launches before drawing conclusions. Avoid tuning against the same test results again.

The report is advisory. It does not update the dashboard or promote a model. Automatic intervention still requires the fixed 80% threshold.
