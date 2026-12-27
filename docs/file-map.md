# IGSO project file guide

Intelligent Game Server Optimization (IGSO) connects a Minecraft server to a web dashboard. The Java connector collects performance readings, the Supabase backend stores and analyzes them, and the browser displays the results to authorized users.

## How the components connect

[![IGSO file flow from Minecraft to the dashboard and from an owner decision to a verified server action](igso-file-flow.svg)](igso-file-flow.svg)

[Open the full-size diagram](igso-file-flow.svg)

The left column follows a performance reading from the game to the browser. The right column follows an approved simulation-distance change on Forge 1.20.1. The connector receives the permit in a telemetry response and reports the outcome in a later sample.

## Implementation references

| Stage | Data flow |
| --- | --- |
| Collection | [ForgeMonitor.java](../mod-agent/forge-1.20.1/ForgeMonitor.java#L14) passes server events to [WorldLink.java](../mod-agent/common/WorldLink.java#L204), which records metrics such as tick rate, memory use and player count. |
| Delivery and storage | [TelemetrySender.java](../mod-agent/common/TelemetrySender.java#L104) sends each reading to [BD index.ts](../supabase/functions/igso-api/BD%20index.ts#L243). The API validates the sample before storing it in PostgreSQL. |
| Prediction | [BD monitoring.ts](../supabase/functions/igso-api/BD%20monitoring.ts#L116) uses separate models for slowdown and crash risk. It saves the results with the reading. |
| Dashboard | [FD app.js](../FD%20app.js#L85) requests the selected server’s data through [FD api.js](../FD%20api.js#L11). The [dashboard endpoint](../supabase/functions/igso-api/BD%20index.ts#L559) checks ownership, then [FD dashboard.js](../FD%20dashboard.js#L111) displays the returned readings. |
| Server control | [FD controls.js](../FD%20controls.js#L176) submits the owner’s decision. On a supported server, [DistanceControl.java](../mod-agent/common/DistanceControl.java#L26) checks the permit and reports the observed result. |

## Function notation

| Comment | Execution |
| --- | --- |
| `[Sync]` | The function runs on the calling thread. It may register a callback or schedule work for later. |
| `[Async]` or `[Async callback]` | The JavaScript or TypeScript function returns a promise. An `await` pauses that function while other work can continue. |
| `[Returns a Promise]` | The function passes a promise back to its caller without using the `async` keyword. |
| `[Sync on worker]` or `[Sync on background thread]` | The Java method runs on a separate thread. A blocking operation there can take time while the Minecraft tick thread continues. |

## File directory

`FD` identifies frontend modules that run in the browser. `BD` identifies backend and model modules. The browser also imports shared BD helpers for timing and version checks. The [Supabase entry point](../supabase/functions/igso-api/index.ts) loads [BD index.ts](../supabase/functions/igso-api/BD%20index.ts). Public HTML addresses remain unchanged.

**★ Core component** · **◆ Feature module** · **○ Supporting file**

### Frontend and dashboard

| Role | File | Responsibility |
| --- | --- | --- |
| ★ | [index.html](../index.html) | Loads the stylesheets and FD app.js and provides containers for the application, notifications and dialogs. |
| ★ | [FD app.js](../FD%20app.js) | Selects the active screen, loads data through FD api.js and connects user actions to the rendered page. |
| ★ | [FD dashboard.js](../FD%20dashboard.js) | Renders the selected server’s metrics, charts, forecast panels and settings using data supplied by FD app.js. |
| ★ | [FD api.js](../FD%20api.js) | Adds session credentials to dashboard requests and reports API errors to the interface. |
| ◆ | [FD config.js](../FD%20config.js) | Provides the browser with public connection settings for the API and authentication service. |
| ◆ | [FD pages.js](../FD%20pages.js) | Renders the public navigation, landing page and sign-in forms. |
| ◆ | [FD session.js](../FD%20session.js) | Manages sign-in, saved sessions, token renewal and account recovery. |
| ◆ | [FD account-security.js](../FD%20account-security.js) | Connects the account security dialog to authenticator enrollment and verification. |
| ◆ | [FD pairing.js](../FD%20pairing.js) | Submits a world’s pairing code to the backend and refreshes the dashboard after linking. |
| ◆ | [FD monitoring.js](../FD%20monitoring.js) | Displays loader choices, installation steps and connector settings. |
| ◆ | [FD sharing.js](../FD%20sharing.js) | Manages invitations and displays the sections assigned to each observer. |
| ◆ | [FD controls.js](../FD%20controls.js) | Displays proposed actions and submits the owner’s decisions to the backend. |
| ◆ | [FD live-checks.js](../FD%20live-checks.js) | Checks forecast freshness and translates execution receipts into status messages. |
| ◆ | [FD live-monitor.js](../FD%20live-monitor.js) | Draws private player maps and displays waypoint and crash information. |
| ○ | [FD record-export.js](../FD%20record-export.js) | Converts selected records to CSV and escapes special characters. |
| ○ | [FD styles.css](../FD%20styles.css) | Defines shared typography, layout, form styling and responsive behavior. |
| ○ | [FD minecraft.css](../FD%20minecraft.css) | Defines the workspace colors, typography and panel layout. |

### Minecraft connector

| Role | File | Responsibility |
| --- | --- | --- |
| ★ | [mod-agent/forge-1.20.1/ForgeMonitor.java](../mod-agent/forge-1.20.1/ForgeMonitor.java) | Registers Forge 1.20.1 callbacks and passes end-of-tick events to WorldLink. |
| ★ | [mod-agent/common/WorldLink.java](../mod-agent/common/WorldLink.java) | Collects measurements during server ticks and passes each sample to TelemetrySender. |
| ★ | [mod-agent/common/TelemetrySender.java](../mod-agent/common/TelemetrySender.java) | Sends queued samples on a background thread. Retries retain the original sample ID to prevent duplicate records. |
| ◆ | [mod-agent/game-1.20.1/WorldMetrics.java](../mod-agent/game-1.20.1/WorldMetrics.java) | Reads tick duration and entity counts using the Minecraft 1.20.1 API. |
| ◆ | [mod-agent/common/PairingCommand.java](../mod-agent/common/PairingCommand.java) | Registers the operator pairing command and identifies the player requesting a code. |
| ◆ | [mod-agent/common/WorldPairing.java](../mod-agent/common/WorldPairing.java) | Manages one-time pairing codes, cooldowns and the credentials for a linked world. |
| ◆ | [mod-agent/common/LinkSettings.java](../mod-agent/common/LinkSettings.java) | Reads and stores the connector settings that WorldLink uses. |
| ★ | [mod-agent/common/DistanceControl.java](../mod-agent/common/DistanceControl.java) | Checks an action permit, applies an authorized simulation-distance change and reads back the result. |
| ◆ | [mod-agent/forge-1.20.1/ServerDistance.java](../mod-agent/forge-1.20.1/ServerDistance.java) | Reads and applies simulation distance through the Forge 1.20.1 server interface. |
| ◆ | [mod-agent/common/ServerDistance.java](../mod-agent/common/ServerDistance.java) | Keeps unsupported builds in monitoring mode by disabling simulation-distance changes. |
| ◆ | [mod-agent/common/PlayerMap.java](../mod-agent/common/PlayerMap.java) | Collects permitted player positions and nearby terrain for the owner’s map. |
| ◆ | [mod-agent/common/XaeroRegion.java](../mod-agent/common/XaeroRegion.java) | Reads cached region data for XaeroTerrain. |
| ◆ | [mod-agent/common/XaeroTerrain.java](../mod-agent/common/XaeroTerrain.java) | Builds terrain images from available Xaero region data. |
| ◆ | [mod-agent/common/CrashReports.java](../mod-agent/common/CrashReports.java) | Extracts a limited section of a crash report for the server owner. |
| ○ | [mod-agent/fabric/FabricMonitor.java](../mod-agent/fabric/FabricMonitor.java) | Connects Fabric server events to WorldLink. |
| ○ | [mod-agent/forge-26.3/ForgeMonitor.java](../mod-agent/forge-26.3/ForgeMonitor.java) | Connects newer Forge server events to WorldLink. |
| ○ | [mod-agent/game-26.3/WorldMetrics.java](../mod-agent/game-26.3/WorldMetrics.java) | Provides measurements for newer Minecraft builds. |

### Backend and live predictions

| Role | File | Responsibility |
| --- | --- | --- |
| ★ | [BD index.ts](../supabase/functions/igso-api/BD%20index.ts) | Authenticates requests, validates incoming readings and handles dashboard and observer requests. |
| ★ | [BD monitoring.ts](../supabase/functions/igso-api/BD%20monitoring.ts) | Computes and saves forecasts when readings arrive. It checks ownership before returning private map data. |
| ★ | [BD slowdown.js](../supabase/functions/igso-api/BD%20slowdown.js) | Checks sample continuity, calculates four performance features and estimates slowdown risk for the next five minutes. |
| ◆ | [BD prediction.js](../supabase/functions/igso-api/BD%20prediction.js) | Runs the crash prediction model and estimates how sensitive its score is to each input. |
| ◆ | [BD heartbeat.js](../supabase/functions/igso-api/BD%20heartbeat.js) | Checks the age of the last server reading and whether a private map is still current. |
| ◆ | [BD world-pairing.ts](../supabase/functions/igso-api/BD%20world-pairing.ts) | Handles registration, claiming and status checks for one-time world pairing. |
| ◆ | [BD shared-history.js](../supabase/functions/igso-api/BD%20shared-history.js) | Restricts history exports to the records and fields an invited reader may access. |
| ○ | [BD minecraft-versions.js](../supabase/functions/igso-api/BD%20minecraft-versions.js) | Lists the supported loader and Minecraft version combinations. |

### Offline model training and evaluation

| Role | File | Responsibility |
| --- | --- | --- |
| ★ | [ml/BD slowdown.mjs](../ml/BD%20slowdown.mjs) | Trains a slowdown model from exported readings. Entire world launches are kept together when splitting training, validation and test data. |
| ◆ | [ml/BD evaluate-slowdown.mjs](../ml/BD%20evaluate-slowdown.mjs) | Compares alerts with observed slowdowns and reports precision, recall and warning lead time. |
| ◆ | [ml/BD verify-candidate.mjs](../ml/BD%20verify-candidate.mjs) | Recreates a candidate model from the original exports and compares it with the submitted result. |

### Simulation and downloads

| Role | File | Responsibility |
| --- | --- | --- |
| ○ | [demo.html](../demo.html) | Defines the standalone simulation page. |
| ○ | [FD demo.js](../FD%20demo.js) | Updates simulated readings and actions independently of live servers. |
| ○ | [downloads.html](../downloads.html) | Defines the connector download page and version selectors. |
| ○ | [FD downloads.js](../FD%20downloads.js) | Matches the selected loader and Minecraft version to a connector download. |

### Database, build and supporting resources

| Role | Location | Responsibility |
| --- | --- | --- |
| ★ | [Database migrations](../supabase/migrations/) | Define the database structure and rules for [sample ingestion](../supabase/migrations/20261124133525_observer_invitations_and_mod_samples.sql), [action approvals and retention](../supabase/migrations/20261206182530_owner_controls_and_retention.sql). |
| ◆ | [Build script](../mod-agent/build.py) and [targets](../mod-agent/targets.json) | Select version-specific components and package the Minecraft connectors. |
| ◆ | [Model evaluation](../ml/README.md#slowdown-model-evaluation) | Documents how candidate models are evaluated on separate launches. |
| ◆ | [Tests](../tests/) | Cover dashboard behavior, permissions, telemetry delivery and forecasting. |
| ○ | [Optional collector](../collector/) | Queues readings in SQLite for installations that use a relay. |
| ○ | [Baseline](../ml/baseline/) and [adaptation](../ml/adapt_model.py) | Train and adapt the crash prediction model. |
| ○ | [Assets](../assets/) and [downloads](../mods/) | Contain interface graphics and packaged connector releases. |
