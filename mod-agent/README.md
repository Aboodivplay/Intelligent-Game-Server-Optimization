# IGSO Minecraft Connector

Run `/igso code` as a Minecraft operator. Only the player who runs the command receives the clickable code. The server console can also request a code in its private configuration file. Codes last up to ten minutes, with a 60-second cooldown per world. An OP renewing a paired world uses the existing owner’s dashboard connection. A first link created by a guest OP carries metrics only. The LAN host or dedicated console can establish the private owner map.

Install the matching loader and Minecraft version on the computer hosting the world. For a Forge or Fabric singleplayer world, put the JAR in the launcher's profile `mods/` folder. Run `/igso code` as an operator and copy the private reply. Keep the rest of the file private. Sign in to the IGSO dashboard, choose **Connect server → Pair with code**, enter a server name and paste the code. Keep the world open until it connects. For a dedicated server use its `mods/` and `config/` folders. Players joining someone else's server need the host to install the mod there.

[Download a monitoring mod](https://aboodivplay.github.io/Intelligent-Game-Server-Optimization/downloads.html). Choose a JAR, or download the ZIP and extract the single JAR inside it. Both contain the same compiled mod.

Fabric builds cover every stable Java Edition release from 1.20.1 through 26.3. Use Fabric Loader 0.20.1 or later and Fabric API for the exact game version. Forge builds cover the same releases except 1.20.5 and 1.21.2. The [build targets](targets.json) list the Forge version used for each release. Install the indicated Forge build or a newer compatible build in its major series.

| Game release | Java for the dedicated server |
| --- | --- |
| 1.20.1 through 1.20.4 | 17 |
| 1.20.5 through 1.21.11 | 21 |
| 26.1 through 26.3 | 25 |

On first world start the connector creates `config/igso-worlds/{world}/igso.properties`. After code pairing it saves the private telemetry credentials there automatically. The first upgrade from a shared profile configuration requires one new pairing for each save. Reopening the same world reuses its credentials. For manual registration, place the downloaded file in that same location. The dashboard supplies the endpoint, server ID and private agent key when registering a connection or replacing its key. Code pairing derives the private credential after the owner approves the world. Restart to read the file. For local SQLite collection, point `endpoint` at the collector's loopback telemetry route.

```properties
endpoint=https://YOUR_PROJECT.supabase.co/functions/v1/igso-api/telemetry
server-id=YOUR_SERVER_UUID
agent-key=YOUR_64_CHARACTER_AGENT_KEY
interval-seconds=1
```

The interval accepts 1 to 5 seconds. Server tick callbacks capture observed TPS, the game's average milliseconds per tick, loaded entity and player counts, system CPU load and JVM heap usage. When a dedicated server pauses its simulation, sample collection pauses too. The private map includes up to 32 player cards, their dimensions and an 80 × 80 block area taken from loaded chunks. Only the paired dashboard owner receives the map. The private owner view includes the integrated host after host pairing. Operators are identified on each sample and shown only after host pairing. Manual and legacy keys continue to exclude operators. Invitations grant access to aggregate player counts only. Protect the server files and the owner's browser session. Anyone with access to the host files can act as the host.

Install connector 2.4.3 in the host profile and restart Minecraft. Existing worlds reconnect with their saved settings. To renew a link, open Settings → Pair this world on the same dashboard connection.

Server crash reports are reduced to exception types and stack locations. A hard stop may delay delivery until the next launch. On its first accepted sample it logs “IGSO connection established.” The connector registers the private operator command /igso code. A paired Forge 1.20.1 dedicated host can opt into reversible simulation-distance adjustments under Remediation. See the [operator guide](../docs/gp2-alignment.md).

One background worker sends timestamped samples with stable IDs. It retries transport failures, HTTP 408, 429 and 5xx responses after 1, 2, 4 and then 8 seconds. At most 120 samples wait in memory, plus one in flight. When full, the oldest waiting sample is replaced. Outstanding samples are discarded when the server shuts down.

## Build

Run `python mod-agent/build.py forge 1.20.1` from the project root, changing the loader or release as needed. Build Fabric with JDK 25 and Gradle 9.8.2 on PATH. Pass `--world-check` for the Fabric 26.3 integrated-world test on Linux with Xvfb. For Forge, use the JDK indicated in the build targets. Fabric builds use a project-owned Gradle script, Fabric Loom and Fabric API. Forge uses only the build tools from the official Forge development kit. All connector Java code comes from this directory. Each JAR contains only this project's monitor and its loader metadata.

[Forge downloads](https://files.minecraftforge.net/) · [Fabric server setup](https://fabricmc.net/use/server/) · [Fabric API](https://modrinth.com/mod/fabric-api)

## Xaero terrain and upload cadence

On an integrated or LAN world, the connector reads the same world’s Xaero’s World Map surface cache. The map uses saved terrain colors and the latest player position. A missing or unsupported tile stays uncharted. A dedicated server can report positions but has no integrated client cache. With one to three visible players each map covers 80 × 80 blocks at one pixel per block. Larger groups use smaller images to keep uploads bounded.

On a direct connection without a dashboard cadence override, five queued readings at the one-second interval trigger an automatic change to three seconds. The connector updates only the interval in the active world’s configuration. It keeps the world ID and agent credential.
