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
