# GP2 requirements and operator guide

This guide follows the 18 functional requirements in Full Documentation GP2 Revised. It distinguishes implemented behavior, automated evidence and field acceptance. A feature can work in a test world while its performance on a busy server remains unmeasured.

| ID | Behavior | Evidence and limits |
| --- | --- | --- |
| FR01 | Capture UTC time, CPU, JVM heap, TPS, MSPT, entities and players every 1–5 seconds. Unavailable CPU or MSPT remains empty. | Fabric 26.3 world test. The interval applies during ticking gameplay. |
| FR02 | Score the onset of a sustained slowdown in the next five minutes. Keep the crash LSTM separate. | Trend baseline and optional logistic model. Test sequences cover threshold boundaries. Field accuracy is open. |
| FR03 | Show signals that raise the slowdown score and measured values. On elevated crash scores, compare each signal with its training mean. | Values are associations. Inspect the game before deciding to act. |
| FR04 | Overview shows measurements, timestamps, trend and forecast. Remediation lists episodes and decisions. | Desktop and phone browser tests. The overview displays source age in seconds, flags a reading stale after three sampling intervals and hides its active forecast. The heartbeat has its own connection grace period. |
| FR05 | Verify the account and current session. Scope invited readers to their assigned sections. Keep locations, decisions and model promotion private. | Owner and observer tests in SQL, JS and the browser. Multiplayer field demonstration is open. |
| FR06 | Build a Forge 1.20.1 mod without changing engine code. | Forge game test exercises the simulation-distance API. 44 loader and release combinations have download checks. |
| FR07 | Show horizon, generation and observation times, version and threshold. | Both scores are experimental. Calibration is open. |
| FR08 | Expire telemetry, its forecasts, slowdown episodes, crash reports and queued warnings at 30 days. Keep action evidence and account audits 90 days. | pg_cron runs every ten minutes. Sample cleanup removes up to 20,000 expired rows per run. Check backlog after prolonged outages. Live maps are replaced and stale locations hidden immediately. |
| FR09 | Validate fields, deduplicate sample IDs and use past readings from one continuous launch. | Gaps, unavailable values, mismatches and stale windows suppress scoring. The direct API and the SQLite collector retain the connector’s launch ID. Five-minute slowdown windows require an identified launch. Earlier untagged data remains available in history. |
| FR10 | Train offline, evaluate held-out launches, review a candidate, promote or restore the trend baseline. | Model and dataset hashes identify the reviewed report. Metrics are supplied by the owner. Reproduce them independently. |
| FR11 | Set a score threshold from 50–99%, initially 80%. Opt into browser notices. A slowdown alert remains open through sustained high scores and new episodes have a five-minute cooldown. | SQL deduplication. Separate crash mail requires a configured sender and has a 30-minute cooldown. Mail delivery is unverified. |
| FR12 | Set interval, bounds, cooldown and automatic mode under Remediation. | Backend checks ranges. Runtime interval updates require connector 2.4 and a direct dashboard connection. |
| FR13 | Export telemetry, forecasts, alerts or intervention records with server IDs and times as JSON or CSV. | Owner exports page by record ID. Observers with the history permission can download the selected period’s latest 300 shared telemetry rows as CSV or JSON. Both formats include server and record IDs, capture time and measurement units. The database rechecks membership and scope on every download. Large owner exports use multiple downloads. |
| FR14 | Propose, approve, reject or pause. Review a separate restoration. | SQL checks override cancellation before dispatch. An already sent request can finish. |
| FR15 | Pair using a short-lived host code, then use a revocable per-world credential. | Integrated world test covers automatic configuration and checks the paired host’s coordinates and terrain. The host can request a fresh code with `/igso code` once per minute. A paired world keeps sending samples while it waits for a new pairing. |
| FR16 | Bound retries and queue size, count sampling gaps, suppress stale scores and block stale decisions. | Delivery and SQLite outage tests. Agent queue holds 120 samples in memory. The SQLite collector offers durable storage but does not relay controls. |
| FR17 | Reduce distance by one chunk and restore its recorded value on the same launch. | Forge 1.20.1 dedicated only. SQL tests cover authorization and dispatch. The packaged Forge test checks expiry, one-chunk reduction, cooldown and restoration through the connector’s HTTP transport on a disposable dedicated world. Its local receiver supplies the permits. A hosted owner-to-agent demonstration remains open. |
| FR18 | Provide a clearly labeled, isolated simulation. | demo.html has no account client. Browser policy blocks network connections. Example values and decisions remain local. |

## Read an alert

Each forecast uses a continuous five-minute history. A slowdown begins when the trailing 30-second mean is below 18 TPS or above 50 ms per tick for at least 30 continuous seconds. Training assigns onset to the first observed crossing in the sustained period. The live panel distinguishes a crossing under observation from a confirmed slowdown. The forecast applies to future onsets while current conditions are within the limits.

The trend baseline projects the change between the first and latest 30-second averages forward by five minutes. It scores the more concerning projection. A projected boundary yields 0.80. Scaling constants of 0.5 TPS and 5 ms are design choices. The learned alternative uses the current TPS deficit and mean tick time plus their projected changes. Neither score establishes causation. The [crash model](../ml/README.md) uses different labels and inputs.

## Model development and validation

1. Use connector 2.4 and export training data regularly under Predictions. Collect at least three nonoverlapping world launches from one server. Each split needs eligible healthy windows and future events. Export before retention expires. Files contain up to 10,000 samples each.
2. From the repository root, run `node "ml/BD slowdown.mjs" launch1.json launch2.json launch3.json > candidate.json` with Node 22. All files contribute to the dataset hash. Repeated sample IDs are deduplicated. Old samples lacking launch IDs are skipped. A gap ends a continuous segment.
3. The newest fifth of launches is the test split and the preceding fifth is validation, with at least one launch in each. The trainer fits scaling and logistic weights on the remaining launches. It excludes windows lacking sufficient follow-up to confirm an onset. Overlapping windows remain in the same launch.
4. At the fixed 0.80 threshold, compare the learned model, trend baseline and current-condition baseline on identical eligible timestamps. Each report gives event precision, recall, F1, false alerts per eligible normal server-hour, window class balance and the 10th, 50th and 90th percentiles of lead time. Healthy observations inside the warning horizon count toward the measured exposure. A threshold alarm first raised at onset earns no early-warning credit. With two or more launches, the report estimates 95% intervals by resampling whole launches 1,000 times. A single held-out launch cannot measure variation between launches. Preserve the original report and exports privately. Keep test launches untouched during tuning.
5. Under Remediation, stage the JSON. Validation and test each need event precision and recall of at least 80%. The service checks the supplied report, separate launch identifiers and the server ID. It cannot establish provenance from JSON alone. Verify the dataset and reproduce the report before selecting Promote. Selecting Restore trend baseline also disables automatic actions.

## Try a reversible change

On a test Forge 1.20.1 dedicated server, pair the host, keep the world ticking and open Remediation. The measured distance must fit within the chosen range of 4–10 chunks. Enable controls for this launch. Start in manual mode. Reduce by one chunk, review the proposed values and approve. Proposals last two minutes. Approval permits dispatch for ten seconds on a fresh sample. The server thread checks the launch, request sequence, deadline, freshness, prior value, bounds and cooldown. Receipts report the observed value. A missing receipt leaves the outcome unknown. Further changes stay blocked pending a receipt or a restart.

After the cooldown, propose and approve restoration. The default wait is 300 seconds, configurable from 30 to 3,600. Automation additionally requires a successful manual change and restoration on the current launch, a promoted candidate and an 80% threshold. An eligible new elevated episode can request one reduction. Restoration is always reviewed. Override cancels pending decisions through the dispatch boundary. Restarting reloads server.properties and disarms the policy. Keep the server clock synchronized.

## Acceptance record

Check [GitHub Actions](https://github.com/Aboodivplay/Intelligent-Game-Server-Optimization/actions) for the exact revision. Run the tests in tests/control-cycle.sql and tests/automatic-policy.sql in a disposable database with the migrations installed. Their fixtures roll back. The Java test uses the game test server’s player list. The browser tests use simulated service responses. The hosted retention job is igso-record-retention. Review its last execution in cron.job_run_details.

Field acceptance still requires a recorded owner and observer session, a dedicated Forge action receipt followed by restoration, measured CPU overhead within five percentage points, 95% of eligible updates available within two seconds, and an eight-hour run including a 60-second outage with recovery within 30 seconds. Evaluate five-minute event precision and recall on independent real sessions. The target for each is 80%. Document warning lead time and false alerts. A successful build supplies no field accuracy estimate.

## Checkpoint results · 15 December 2026

| Check | What happened | What remains |
| --- | --- | --- |
| FR02 and FR11 | The offline [threshold review](../ml/README.md#slowdown-model-evaluation) compared 50 settings on generated data. A quiet run returned no recommendation. | Collect separate launches and measure precision, recall, false alarms and lead time. Confirm notifications with an opted-in owner. |
| FR14 and FR17 | The database accepted an owner decision, cancelled a pending change on override and processed simulated receipts for 8 → 7 → 8 chunks. The dashboard now distinguishes a sent request from a confirmed change. | Record the same sequence on a paired dedicated Forge 1.20.1 server through the hosted API. |
| FR16 | Scores expire after three sample intervals. A failed control refresh removes the old action buttons. A read-only retry retrieves the latest decision. | Observe a long-running live connection, including a restart and an outage. |

### Non-functional checks

| Target | Evidence | Field status |
| --- | --- | --- |
| Recover within 30 seconds after a 60-second outage | A local HTTP and SQLite run restarted the worker after 30 seconds. The queue peaked at 30 of 40. All 30 readings arrived in order within 1.11 seconds of recovery. | Local pass. Repeat with the hosted service. |
| Eight hours of operation | An accelerated replay covered 14,400 generated readings at two-second intervals with no missing or duplicate IDs. | Eight hours of elapsed live operation still needed. |
| 95% of eligible readings available within two seconds | No matched capture and display timestamps were available. | Synchronize clocks, match sample IDs and count missing eligible updates as late. Divide on-time updates by all eligible updates. |
| At most five percentage points of CPU overhead | A server CPU reading alone cannot measure connector overhead. | Compare mean process CPU with and without the connector on the same world, hardware and workload after warm-up. |
| Access and privacy | Database checks denied unauthorized control access and refused the wrong model version. Fixtures were rolled back. | Review the same world as owner and as an invited reader. Verify coordinates and map data are absent from the reader response. |
| Compatibility | Archive checks matched all 44 compiled connectors to the corresponding ZIP downloads. | Verify gameplay on the selected executable and loader. An archive check does not launch a game. |
