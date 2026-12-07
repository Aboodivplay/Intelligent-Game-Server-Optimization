# How IGSO works

Use /igso code in the LAN host’s Minecraft chat to generate a fresh pairing code. On a dedicated server, run igso code at the local console and read pairing-code from the private file it names. Wait 60 seconds between requests. Use the latest code within its ten-minute window. An existing connection keeps sending readings while you pair.

## 1. Start with one world

A Minecraft world runs on the host computer. Its Forge or Fabric connector reads measurements after the server ticks. A background sender delivers those measurements to the hosted API. The API authenticates the world, stores the reading, calculates a forecast when enough readings exist, and saves the result. A signed-in owner opens the dashboard to read it. Closing the browser leaves the connector and the scoring path running.

There are three different identities. The game knows who is playing and who has operator permissions. The connector identifies a paired world with its private key. The dashboard identifies a person through their account session. Only the account recorded as owner of that server connection can request its private map. Installing a client mod or being promoted to OP grants no dashboard privileges.

## 2. Follow a sign-in

Start at index.html. It loads app.js, which reads the address fragment and chooses a page. pages.js draws the form. session.js sends the password to the authentication service over HTTPS. The service manages the password hash. The browser keeps session tokens for later requests. On a refresh, restore and sessionToken recover a saved session and refresh an expiring access token. clearSession removes the local session on sign-out. A device with a remembered login must be treated as private.

For a confirmation or recovery email, emailProof creates a temporary verifier in the initiating browser. exchangeEmailCode uses it to complete the callback. account-security.js handles authenticator enrollment. api.js attaches the current session to workspace requests. In index.ts, several routes share the same account and verification checks. For a protected read, the backend derives the viewer ID from that verified session.

## 3. Pair a world once

WorldPairing.configFor reads the world's marker and combines it with the real save path to select a private configuration folder. This keeps two saves in one launcher profile separate. A new connection creates a random secret there. displayCode combines a minute counter with a digest derived from that secret. The code expires after ten minutes. On LAN only the local host gets the chat message. On a dedicated server the code appears as pairing-code in the private properties file. Limit file access to the host.

pairing.js submits the short code to /pairings using the signed-in account. world-pairing.ts verifies the time and records a pending claim for that owner. The connector polls /pairings/finish with its proof. The database matches the two requests. After confirmation the connector replaces the temporary pairing fields with the server ID and agent key. The database holds a key digest. Later starts read the saved properties. A pending response means the other side has yet to complete its step.

Install connector 2.4.2 in the host profile, replacing the older IGSO JAR. Restart Minecraft and open the same world. On LAN, copy the code from host chat. On a dedicated server, read pairing-code from host-upgrade.properties or igso.properties in the world’s config directory. Open Settings → Pair this world for your existing server. Keep the other configuration values private. If someone else owns the old dashboard connection, create a new connection on the host's own account. Earlier dedicated connectors could issue codes to OPs. To protect old connections, OP locations stay off until the host completes the new pairing flow. The same restriction applies to manually supplied keys. Share only the short code with your own dashboard and keep the config private.

## 4. Trace one second of gameplay

FabricMonitor and ForgeMonitor adapt their loader's tick and stop events to WorldLink. WorldLink counts completed ticks and measures actual elapsed time. At the one-second default, 18 ticks in 1.0 seconds gives 18 TPS. MSPT is the game's average time spent processing one tick. A healthy server targets 20 TPS and has about 50 ms for each tick. Heap percentage is used JVM memory divided by the maximum JVM heap. CPU describes the host. Entity and player counts describe the running game.

Each sample gets a UUID and the source timestamp. TelemetrySender queues it so a slow HTTP request can run away from the game thread. Up to 120 samples wait in memory. A full queue drops the oldest waiting sample. Retry delays rise from one to eight seconds. The same ID follows every retry. igso_deliver_sample deduplicates IDs and keeps the latest heartbeat from moving backwards. If game ticks pause, sampling pauses too.

The optional collector.py accepts local authenticated requests, saves aggregate metrics in SQLite and relays queued samples. The durable queue can survive a collector restart. A live position is kept separately in memory and attached only to its matching fresh sample. The hosted database stores its latest private snapshot separately. Neither the aggregate history nor the model needs X, Y or Z.

## 5. Explain exactly who sees an OP

PlayerMap.snapshot runs on the logical server. It checks each player’s host and operator status. A host-paired connection includes the integrated host and operators in the private owner view. A host-paired link may send an operator flag, coordinates, dimension and terrain. Each sample carries up to 32 cards. Larger rosters rotate through groups in UUID order. The LAN host has a place on every page of a paired connection. getChunkNow only reads chunks already loaded. Five chunks per side cover 80 blocks. Four color samples across a chunk give a 20 by 20 pixel image. Unloaded terrain is marked separately. The marker accounts for negative coordinates through a positive modulo.

monitoring.ts validates the map shape and accepts an operator flag only under the host-paired policy. igso_save_risk updates a single map row for the server. Both /dashboard and /servers/{id}/monitor select the signed-in owner's server. monitorView checks the viewer ID again before the privileged query. It requires a fresh heartbeat and a map timestamp matching that heartbeat. Stopping the game hides the map after three sampling intervals. The last snapshot can remain stored until replaced or the connection is deleted. Hiding it is a display rule.

An invitation follows /shared/{id} and igso_observer_view. Its players permission exposes the player count. The private snapshot stays out of the shared response, even when the invited account belongs to an in-game OP. Anonymous visitors have no workspace access. Database administrators and anyone with control of the host files or signed-in owner session are trusted. An owner can deliberately export a waypoint, and a downloaded copy remains on their device.

In live-monitor.js, playersPanel labels OP cards and drawTerrain paints their color samples. The connector reads the host's installed map add-on versions. Xaero export checks the columns from a local waypoint header before it produces an entry. The browser draws its own terrain view. For a demonstration, use a separate invited account, promote and demote a player, check the owner's badge and confirm that the invitee sees only the count. Inform players before collecting locations.

## 6. Follow a forecast through the model

ml/adapt_model.py reads the supplied Keras checkpoint and the labeled synthetic sessions. It keeps the recurrent weights for the six available inputs and fits the output for a five-minute target. It fits normalization using training sessions. crash-model.json contains the exported weights, field order, mean and scale. prediction.js uses those fixed values on the hosted API. Collecting five hours of telemetry creates records and new scores. Learning different weights requires a separate offline training and evaluation run.

saveReading calls windowFor for a fresh sample. The cache is scoped by server ID and refilled from the database on a gap or cold start. predictServerRisk checks the loader, game release, interval, timestamps and six numeric inputs. It selects 60 readings spaced about five seconds apart. The first and last points span 295 seconds. Each new one-second sample can advance this five-minute window by one second. The five-minute horizon describes the period after the last point.

scoreWindow normalizes each input by subtracting its training mean and dividing by its training scale. The LSTM gates determine what previous memory to keep and how much of the new signal to insert. The final hidden vector feeds a dense layer and a sigmoid output between zero and one. For example, a score of 0.82 crosses an 80 percent threshold. It is an experimental score. Calibration against real crashes is still needed before interpreting it as a probability. A collecting state means the window is incomplete. A version mismatch or stale sample prevents a current forecast.

The split contains 84 training sessions with 20,950 windows, 24 validation sessions with 5,775 windows, and 12 test sessions with 2,901 windows. At 0.80 the synthetic test precision is 88.2 percent and recall is 49.7 percent. Of 360 positive windows, 179 triggered and 181 were missed. There were 24 false positives. Three of six simulated crash sessions received an advance warning. Windows overlap, so event-level performance must be reported separately. See ml/README.md for the experiment and its limitations.

## 7. Reconstruct a crash and a warning

CrashReports scans eligible server reports for a recorded world run. It extracts exception identifiers, stack locations and selected structured fields. recordCrash validates the excerpt and sends it to igso_record_crash with a repeatable ID. A retry should produce a single incident. A hard stop can delay sending until restart. A process killed without a report may produce no diagnostic at all.

igso_crash_history compares the incident timestamp with saved forecasts from the previous five minutes. crashPanel distinguishes no telemetry, an incomplete window, mismatched configuration, scores below threshold and an advance warning. An exception such as a missing attribute helps explain the game failure. The history establishes whether the model warned. It cannot establish the exact internal reason for a missed warning.

For a fresh elevated reading, igso_save_risk checks the owner's preference, sender configuration and 30-minute cooldown. A short lease assigns the email job to one request. notifyOwner looks up the confirmed owner's email, submits the warning with a stable delivery ID and records successful acceptance. Provider acceptance alone cannot prove inbox delivery. A verified sender and a real delivery check are still required for a demonstration.

## 8. Trace the dashboard and its controls

app.js calls loadDashboard and draws the selected server through dashboard.js. A request counter prevents an older load from replacing a newer view. refreshMonitor polls the active predictions or players panel each second. It verifies that the same user, server and panel are still active when a response arrives. A WeakMap tracks rendered markup so unchanged panels keep their canvas or expanded reports. The browser drops expired positions. It fetches crash history every fifth prediction poll.

sharing.js manages invitations that expire after 24 hours, bind to one verified email and can be redeemed once. The owner can revoke access. A Minecraft allowlist is managed inside the game. In Remediation, clearing the audit list saves a bookmark for the account. New actions still appear and retained records can be shown again. Manual override cancels proposals and approvals that are awaiting dispatch. See the [GP2 guide](gp2-alignment.md) for the state transitions and model review.

downloads.js and monitoring.js read the catalog and offer one matching JAR or ZIP. targets.json describes 23 Fabric builds and 21 Forge builds. Forge has no entry for 1.20.5 or 1.21.2. build.py picks the compatible metrics and loader callback, adjusts version metadata and compiles the project sources. The ZIP contains the same JAR offered directly. A compile verifies compatibility with the selected dependencies. An actual multiplayer session is needed to check gameplay behavior for a particular mod pack.

## 9. Questions to rehearse

Why separate the owner session from the agent key? The owner manages the workspace. The world needs a persistent credential for sending samples without a browser. Its credential has no dashboard read permission.

Why refresh every second if the model uses a five-second grid? The grid matches training. Its ending time moves forward with each fresh sample. This lets the dashboard update regularly while preserving the temporal spacing learned by the model.

Why could the player count exceed the number of cards? The game counts all connected players. Legacy links omit the host and operators, and larger rosters rotate through groups of up to 32 cards. A missing current snapshot can also temporarily hide cards.

What should I check if nothing connects? Verify the host profile, matching loader and game version, one installed connector JAR, a ticking world, the correct pairing code and the selected dashboard server. Check the source timestamp before diagnosing the model. A fresh overview with a collecting forecast means the connection works.

How would you prove the system predicts real crashes? Freeze a model and threshold, evaluate independent labeled gameplay sessions, count advance warnings per incident, measure false alarms per hour and report lead time. Keep whole sessions separate across splits. A healthy run can establish uptime and false alarms, while recall requires confirmed crash events.
