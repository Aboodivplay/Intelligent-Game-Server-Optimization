# Intelligent Game Server Optimization

Run `/igso code` as a Minecraft operator. Only the player who runs the command receives the clickable code. The server console can also request a code in its private configuration file. Codes last up to ten minutes, with a 60-second cooldown per world. An OP renewing a paired world uses the existing owner’s dashboard connection. A first link created by a guest OP carries metrics only. The LAN host or dedicated console can establish the private owner map.

Install the matching Forge or Fabric JAR in the launcher profile or dedicated server that hosts the world. For an existing connection, replace the older IGSO JAR, restart Minecraft and reopen the same world. The connector keeps its saved pairing. For a new connection, run `/igso code` as an operator, then enter the private reply in **Connect server → Pair with code**. To renew an existing connection, use **Settings → Pair this world**. The website runs on GitHub Pages. Supabase handles accounts, telemetry storage and the workspace API.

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
