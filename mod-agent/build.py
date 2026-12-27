"""Build one server mod with the matching loader's Gradle project (Python 3.9+)."""
import argparse  # Loads argparse for this module.
import io  # Loads io for this module.
import json  # Loads json for this module.
import time  # Loads time for this module.
import xml.etree.ElementTree as ET  # Loads xml.etree.ElementTree as ET for this module.
import os  # Loads os for this module.
from pathlib import Path  # Loads from pathlib Path for this module.
import shutil  # Loads shutil for this module.
import subprocess  # Loads subprocess for this module.
import tempfile  # Loads tempfile for this module.
import urllib.error  # Loads urllib.error for this module.
import urllib.request  # Loads urllib.request for this module.
import zipfile  # Loads zipfile for this module.

source = Path(__file__).resolve().parent  # Sets source to Path(__file__).resolve().parent.
targets = json.loads((source / "targets.json").read_text())  # Sets targets to json.loads((source / "targets.json").read_text()).
parser = argparse.ArgumentParser()  # Sets parser to argparse.ArgumentParser().
parser.add_argument("loader", choices=["forge", "fabric"])  # Calls parser.add_argument in build with "loader", choices=["forge", "fabric"].
parser.add_argument("version", choices=targets)  # Calls parser.add_argument in build with "version", choices=targets.
# Calls parser.add_argument in build with "--world-check", action="store_true", help="Open a disposable Fabric 26.3 test world on Linux".
parser.add_argument("--world-check", action="store_true", help="Open a disposable Fabric 26.3 test world on Linux")
parser.add_argument("--out", type=Path, default=Path.cwd())  # Calls parser.add_argument in build with "--out", type=Path, default=Path.cwd(.
args = parser.parse_args()  # Sets args to parser.parse_args().
game = args.version  # Sets game to args.version.
options = targets[game]  # Sets options to targets[game].
remap = game.startswith("1.")  # Sets remap to game.startswith("1.").
java_version = options["java"]  # Sets java_version to options["java"].
forge = args.loader == "forge"  # Sets forge to args.loader == "forge".
target = args.loader + "-" + args.version  # Sets target to args.loader + "-" + args.version.
if forge and options["forge"] is None:  # Checks forge and options["forge"] is None before continuing this branch.
    # Calls parser.error in build with f"Forge has no published loader for Minecraft {game}; use Fabric for this release.".
    parser.error(f"Forge has no published loader for Minecraft {game}; use Fabric for this release.")
forge_build = f"{game}-{options['forge']}"  # Sets forge_build to f"{game}-{options['forge']}".
# Sets forge_maven to "https://maven.minecraftforge.net/net/minecraftforge/forge".
forge_maven = "https://maven.minecraftforge.net/net/minecraftforge/forge"
# [Sync] Download a build dependency and retry temporary failures.
def fetch(url):
    """Retry transient repository errors without substituting another game version."""
    for attempt in range(3):  # Repeats the block for attempt in range(3).
        try:  # Start the operation whose errors are handled below.
            # Sets req to urllib.request.Request(url, headers={"User-Agent": "IGSO-Mod-Build/1.1"}).
            req = urllib.request.Request(url, headers={"User-Agent": "IGSO-Mod-Build/1.1"})
            with urllib.request.urlopen(req, timeout=75) as response:  # Opens a managed resource for this block and releases it on exit.
                return response.read()  # Returns response.read().
        except (urllib.error.URLError, TimeoutError) as exc:  # Handles a failure from the previous operation in fetch().
            # Checks getattr(exc, "code", None) == 404 or attempt == 2 before continuing this branch.
            if getattr(exc, "code", None) == 404 or attempt == 2:
                raise  # Send the same exception back to the caller.
            time.sleep(2 ** attempt)  # Calls time.sleep in fetch() with 2 ** attempt.


# [Sync] Run the Gradle build and retry rate-limited downloads.
def build_connector(gradle, folder):  # Retry a rate-limited dependency download without changing the Minecraft version.
    # Sets command to [str(gradle), "--no-daemon", "build"].
    command = [str(gradle), "--no-daemon", "build"]  # Use the selected Gradle toolchain on every attempt.
    for attempt in range(3):  # Allow the original build and at most two retries.  # Repeats the block for attempt in range(3).
        limited = False  # Check each attempt independently.  # Sets limited to False.
        # Opens a managed resource for this block and releases it on exit.
        with subprocess.Popen(command, cwd=folder, stdout=subprocess.PIPE, stderr=subprocess.STDOUT) as process:  # Stream both Gradle logs in order.
            # Repeats the block for line in process.stdout.
            for line in process.stdout:  # Read one line at a time to avoid storing a large build log.
                # Reports the operation result — line.decode("utf-8", errors="replace").rstrip(), flush=True.
                print(line.decode("utf-8", errors="replace").rstrip(), flush=True)  # Keep the original failure visible in GitHub Actions.
                # Checks b"Received status code 429" in line or b"429 Too Many Requests" in line before continuing this branch.
                if b"Received status code 429" in line or b"429 Too Many Requests" in line:  # Recognize the repository rate limit.
                    limited = True  # Remember that Gradle could not fetch a dependency.  # Sets limited to True.
        if process.returncode == 0:  # Gradle may have recovered on its own.  # Checks process.returncode == 0 before continuing this branch.
            return  # Continue with the game checks and packaging.  # Exit build_connector() without returning a value.
        # Checks not limited or attempt == 2 before continuing this branch.
        if not limited or attempt == 2:  # Stop on ordinary failures or after exhausting the retry budget.
            # Stops this path with raise subprocess.CalledProcessError(process.returncode, command).
            raise subprocess.CalledProcessError(process.returncode, command)  # Prevent a failed build from publishing a package.
        # Sets delay to 60 * (2 ** attempt) + os.urandom(1)[0] % 30.
        delay = 60 * (2 ** attempt) + os.urandom(1)[0] % 30  # Space out retries from different Minecraft versions.
        # Reports the operation result — f"Dependency server returned HTTP 429. Retrying in {delay} seconds.", flush=True.
        print(f"Dependency server returned HTTP 429. Retrying in {delay} seconds.", flush=True)  # Explain the pause.
        time.sleep(delay)  # Reuse the same workspace and Gradle cache after the wait.  # Calls time.sleep in build_connector() with delay.


# [Sync] Resolve a compatible Fabric API version for this build.
def fabric_api_version():
    # Maven's version suffix identifies the Minecraft release, including short-lived patches.
    # Sets xml to fetch("https://maven.fabricmc.net/net/fabricmc/fabric-api/fabric-api/maven-metadata.xml").
    xml = fetch("https://maven.fabricmc.net/net/fabricmc/fabric-api/fabric-api/maven-metadata.xml")
    # Sets candidates to [v.text for v in ET.fromstring(xml).findall(".//version") if v.text.endswith("+" + game)].
    candidates = [v.text for v in ET.fromstring(xml).findall(".//version") if v.text.endswith("+" + game)]
    if candidates:  # Checks candidates before continuing this branch.
        # Returns max(candidates, key=lambda v: tuple(int(n) for n in v.split("+")[0].split(".") if n.isdigit())).
        return max(candidates, key=lambda v: tuple(int(n) for n in v.split("+")[0].split(".") if n.isdigit()))
    # Some Fabric API releases explicitly support multiple game versions under one Maven name.
    from urllib.parse import urlencode  # Loads from urllib.parse urlencode for this module.
    # Sets query to urlencode({"game_versions": json.dumps([game]), "loaders": '["fabric"]'}).
    query = urlencode({"game_versions": json.dumps([game]), "loaders": '["fabric"]'})
    # Sets versions to json.loads(fetch("https://api.modrinth.com/v2/project/fabric-api/version?" + query)).
    versions = json.loads(fetch("https://api.modrinth.com/v2/project/fabric-api/version?" + query))
    for release in versions:  # Repeats the block for release in versions.
        # Checks game in release["game_versions"] and release["version_number"] in {v.text for v in ET.fromstring(xml).findall(".//v… before continuing this branch.
        if game in release["game_versions"] and release["version_number"] in {v.text for v in ET.fromstring(xml).findall(".//version")}:
            return release["version_number"]  # Returns release["version_number"].
    raise ValueError("No Fabric API release for " + game)  # Stops this path with raise ValueError("No Fabric API release for " + game).


with tempfile.TemporaryDirectory(prefix="igso-build-") as temp:  # Opens a managed resource for this block and releases it on exit.
    root = Path(temp)  # Sets root to Path(temp).
    if forge:  # Checks forge before continuing this branch.
        # Only copy the official compiler project and wrapper. All runtime sources are ours.
        kit = f"{forge_maven}/{forge_build}/forge-{forge_build}-mdk.zip"  # Sets kit to f"{forge_maven}/{forge_build}/forge-{forge_build}-mdk.zip".
        with zipfile.ZipFile(io.BytesIO(fetch(kit))) as sdk:  # Opens a managed resource for this block and releases it on exit.
            for item in sdk.infolist():  # Repeats the block for item in sdk.infolist().
                parts = Path(item.filename).parts  # Sets parts to Path(item.filename).parts.
                # Checks not parts or item.is_dir() or ".." in parts or Path(item.filename).is_absolute() before continuing this branch.
                if not parts or item.is_dir() or ".." in parts or Path(item.filename).is_absolute():
                    continue  # Skip the rest of this iteration and move to the next item.
                # Checks parts[0] not in {"gradlew","gradlew.bat","gradle","build.gradle","gradle.properties","settings.gradle"} before continuing this branch.
                if parts[0] not in {"gradlew","gradlew.bat","gradle","build.gradle","gradle.properties","settings.gradle"}:
                    continue  # Skip the rest of this iteration and move to the next item.
                dest = root.joinpath(*parts)  # Sets dest to root.joinpath(*parts).
                dest.parent.mkdir(parents=True, exist_ok=True)  # Create the directory for dest.parent.
                dest.write_bytes(sdk.read(item))  # Calls dest.write_bytes in fabric_api_version() with sdk.read(item.

    java = root / "src/main/java/edu/petra/igso/mods"  # Sets java to root / "src/main/java/edu/petra/igso/mods".
    java.mkdir(parents=True)  # Create the directory for java.
    for file in (source / "common").glob("*.java"):  # Repeats the block for file in (source / "common").glob("*.java").
        shutil.copyfile(file, java / file.name)  # Calls shutil.copyfile in fabric_api_version() with file, java / file.name.
    controls = forge and game == "1.20.1"  # Sets controls to forge and game == "1.20.1".
    if controls:  # Checks controls before continuing this branch.
        # Calls shutil.copyfile in fabric_api_version() with source / "forge-1.20.1/ServerDistance.java", java / "ServerDistance.java".
        shutil.copyfile(source / "forge-1.20.1/ServerDistance.java", java / "ServerDistance.java")
    # Older releases use the player entity itself as the command output.
    if tuple(map(int, game.split("."))) < (1, 21, 2):  # Checks tuple(map(int, game.split("."))) < (1, 21, 2) before continuing this branch.
        command = java / "PairingCommand.java"  # Sets command to java / "PairingCommand.java".
        # Write the generated source or settings to command.
        command.write_text(command.read_text().replace("withSource(player.commandSource())", "withSource(player)"))
    # Minecraft 1.21.9 changed the operator list lookup from GameProfile to NameAndId.
    if tuple(map(int, game.split("."))) >= (1, 21, 9):  # Checks tuple(map(int, game.split("."))) >= (1, 21, 9) before continuing this branch.
        pairing = java / "WorldPairing.java"  # Sets pairing to java / "WorldPairing.java".
        # Keep one operator check in the source and adapt its argument to the current game API.
        # Write the generated source or settings to pairing.
        pairing.write_text(pairing.read_text().replace("isOp(player.getGameProfile())", "isOp(player.nameAndId())")
                           # Calls .replace in fabric_api_version() with "getOps().get(player.getGameProfile())", "getOps().get(player.nameAndId())".
                           .replace("getOps().get(player.getGameProfile())", "getOps().get(player.nameAndId())"))
    # Minecraft added nanosecond tick reporting in 1.20.3.
    # Sets metrics_template to "1.20.1" if game in ("1.20.1","1.20.2") else "26.3".
    metrics_template = "1.20.1" if game in ("1.20.1","1.20.2") else "26.3"
    # Sets metrics to (source / ("game-" + metrics_template) / "WorldMetrics.java").read_text().
    metrics = (source / ("game-" + metrics_template) / "WorldMetrics.java").read_text()
    # Write the generated source or settings to (java / "WorldMetrics.java").
    (java / "WorldMetrics.java").write_text(metrics.replace('"' + metrics_template + '"', '"' + game + '"'))
    # Query the active loader so optional map versions match this particular installation.
    if forge:  # Checks forge before continuing this branch.
        # Sets lookup to 'net.minecraftforge.fml.ModList.get().getModContainerById(id).map(c -> c.getModInfo().getVersion().toString()).orEl….
        lookup = 'net.minecraftforge.fml.ModList.get().getModContainerById(id).map(c -> c.getModInfo().getVersion().toString()).orElse("")'
        if game.startswith("26."):  # Checks game.startswith("26.") before continuing this branch.
            lookup = lookup.replace("ModList.get().", "ModList.")  # Sets lookup to lookup.replace("ModList.get().", "ModList.").
    else:  # Handle the alternative when the preceding condition is false.
        # Sets lookup to 'net.fabricmc.loader.api.FabricLoader.getInstance().getModContainer(id).map(c -> c.getMetadata().getVersion().getFr….
        lookup = 'net.fabricmc.loader.api.FabricLoader.getInstance().getModContainer(id).map(c -> c.getMetadata().getVersion().getFriendlyString()).orElse("")'
    # Write the generated source or settings to (java / "MapAddons.java").
    (java / "MapAddons.java").write_text('package edu.petra.igso.mods; final class MapAddons { static String version(String id) { return ' + lookup + '; } }')
    resources = root / "src/main/resources"  # Sets resources to root / "src/main/resources".
    resources.mkdir(parents=True)  # Create the directory for resources.
    if forge:  # Checks forge before continuing this branch.
        # Forge changed both how tick listeners are registered and how they access the server.
        prefix = f"{forge_maven}/{forge_build}/forge-{forge_build}"  # Sets prefix to f"{forge_maven}/{forge_build}/forge-{forge_build}".
        # Opens a managed resource for this block and releases it on exit.
        with zipfile.ZipFile(io.BytesIO(fetch(prefix + "-sources.jar"))) as published:
            # Sets tick to published.read("net/minecraftforge/event/TickEvent.java").decode().
            tick = published.read("net/minecraftforge/event/TickEvent.java").decode()
        # Sets new_bus to "import net.minecraftforge.eventbus.api.bus.EventBus;" in tick.
        new_bus = "import net.minecraftforge.eventbus.api.bus.EventBus;" in tick
        entry = "forge-26.3" if new_bus else "forge-1.20.1"  # Sets entry to "forge-26.3" if new_bus else "forge-1.20.1".
        monitor = (source / entry / "ForgeMonitor.java").read_text()  # Sets monitor to (source / entry / "ForgeMonitor.java").read_text().
        # Checks new_bus and "MinecraftServer server();" not in tick before continuing this branch.
        if new_bus and "MinecraftServer server();" not in tick:
            # Sets monitor to monitor.replace("event.server()", "event.getServer()").
            monitor = monitor.replace("event.server()", "event.getServer()")
        # Checks not new_bus and "class Post extends ServerTickEvent" in tick before continuing this branch.
        if not new_bus and "class Post extends ServerTickEvent" in tick:
            # Sets monitor to monitor.replace("ServerTickEvent event", "ServerTickEvent.Post event").
            monitor = monitor.replace("ServerTickEvent event", "ServerTickEvent.Post event")
            # Sets monitor to monitor.replace("if (event.phase == TickEvent.Phase.END) ", "").
            monitor = monitor.replace("if (event.phase == TickEvent.Phase.END) ", "")
        (java / "ForgeMonitor.java").write_text(monitor)  # Write the generated source or settings to (java / "ForgeMonitor.java").
        (resources / "META-INF").mkdir()  # Create the directory for (resources / "META-INF").
        major = int(options["forge"].split(".")[0])  # Sets major to int(options["forge"].split(".")[0]).
        meta = (source / "forge-26.3/mods.toml").read_text()  # Sets meta to (source / "forge-26.3/mods.toml").read_text().
        # Sets meta to meta.replace("[66,)", f"[{major},)").replace("[26.3]", f"[{game}]").
        meta = meta.replace("[66,)", f"[{major},)").replace("[26.3]", f"[{game}]")
        # Sets meta to meta.replace("[66.1.5,67)", f"[{options['forge']},{major+1})").
        meta = meta.replace("[66.1.5,67)", f"[{options['forge']},{major+1})")
        (resources / "META-INF/mods.toml").write_text(meta)  # Write the generated source or settings to (resources / "META-INF/mods.toml").
        # Some MDKs expand the project name in their default run configuration.
        with (root / "gradle.properties").open("a") as props:  # Opens a managed resource for this block and releases it on exit.
            # Calls props.write in fabric_api_version() with "\nmod_id=igso_monitor\nmod_name=IGSO Server Monitor\nmod_group_id=edu.petra.igso.mods\nmod_version=2.4.3\n".
            props.write("\nmod_id=igso_monitor\nmod_name=IGSO Server Monitor\nmod_group_id=edu.petra.igso.mods\nmod_version=2.4.3\n")
    else:  # Handle the alternative when the preceding condition is false.
        # Calls shutil.copyfile in fabric_api_version() with source / "fabric/FabricMonitor.java", java / "FabricMonitor.java".
        shutil.copyfile(source / "fabric/FabricMonitor.java", java / "FabricMonitor.java")
        # Sets meta to json.loads((source / "game-26.3/fabric.mod.json").read_text()).
        meta = json.loads((source / "game-26.3/fabric.mod.json").read_text())
        meta["depends"].update(minecraft=game, java=f">={java_version}")  # Require the selected game version and its minimum Java version.
        # Write the generated source or settings to (resources / "fabric.mod.json").
        (resources / "fabric.mod.json").write_text(json.dumps(meta, indent=2))
        # Sets plugin to "net.fabricmc.fabric-loom-remap" if remap else "net.fabricmc.fabric-loom".
        plugin = "net.fabricmc.fabric-loom-remap" if remap else "net.fabricmc.fabric-loom"
        dependency = "modImplementation" if remap else "implementation"  # Sets dependency to "modImplementation" if remap else "implementation".
        # Sets mapping to "mappings loom.officialMojangMappings()" if remap else "".
        mapping = "mappings loom.officialMojangMappings()" if remap else ""
        fabric_api = fabric_api_version()  # Sets fabric_api to fabric_api_version().
        # Reports the operation result — f"Compiling against Fabric API {fabric_api} for {game}", flush=True.
        print(f"Compiling against Fabric API {fabric_api} for {game}", flush=True)
        # Row 2 · Write the generated source or settings to (root / "settings.gradle").
        # Row 3 · Configure how Gradle finds its build plugins.
        # Row 4 · List the repositories used to resolve plugins.
        # Row 5 · Add a Maven repository where Gradle can resolve build dependencies.
        # Row 6 · Add a Maven repository where Gradle can resolve build dependencies.
        # Row 7 · Calls gradlePluginPortal in fabric_api_version() with no arguments.
        # Row 8 · End this block in fabric_api_version().
        # Row 9 · End this block in fabric_api_version().
        # Row 10 · Sets rootProject.name to 'igso-monitor'.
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
        # Write the generated source or settings to (root / "gradle.properties").
        (root / "gradle.properties").write_text("org.gradle.jvmargs=-Xmx2G\n")
        # Row 2 · Write the generated source or settings to (root / "build.gradle").
        # Row 3 · Apply the selected plugin at its pinned version.
        # Row 4 · Sets group to 'edu.petra.igso'.
        # Row 5 · Sets version to '2.4.3'.
        # Row 6 · Add a Maven repository where Gradle can resolve build dependencies.
        # Row 7 · List the libraries required to compile the connector.
        # Row 8 · Compile against the requested Minecraft version.
        # Row 9 · Insert the mappings that translate Minecraft class and method names.
        # Row 10 · Load Fabric Loader with the dependency configuration selected above.
        # Row 11 · Add Fabric API for this game version.
        # Row 12 · End this block in fabric_api_version().
        # Row 13 · Calls tasks.withType in fabric_api_version() with JavaCompile).configureEach {{ options.release = {java_version} }}.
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
    if forge:  # Checks forge before continuing this branch.
        # Sets gradle to root / ("gradlew.bat" if os.name == "nt" else "gradlew").
        gradle = root / ("gradlew.bat" if os.name == "nt" else "gradlew")
        gradle.chmod(0o755)  # Calls gradle.chmod in fabric_api_version() with 0o755.
    else:  # Handle the alternative when the preceding condition is false.
        gradle = shutil.which("gradle")  # Sets gradle to shutil.which("gradle").
        if not gradle:  # Checks not gradle before continuing this branch.
            # Calls parser.error in fabric_api_version() with "Install Gradle 9.8.2 and add it to PATH for Fabric builds.".
            parser.error("Install Gradle 9.8.2 and add it to PATH for Fabric builds.")
    build_connector(gradle, root)  # Build before running any world checks.  # Calls build_connector in fabric_api_version() with gradle, root.

    if args.world_check:  # Checks args.world_check before continuing this branch.
        if forge or game != "26.3":  # Checks forge or game != "26.3" before continuing this branch.
            # Calls parser.error in fabric_api_version() with "--world-check requires Fabric 26.3".
            parser.error("--world-check requires Fabric 26.3")
        # Verify both Xaero cache generations using synthetic tiles before running the world.
        # Calls subprocess.run in fabric_api_version() with ["javac", "-d", str(root), str(source / "common/XaeroRegion.java"),.
        subprocess.run(["javac", "-d", str(root), str(source / "common/XaeroRegion.java"),
                        # Calls str in fabric_api_version() with source / "test/XaeroRegionCheck.java")], check=True.
                        str(source / "test/XaeroRegionCheck.java")], check=True)
        # Calls subprocess.run in fabric_api_version() with ["java", "-cp", str(root), "edu.petra.igso.mods.XaeroRegionCheck"], check=True.
        subprocess.run(["java", "-cp", str(root), "edu.petra.igso.mods.XaeroRegionCheck"], check=True)
        # Test classes live in a separate mod and never enter the release JAR.
        test = root / "src/gametest"  # Sets test to root / "src/gametest".
        (test / "java").mkdir(parents=True)  # Create the directory for (test / "java").
        (test / "resources").mkdir()  # Create the directory for (test / "resources").
        # Calls shutil.copyfile in fabric_api_version() with source / "test/LocalWorldCheck.java", test / "java/LocalWorldCheck.java".
        shutil.copyfile(source / "test/LocalWorldCheck.java", test / "java/LocalWorldCheck.java")
        # Write the generated source or settings to (test / "resources/fabric.mod.json").
        (test / "resources/fabric.mod.json").write_text(json.dumps({
            "schemaVersion": 1, "id": "igso_world_check", "version": "1", "environment": "client",  # Identify the test mod and its metadata format.
            # Register the client entry point for the game test.
            "entrypoints": {"fabric-client-gametest": ["edu.petra.igso.mods.LocalWorldCheck"]},
        }))  # End the callback in fabric_api_version().
        with (root / "build.gradle").open("a") as script:  # Opens a managed resource for this block and releases it on exit.
            # Row 2 · Calls script.write in fabric_api_version() with """.
            # Row 3 · Open the Fabric API configuration.
            # Row 4 · Set up the automated game tests.
            # Row 5 · Sets createSourceSet to true.
            # Row 6 · Sets modId to "igso_world_check".
            # Row 7 · Sets enableGameTests to false.
            # Row 8 · Sets enableClientGameTests to true.
            # Row 9 · End this block in fabric_api_version().
            # Row 10 · End this block in fabric_api_version().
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
        # Calls subprocess.run in fabric_api_version() with ["xvfb-run", "-a", str(gradle), "--no-daemon", "runClientGameTest"], cwd=root, check=True.
        subprocess.run(["xvfb-run", "-a", str(gradle), "--no-daemon", "runClientGameTest"], cwd=root, check=True)
    artifacts = [p for p in (root / "build/libs").glob("*.jar")  # Sets artifacts to [p for p in (root / "build/libs").glob("*.jar").
                 # Checks not p.name.endswith(("-sources.jar", "-javadoc.jar", "-dev.jar", "-slim.jar"))] before continuing this branch.
                 if not p.name.endswith(("-sources.jar", "-javadoc.jar", "-dev.jar", "-slim.jar"))]
    if len(artifacts) != 1:  # Checks len(artifacts) != 1 before continuing this branch.
        # Stops this path with raise RuntimeError("Expected one release JAR; found " + str(artifacts)).
        raise RuntimeError("Expected one release JAR; found " + str(artifacts))
    args.out.mkdir(parents=True, exist_ok=True)  # Create the directory for args.out.
    dest = args.out / ("igso-" + target + ".jar")  # Sets dest to args.out / ("igso-" + target + ".jar").
    shutil.copyfile(artifacts[0], dest)  # Calls shutil.copyfile in fabric_api_version() with artifacts[0], dest.
    # A ZIP provides a browser-friendly alternative and contains the exact same installable JAR.
    # Opens a managed resource for this block and releases it on exit.
    with zipfile.ZipFile(dest.with_suffix(".zip"), "w", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.write(dest, dest.name)  # Calls archive.write in fabric_api_version() with dest, dest.name.
    if controls:  # Checks controls before continuing this branch.
        for name in ("ForgeWorldCheck.java", "DistanceCheck.java"):  # Repeats the block for name in ("ForgeWorldCheck.java", "DistanceCheck.java").
            # Calls shutil.copyfile in fabric_api_version() with source / "test" / name, java / name.
            shutil.copyfile(source / "test" / name, java / name)
        # Sets check to subprocess.run([str(gradle), "--no-daemon", "runGameTestServer"], cwd=root,.
        check = subprocess.run([str(gradle), "--no-daemon", "runGameTestServer"], cwd=root,
                               # Sets stdout to subprocess.PIPE, stderr=subprocess.STDOUT, timeout=420).
                               stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=420)
        # Checks b"IGSO_DISTANCE_CHECK_PASSED" not in check.stdout or check.returncode before continuing this branch.
        if b"IGSO_DISTANCE_CHECK_PASSED" not in check.stdout or check.returncode:
            print(check.stdout[-5000:].decode(errors="replace"))  # Reports the operation result — check.stdout[-5000:].decode(errors="replace".
            raise RuntimeError("Forge distance check failed")  # Stops this path with raise RuntimeError("Forge distance check failed").
        # Reports the operation result — "Verified reduction and restoration in Forge 1.20.1".
        print("Verified reduction and restoration in Forge 1.20.1")
    print(dest)  # Reports the operation result — dest.
