# Intelligent Game Server Optimization

IGSO helps Minecraft Java server owners track performance, investigate slowdowns and review crash forecasts. Developed at the University of Petra.

[Open dashboard](https://aboodivplay.github.io/Intelligent-Game-Server-Optimization/) · [Download connector](https://aboodivplay.github.io/Intelligent-Game-Server-Optimization/downloads.html) · [Technical checkpoint](https://github.com/Aboodivplay/Intelligent-Game-Server-Optimization/tree/gp2-controls)

![Forest panorama from the IGSO dashboard](assets/minecraft/panorama-26-3.webp)

**Technical checkpoint** · Try the [isolated simulation](https://aboodivplay.github.io/Intelligent-Game-Server-Optimization/demo.html) before connecting a live world. See the [18 requirements](docs/gp2-alignment.md) and [model replay procedure](ml/REVIEW.md).

## Where to start

[Browse the file map](docs/file-map.md) · [Follow a request](docs/code-guide.md) · [Check the requirements](docs/gp2-alignment.md)

| Mark | Reading order | Start here |
| --- | --- | --- |
| ★ | Core flow | [Game readings](mod-agent/common/WorldLink.java) → [Sender](mod-agent/common/TelemetrySender.java) → [API](supabase/functions/igso-api/index.ts) → [Scoring](supabase/functions/igso-api/monitoring.ts) |
| ◆ | Feature details | [Sign-in](session.js) · [Sharing](sharing.js) · [Maps](live-monitor.js) · [Controls](controls.js) |
| ○ | Supporting material | [Demo](demo.html) · [Downloads](downloads.html) · [Styles](styles.css) |

For a dashboard edit, start with [dashboard.js](dashboard.js) for markup, [app.js](app.js) for clicks and [api.js](api.js) for requests. The symbols describe study priority. Supporting files can still be required at runtime.

## How the system works

```mermaid
flowchart TD
    M[Forge or Fabric connector] -->|Direct samples| A[Supabase Edge API]
    M -->|Optional relay| C[Python and SQLite]
    C -->|Queued samples| A
    A <-->|Store and retrieve records| D[(PostgreSQL)]
    A <-->|Measurements and scores| F[Forecast models]
    B[Browser dashboard] <-->|Authenticated requests| A
```

| Area | Start here |
| --- | --- |
| Dashboard | [Entry page](index.html) · [Navigation](app.js) · [Panels](dashboard.js) |
| Minecraft | [Connector setup](mod-agent/README.md) · [Local collector](collector/README.md) |
| Backend | [Request handler](supabase/functions/igso-api/index.ts) · [Migrations](supabase/migrations/) |
| Evaluation | [Model notes](ml/README.md) · [Tests](tests/) |

## Connect a world

1. Install the matching Forge or Fabric JAR on the host. To upgrade, replace the old JAR, restart Minecraft and reopen the same world. The connector keeps its pairing.
2. Run `/igso code` as an operator. Only the caller receives the reply. The dedicated console can request a code in its private configuration file. Codes last up to ten minutes. Wait 60 seconds between requests.
3. Select **Connect server → Pair with code**. For an existing connection, choose **Settings → Pair this world**. An OP renewing a link keeps the existing dashboard owner.

A guest operator’s first link carries metrics only. The LAN host or dedicated console can establish the private owner map.

On a LAN world, enable Xaero’s World Map in the host profile and explore the surface. The owner’s Live players view reads that world’s saved terrain and shows current player positions. Uncharted areas stay transparent. Dedicated servers can report coordinates without a client terrain cache.

## Choose a Minecraft version

A server owner can choose any of the 23 stable Minecraft Java releases from **1.20.1** through **26.3** for a Forge or Fabric connection. Set the version during registration or change it later in **Minecraft → Settings**. Each server saves its own choice. Download the matching JAR or ZIP from Agent setup or the [public mod downloads page](https://aboodivplay.github.io/Intelligent-Game-Server-Optimization/downloads.html). Fabric covers all 23 releases. Forge covers the 21 releases for which it published a loader. Overview compares the configured version with the version the running agent reports.

In **Minecraft → Settings → Manage player access**, the server owner can create a 24-hour, one-use code for a verified email. The player signs in, opens **Shared servers**, and redeems the code to see the sections the owner selected. The owner can edit or revoke access. This grants read-only dashboard access. Minecraft game admission is controlled by the server’s own allowlist.

The [Forge and Fabric setup](mod-agent/README.md) covers dependency and installation details. Use the [Python/SQLite collector](collector/README.md) for durable local storage and optional forwarding to the hosted dashboard.

## Slowdown alerts and distance changes

Overview and Predictions show a separate five-minute slowdown score from a continuous five-minute window. Remediation lists the alerts, model review, server record downloads and owner decisions. Open the [simulation](demo.html) to practice without connecting a server. Read the [requirements and operator guide](docs/gp2-alignment.md) before enabling changes on Forge 1.20.1.

## Crash predictions

Open **Minecraft → Predictions** after an agent has reported about five uninterrupted minutes of readings. The hosted API scores the next five minutes with a six-input adaptation of the supplied LSTM. The connector defaults to one-second readings. Completed forecasts are saved alongside each sample and the Predictions tab refreshes every second. Add the Resend secrets `RESEND_API_KEY` and `IGSO_ALERT_FROM` in Supabase to enable warnings to the verified owner. Crash reports contain exception types and stack locations. The private player map uses the host’s loaded chunks and installed map versions and shows operators only to the paired dashboard owner. The paired owner can view their own LAN host position. Invited accounts cannot read the private map. The [model notes and evaluation](ml/README.md) document the live inputs, training procedure and synthetic test results.

## Accounts

Use an email address and a unique password to create an account. A display name is optional. Open the confirmation email in the same browser that requested it. Password recovery uses the same browser check. The browser remembers the account session on this device until sign-out or revocation.

To enable two-step login, sign in, open **Account security** on the game selection page and add an authenticator. Scan the QR code or enter its setup key, then confirm a code from the app. Add a backup authenticator before replacing your phone. The setup key belongs in your authenticator and should stay private.

Open **Minecraft → Remediation → Account audit log** to review activity. **Clear history** hides the actions you have seen. **Show cleared entries** displays retained records again. New events appear in the default view.

See the [GP2 design comparison](docs/gp2-alignment.md) for the implemented features and outstanding evaluation targets. The [Minecraft artwork credits](assets/minecraft/CREDITS.md) identify the game versions, artwork and font.

## Code guide

Start with the [code walkthrough](docs/code-guide.md) for the path from a game tick to a forecast and the access checks for operator locations.

- `session.js` sends requests to Supabase Auth, handles email confirmation and restores and refreshes the saved account session.
- `account-security.js` handles adding and removing authenticators. `pages.js` contains the forms, and `app.js` selects the next page after each sign-in step.
- `supabase/functions/igso-api/index.ts` verifies the account before serving dashboard requests. Minecraft agents authenticate separately with their server key.
- `supabase/migrations/` contains incremental changes for the existing IGSO database. The database checks current session and verification status alongside its original server ownership policies.
- Run `node --experimental-strip-types --test tests/*.test.mjs` with Node.js 22.6 or later for the account, audit, prediction and monitoring checks.

## Deployment notes

The website URL, public project URL and publishable key are in `config.js`. Use only the public key in the frontend. Set **Authentication → URL Configuration → Site URL** to `https://aboodivplay.github.io/Intelligent-Game-Server-Optimization/` and add the same address under **Redirect URLs**. Confirmation and recovery share this callback. Supabase Auth stores salted bcrypt password hashes. Server configuration downloads contain a separate private telemetry key.

The project uses the Free plan. If the site loads but the account service is unreachable, check the project status in Supabase. A paused project can be restored from the project dashboard. Public signup and password recovery also need a mail sender that can deliver to the intended users. Supabase's default sender is limited to project team addresses.
