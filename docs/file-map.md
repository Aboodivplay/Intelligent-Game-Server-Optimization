# IGSO file map

Use ★ to explain the main data flow, ◆ to follow a specific feature and ○ for supporting material. These marks indicate reading order, not permission to delete files. The same short notes appear at the end of the source files so existing line references stay valid. Configuration is indexed here separately.

## Follow one reading

1. **Collect.** [ForgeMonitor](../mod-agent/forge-1.20.1/ForgeMonitor.java#L12) calls [WorldLink](../mod-agent/common/WorldLink.java#L162). Line 196 adds the player count. Line 203 queues the sample.
2. **Deliver.** [TelemetrySender](../mod-agent/common/TelemetrySender.java#L84) retries the same sample ID. [The API](../supabase/functions/igso-api/index.ts#L188) validates each reading before storage.
3. **Score.** [Monitoring](../supabase/functions/igso-api/monitoring.ts#L80) stores the result. The slowdown and crash models use separate logic.
4. **Display.** [GET /dashboard](../supabase/functions/igso-api/index.ts#L419) checks ownership. [app.js](../app.js#L64) loads the response and [dashboard.js](../dashboard.js#L72) shows the latest sample.
5. **Act.** [Owner controls](../controls.js#L111) submit a decision. [DistanceControl](../mod-agent/common/DistanceControl.java#L21) checks the permit and verifies the actual game setting.

## Find an edit

| Task | Start here | Check next |
| --- | --- | --- |
| Add a Predictions shortcut | [Overview](../dashboard.js#L90) · add a button with `data-tab="Predictions"` | [Tab handler](../app.js#L505) · use the exact tab name |
| Add a new click action | [Overview markup](../dashboard.js#L90) | [bindControls](../app.js#L456) · bind again after redraw |
| Change notification duration | [toast](../app.js#L34) · 4000 ms means four seconds | Keep the previous timer cancellation |
| Change a chart | [telemetryChart](../dashboard.js#L93) | Update both metric key and title |
| Change threshold validation | [Settings form](../dashboard.js#L180) → [PATCH](../app.js#L571) | [API validation](../supabase/functions/igso-api/index.ts#L400) |
| Investigate missing maps | [PlayerMap](../mod-agent/common/PlayerMap.java) → [owner check](../supabase/functions/igso-api/monitoring.ts#L105) | [Canvas drawing](../live-monitor.js#L58) |

## ★ Core

| File | Responsibility |
| --- | --- |
| [api.js](../api.js) | Attach session credentials to browser requests and turn API failures into errors for the interface. |
| [app.js](../app.js) | Route screens, load dashboard data and bind clicks after each render. |
| [dashboard.js](../dashboard.js) | Build tabs, cards and charts. Add a button here and bind its action in app.js. |
| [index.html](../index.html) | Load styles and app.js and provide the app, toast and dialog containers. |
| [ml/slowdown.mjs](../ml/slowdown.mjs) | Train the slowdown model from exported launches. Keep validation and test launches separate. |
| [mod/common/DistanceControl.java](../mod-agent/common/DistanceControl.java) | Check the action permit, change simulation distance and read it back before confirming success. |
| [mod/common/TelemetrySender.java](../mod-agent/common/TelemetrySender.java) | Queue readings off the tick thread and retry delivery with the same sample ID. |
| [mod/common/WorldLink.java](../mod-agent/common/WorldLink.java) | Measure performance on server ticks, build each sample and pass it to TelemetrySender. |
| [mod/forge-1.20.1/ForgeMonitor.java](../mod-agent/forge-1.20.1/ForgeMonitor.java) | Register Forge 1.20.1 callbacks and pass end-of-tick events to WorldLink. |
| [API/index.ts](../supabase/functions/igso-api/index.ts) | Authenticate requests, validate readings and serve owner and observer routes. |
| [API/monitoring.ts](../supabase/functions/igso-api/monitoring.ts) | Prepare and save forecasts on ingestion and check ownership before returning private map data. |
| [API/slowdown.js](../supabase/functions/igso-api/slowdown.js) | Check continuous samples, derive four features and score five-minute slowdown risk. |

## ◆ Feature

| File | Responsibility |
| --- | --- |
| [account-security.js](../account-security.js) | Connect the account security dialog to authenticator enrollment and verification. |
| [config.js](../config.js) | Supply public connection settings to the browser. |
| [controls.js](../controls.js) | Render the remediation panel and submit owner decisions for review or execution. |
| [live-checks.js](../live-checks.js) | Hide stale scores and translate action receipts into readable outcomes. |
| [live-monitor.js](../live-monitor.js) | Render private player maps, waypoints and crash details from the monitor response. |
| [ml/evaluate-slowdown.mjs](../ml/evaluate-slowdown.mjs) | Compare alerts against real slowdown onsets and report precision, recall and lead time. |
| [ml/verify-candidate.mjs](../ml/verify-candidate.mjs) | Reproduce a candidate from the original exports before promoting it. |
| [mod/common/CrashReports.java](../mod-agent/common/CrashReports.java) | Find crash reports and prepare a limited excerpt for the owner. |
| [mod/common/LinkSettings.java](../mod-agent/common/LinkSettings.java) | Read and store the connector settings used by WorldLink. |
| [mod/common/PairingCommand.java](../mod-agent/common/PairingCommand.java) | Register the operator pairing command and pass the requester to WorldLink. |
| [mod/common/PlayerMap.java](../mod-agent/common/PlayerMap.java) | Collect the permitted player positions and nearby terrain for the private map. |
| [mod/common/ServerDistance.java](../mod-agent/common/ServerDistance.java) | Provide the default distance adapter for builds without the Forge 1.20.1 implementation. |
| [mod/common/WorldPairing.java](../mod-agent/common/WorldPairing.java) | Manage private pairing codes, cooldowns and the credentials for a linked world. |
| [mod/common/XaeroRegion.java](../mod-agent/common/XaeroRegion.java) | Read cached region data used by XaeroTerrain. |
| [mod/common/XaeroTerrain.java](../mod-agent/common/XaeroTerrain.java) | Build the terrain image from available Xaero cache data. |
| [mod/forge-1.20.1/ServerDistance.java](../mod-agent/forge-1.20.1/ServerDistance.java) | Read and apply simulation distance on the supported Forge server. |
| [mod/game-1.20.1/WorldMetrics.java](../mod-agent/game-1.20.1/WorldMetrics.java) | Read tick duration and entity counts through the Minecraft 1.20.1 API. |
| [monitoring.js](../monitoring.js) | Build loader choices, installation steps and connector configuration instructions. |
| [pages.js](../pages.js) | Render public screens including navigation and sign-in forms. |
| [pairing.js](../pairing.js) | Submit the pairing code from the dashboard and refresh the linked world. |
| [session.js](../session.js) | Manage sign-in, saved sessions, token renewal and account recovery. |
| [sharing.js](../sharing.js) | Manage invitations and render only the sections available to a shared reader. |
| [API/heartbeat.js](../supabase/functions/igso-api/heartbeat.js) | Check connection age and map expiry. Forecast freshness has its own shorter deadline. |
| [API/prediction.js](../supabase/functions/igso-api/prediction.js) | Run the crash LSTM and measure how each input changes the score. |
| [API/shared-history.js](../supabase/functions/igso-api/shared-history.js) | Limit history exports to the invited reader’s permitted data. |
| [API/world-pairing.ts](../supabase/functions/igso-api/world-pairing.ts) | Handle the service side of one-time world registration, claiming and polling. |

## ○ Supporting

| File | Responsibility |
| --- | --- |
| [demo.html](../demo.html) | Provide the standalone simulation screen for demo.js. |
| [demo.js](../demo.js) | Change simulated values locally for the standalone demonstration. |
| [downloads.html](../downloads.html) | Provide the connector download page and its version controls. |
| [downloads.js](../downloads.js) | Match the selected game and loader to a connector download. |
| [minecraft.css](../minecraft.css) | Style the Minecraft workspace, including its colors, type and panels. |
| [mod/fabric/FabricMonitor.java](../mod-agent/fabric/FabricMonitor.java) | Connect Fabric lifecycle events to the shared WorldLink logic. |
| [mod/forge-26.3/ForgeMonitor.java](../mod-agent/forge-26.3/ForgeMonitor.java) | Connect the newer Forge event API to WorldLink. |
| [mod/game-26.3/WorldMetrics.java](../mod-agent/game-26.3/WorldMetrics.java) | Provide the version-specific measurements for newer Minecraft builds. |
| [record-export.js](../record-export.js) | Convert records to CSV and escape special characters in cells. |
| [styles.css](../styles.css) | Define common typography, layout, form controls and responsive rules. |
| [API/minecraft-versions.js](../supabase/functions/igso-api/minecraft-versions.js) | List permitted loader and version choices for server configuration. |

## Other project folders

| Priority | Location | Responsibility |
| --- | --- | --- |
| ★ | [Database migrations](../supabase/migrations/) | Read [ingestion](../supabase/migrations/20261124133525_observer_invitations_and_mod_samples.sql) and [action policy and retention](../supabase/migrations/20261206182530_owner_controls_and_retention.sql). Add a new migration for a schema change. |
| ◆ | [Build script](../mod-agent/build.py) and [targets](../mod-agent/targets.json) | Choose the game adapters and build the connector releases. |
| ◆ | [Model evaluation](../ml/REVIEW.md) | Review a candidate against held-out launches. |
| ◆ | [Tests](../tests/) | Check behavior before publishing a change. |
| ○ | [Optional collector](../collector/) | Queue readings in SQLite when using the relay. |
| ○ | [Baseline](../ml/baseline/) and [adaptation](../ml/adapt_model.py) | Train and adapt the separate crash model. |
| ○ | [Assets](../assets/) and [downloads](../mods/) | Graphics and packaged releases. Edit sources before rebuilding downloads. |

[Return to the overview](../README.md) · [Detailed code guide](code-guide.md) · [GP2 requirements](gp2-alignment.md)
