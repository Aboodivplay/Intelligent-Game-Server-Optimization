"""Build one server mod with the matching loader's Gradle project (Python 3.9+)."""
import argparse
import io
import json
import time
import xml.etree.ElementTree as ET
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import urllib.error
import urllib.request
import zipfile

source = Path(__file__).resolve().parent
targets = json.loads((source / "targets.json").read_text())
parser = argparse.ArgumentParser()
parser.add_argument("loader", choices=["forge", "fabric"])
parser.add_argument("version", choices=targets)
parser.add_argument("--world-check", action="store_true", help="Open a disposable Fabric 26.3 test world on Linux")
parser.add_argument("--out", type=Path, default=Path.cwd())
args = parser.parse_args()
game = args.version
options = targets[game]
remap = game.startswith("1.")
java_version = options["java"]
forge = args.loader == "forge"
target = args.loader + "-" + args.version
if forge and options["forge"] is None:
    parser.error(f"Forge has no published loader for Minecraft {game}; use Fabric for this release.")
forge_build = f"{game}-{options['forge']}"
forge_maven = "https://maven.minecraftforge.net/net/minecraftforge/forge"
# [Sync] Download a build dependency and retry temporary failures.
def fetch(url):
    """Retry transient repository errors without substituting another game version."""
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "IGSO-Mod-Build/1.1"})
            with urllib.request.urlopen(req, timeout=75) as response:
                return response.read()
        except (urllib.error.URLError, TimeoutError) as exc:
            if getattr(exc, "code", None) == 404 or attempt == 2:
                raise
            time.sleep(2 ** attempt)


# [Sync] Run the Gradle build and retry rate-limited downloads.
def build_connector(gradle, folder):  # Retry a rate-limited dependency download without changing the Minecraft version.
    command = [str(gradle), "--no-daemon", "build"]  # Use the selected Gradle toolchain on every attempt.
    for attempt in range(3):  # Allow the original build and at most two retries.
        limited = False  # Check each attempt independently.
        with subprocess.Popen(command, cwd=folder, stdout=subprocess.PIPE, stderr=subprocess.STDOUT) as process:  # Stream both Gradle logs in order.
            for line in process.stdout:  # Read one line at a time to avoid storing a large build log.
                print(line.decode("utf-8", errors="replace").rstrip(), flush=True)  # Keep the original failure visible in GitHub Actions.
                if b"Received status code 429" in line or b"429 Too Many Requests" in line:  # Recognize the repository rate limit.
                    limited = True  # Remember that Gradle could not fetch a dependency.
        if process.returncode == 0:  # Gradle may have recovered on its own.
            return  # Continue with the game checks and packaging.
        if not limited or attempt == 2:  # Stop on ordinary failures or after exhausting the retry budget.
            raise subprocess.CalledProcessError(process.returncode, command)  # Prevent a failed build from publishing a package.
        delay = 60 * (2 ** attempt) + os.urandom(1)[0] % 30  # Space out retries from different Minecraft versions.
        print(f"Dependency server returned HTTP 429. Retrying in {delay} seconds.", flush=True)  # Explain the pause.
        time.sleep(delay)  # Reuse the same workspace and Gradle cache after the wait.


# [Sync] Resolve a compatible Fabric API version for this build.
def fabric_api_version():
    # Maven's version suffix identifies the Minecraft release, including short-lived patches.
    xml = fetch("https://maven.fabricmc.net/net/fabricmc/fabric-api/fabric-api/maven-metadata.xml")
    candidates = [v.text for v in ET.fromstring(xml).findall(".//version") if v.text.endswith("+" + game)]
    if candidates:
        return max(candidates, key=lambda v: tuple(int(n) for n in v.split("+")[0].split(".") if n.isdigit()))
    # Some Fabric API releases explicitly support multiple game versions under one Maven name.
    from urllib.parse import urlencode
    query = urlencode({"game_versions": json.dumps([game]), "loaders": '["fabric"]'})
    versions = json.loads(fetch("https://api.modrinth.com/v2/project/fabric-api/version?" + query))
    for release in versions:
        if game in release["game_versions"] and release["version_number"] in {v.text for v in ET.fromstring(xml).findall(".//version")}:
            return release["version_number"]
    raise ValueError("No Fabric API release for " + game)


with tempfile.TemporaryDirectory(prefix="igso-build-") as temp:
    root = Path(temp)
    if forge:
        # Only copy the official compiler project and wrapper. All runtime sources are ours.
        kit = f"{forge_maven}/{forge_build}/forge-{forge_build}-mdk.zip"
        with zipfile.ZipFile(io.BytesIO(fetch(kit))) as sdk:
            for item in sdk.infolist():
                parts = Path(item.filename).parts
                if not parts or item.is_dir() or ".." in parts or Path(item.filename).is_absolute():
                    continue
                if parts[0] not in {"gradlew","gradlew.bat","gradle","build.gradle","gradle.properties","settings.gradle"}:
                    continue
                dest = root.joinpath(*parts)
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(sdk.read(item))

    java = root / "src/main/java/edu/petra/igso/mods"
    java.mkdir(parents=True)
    for file in (source / "common").glob("*.java"):
        shutil.copyfile(file, java / file.name)
    controls = forge and game == "1.20.1"
    if controls:
        shutil.copyfile(source / "forge-1.20.1/ServerDistance.java", java / "ServerDistance.java")
    # Older releases use the player entity itself as the command output.
    if tuple(map(int, game.split("."))) < (1, 21, 2):
        command = java / "PairingCommand.java"
        command.write_text(command.read_text().replace("withSource(player.commandSource())", "withSource(player)"))
    # Minecraft 1.21.9 changed the operator list lookup from GameProfile to NameAndId.
    if tuple(map(int, game.split("."))) >= (1, 21, 9):
        pairing = java / "WorldPairing.java"
        # Keep one operator check in the source and adapt its argument to the current game API.
        pairing.write_text(pairing.read_text().replace("isOp(player.getGameProfile())", "isOp(player.nameAndId())")
                           .replace("getOps().get(player.getGameProfile())", "getOps().get(player.nameAndId())"))
    # Minecraft added nanosecond tick reporting in 1.20.3.
    metrics_template = "1.20.1" if game in ("1.20.1","1.20.2") else "26.3"
    metrics = (source / ("game-" + metrics_template) / "WorldMetrics.java").read_text()
    (java / "WorldMetrics.java").write_text(metrics.replace('"' + metrics_template + '"', '"' + game + '"'))
    # Query the active loader so optional map versions match this particular installation.
    if forge:
        lookup = 'net.minecraftforge.fml.ModList.get().getModContainerById(id).map(c -> c.getModInfo().getVersion().toString()).orElse("")'
        if game.startswith("26."):
            lookup = lookup.replace("ModList.get().", "ModList.")
    else:
        lookup = 'net.fabricmc.loader.api.FabricLoader.getInstance().getModContainer(id).map(c -> c.getMetadata().getVersion().getFriendlyString()).orElse("")'
    (java / "MapAddons.java").write_text('package edu.petra.igso.mods; final class MapAddons { static String version(String id) { return ' + lookup + '; } }')
    resources = root / "src/main/resources"
    resources.mkdir(parents=True)
    if forge:
        # Forge changed both how tick listeners are registered and how they access the server.
        prefix = f"{forge_maven}/{forge_build}/forge-{forge_build}"
        with zipfile.ZipFile(io.BytesIO(fetch(prefix + "-sources.jar"))) as published:
            tick = published.read("net/minecraftforge/event/TickEvent.java").decode()
        new_bus = "import net.minecraftforge.eventbus.api.bus.EventBus;" in tick
        entry = "forge-26.3" if new_bus else "forge-1.20.1"
        monitor = (source / entry / "ForgeMonitor.java").read_text()
        if new_bus and "MinecraftServer server();" not in tick:
            monitor = monitor.replace("event.server()", "event.getServer()")
        if not new_bus and "class Post extends ServerTickEvent" in tick:
            monitor = monitor.replace("ServerTickEvent event", "ServerTickEvent.Post event")
            monitor = monitor.replace("if (event.phase == TickEvent.Phase.END) ", "")
        (java / "ForgeMonitor.java").write_text(monitor)
        (resources / "META-INF").mkdir()
        major = int(options["forge"].split(".")[0])
        meta = (source / "forge-26.3/mods.toml").read_text()
        meta = meta.replace("[66,)", f"[{major},)").replace("[26.3]", f"[{game}]")
        meta = meta.replace("[66.1.5,67)", f"[{options['forge']},{major+1})")
        (resources / "META-INF/mods.toml").write_text(meta)
        # Some MDKs expand the project name in their default run configuration.
        with (root / "gradle.properties").open("a") as props:
            props.write("\nmod_id=igso_monitor\nmod_name=IGSO Server Monitor\nmod_group_id=edu.petra.igso.mods\nmod_version=2.4.3\n")
    else:
        shutil.copyfile(source / "fabric/FabricMonitor.java", java / "FabricMonitor.java")
        meta = json.loads((source / "game-26.3/fabric.mod.json").read_text())
        meta["depends"].update(minecraft=game, java=f">={java_version}")
        (resources / "fabric.mod.json").write_text(json.dumps(meta, indent=2))
        plugin = "net.fabricmc.fabric-loom-remap" if remap else "net.fabricmc.fabric-loom"
        dependency = "modImplementation" if remap else "implementation"
        mapping = "mappings loom.officialMojangMappings()" if remap else ""
        fabric_api = fabric_api_version()
        print(f"Compiling against Fabric API {fabric_api} for {game}", flush=True)
        (root / "settings.gradle").write_text("""
pluginManagement {
    repositories {
        maven { url = 'https://maven.fabricmc.net/' }
        maven { url = 'https://maven-central.storage-download.googleapis.com/maven2' }
        gradlePluginPortal()
    }
}
rootProject.name = 'igso-monitor'
""")
        (root / "gradle.properties").write_text("org.gradle.jvmargs=-Xmx2G\n")
        (root / "build.gradle").write_text(f"""
plugins {{ id '{plugin}' version '1.19.4' }}
group = 'edu.petra.igso'
version = '2.4.3'
repositories {{ maven {{ url = 'https://maven-central.storage-download.googleapis.com/maven2' }} }}
dependencies {{
    minecraft 'com.mojang:minecraft:{args.version}'
    {mapping}
    {dependency} 'net.fabricmc:fabric-loader:0.20.1'
    {dependency} 'net.fabricmc.fabric-api:fabric-api:{fabric_api}'
}}
tasks.withType(JavaCompile).configureEach {{ options.release = {java_version} }}
""")
    if forge:
        gradle = root / ("gradlew.bat" if os.name == "nt" else "gradlew")
        gradle.chmod(0o755)
    else:
        gradle = shutil.which("gradle")
        if not gradle:
            parser.error("Install Gradle 9.8.2 and add it to PATH for Fabric builds.")
    build_connector(gradle, root)  # Build before running any world checks.

    if args.world_check:
        if forge or game != "26.3":
            parser.error("--world-check requires Fabric 26.3")
        # Verify both Xaero cache generations using synthetic tiles before running the world.
        subprocess.run(["javac", "-d", str(root), str(source / "common/XaeroRegion.java"),
                        str(source / "test/XaeroRegionCheck.java")], check=True)
        subprocess.run(["java", "-cp", str(root), "edu.petra.igso.mods.XaeroRegionCheck"], check=True)
        # Test classes live in a separate mod and never enter the release JAR.
        test = root / "src/gametest"
        (test / "java").mkdir(parents=True)
        (test / "resources").mkdir()
        shutil.copyfile(source / "test/LocalWorldCheck.java", test / "java/LocalWorldCheck.java")
        (test / "resources/fabric.mod.json").write_text(json.dumps({
            "schemaVersion": 1, "id": "igso_world_check", "version": "1", "environment": "client",
            "entrypoints": {"fabric-client-gametest": ["edu.petra.igso.mods.LocalWorldCheck"]},
        }))
        with (root / "build.gradle").open("a") as script:
            script.write("""
fabricApi {
    configureTests {
        createSourceSet = true
        modId = "igso_world_check"
        enableGameTests = false
        enableClientGameTests = true
    }
}
""")
        subprocess.run(["xvfb-run", "-a", str(gradle), "--no-daemon", "runClientGameTest"], cwd=root, check=True)
    artifacts = [p for p in (root / "build/libs").glob("*.jar")
                 if not p.name.endswith(("-sources.jar", "-javadoc.jar", "-dev.jar", "-slim.jar"))]
    if len(artifacts) != 1:
        raise RuntimeError("Expected one release JAR; found " + str(artifacts))
    args.out.mkdir(parents=True, exist_ok=True)
    dest = args.out / ("igso-" + target + ".jar")
    shutil.copyfile(artifacts[0], dest)
    # A ZIP provides a browser-friendly alternative and contains the exact same installable JAR.
    with zipfile.ZipFile(dest.with_suffix(".zip"), "w", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.write(dest, dest.name)
    if controls:
        for name in ("ForgeWorldCheck.java", "DistanceCheck.java"):
            shutil.copyfile(source / "test" / name, java / name)
        check = subprocess.run([str(gradle), "--no-daemon", "runGameTestServer"], cwd=root,
                               stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=420)
        if b"IGSO_DISTANCE_CHECK_PASSED" not in check.stdout or check.returncode:
            print(check.stdout[-5000:].decode(errors="replace"))
            raise RuntimeError("Forge distance check failed")
        print("Verified reduction and restoration in Forge 1.20.1")
    print(dest)
