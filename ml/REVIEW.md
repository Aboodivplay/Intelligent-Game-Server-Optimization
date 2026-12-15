# Review a slowdown model

Use Node.js 22.6 or later from the project root. Keep exports private. Use one server, at least three separate, non-overlapping launches and enough normal and pre-slowdown observations in each split. Never assign new launch IDs to old data.

```sh
node ml/slowdown.mjs first.json second.json third.json > candidate.json
node ml/verify-candidate.mjs candidate.json first.json second.json third.json
```

Use a UTF-8 shell such as Command Prompt on Windows. Save the original exports in the same order and record the Git revision and Node version. The trainer reserves the newest launches for testing and the preceding group for validation. Only training observations determine scaling and coefficients.

1. Have a reviewer run the second command against the original files. It repeats training and compares every serialized field, including coefficients, launch lists and metrics. Even a whitespace edit to an export changes the dataset digest.
2. Stop on any error. Review event counts, precision, recall, lead times and the trend comparison. The candidate uses a fixed 0.80 threshold. Both validation and test must reach 80% event precision and recall. Passing these checks cannot establish that the supplied telemetry is genuine.
3. In a checkpoint deployment, submit the candidate under Remediation. Compare the returned model version with the review output before selecting it as owner. Submission alone does not activate the model. The API performs additional identity and split checks. Local replay is a review step and is not enforced by the API.
4. Restore the trend baseline to withdraw a model. Check automatic mode separately after switching. Retain the review output with the dataset version.

Run `node --test tests/slowdown.test.mjs` for a synthetic rehearsal. The SQL in [model-promotion.sql](../tests/model-promotion.sql) tests owner selection, version mismatch and restoration in a rolled-back fixture. Neither test measures field accuracy.

## Compare alert settings

Run the following command with the same exports in the same order.

```sh
node ml/slowdown.mjs --thresholds first.json second.json third.json > threshold-review.json
```

The report compares 50% through 99% on the validation launches. A setting needs at least 80% precision and 80% recall. Among qualifying settings, the highest F1 wins. Ties favor the setting closest to 80%, then the higher threshold. A null suggestion means no setting qualified.

Check the suggested setting once on the separate test launches. Compare the warning lead time and false alerts per normal hour against the trend rule. If precision or recall is missing, or either falls below 80%, collect new launches before drawing conclusions. Avoid tuning against the same test results again.

The report is advisory. It does not update the dashboard or promote a model. Automatic intervention still requires the fixed 80% threshold.
