"""Check that both download formats contain the compiled mod for the selected loader and game."""
import json  # Loads json for this module.
from pathlib import Path  # Loads from pathlib Path for this module.
import tomllib  # Loads tomllib for this module.
import zipfile  # Loads zipfile for this module.

root = Path(__file__).resolve().parents[1]  # Sets root to Path(__file__).resolve().parents[1].
targets = json.loads((root / "mod-agent/targets.json").read_text())  # Sets targets to json.loads((root / "mod-agent/targets.json").read_text()).
count = 0  # Sets count to 0.
for game, target in targets.items():  # Repeats the block for game, target in targets.items().
    for loader in ("forge", "fabric"):  # Repeats the block for loader in ("forge", "fabric").
        if loader == "forge" and target["forge"] is None:  # Checks loader == "forge" and target["forge"] is None before continuing this branch.
            continue  # Skip the rest of this iteration and move to the next item.
        jar = root / "mods" / f"igso-{loader}-{game}.jar"  # Sets jar to root / "mods" / f"igso-{loader}-{game}.jar".
        with zipfile.ZipFile(jar.with_suffix(".zip")) as package:  # Opens a managed resource for this block and releases it on exit.
            # Requires this condition to pass — package.namelist() == [jar.name], package.filename.
            assert package.namelist() == [jar.name], package.filename
            # Requires this condition to pass — package.read(jar.name) == jar.read_bytes(), jar.name.
            assert package.read(jar.name) == jar.read_bytes(), jar.name
        with zipfile.ZipFile(jar) as mod:  # Opens a managed resource for this block and releases it on exit.
            assert mod.testzip() is None  # Requires this condition to pass — mod.testzip() is None.
            if loader == "fabric":  # Checks loader == "fabric" before continuing this branch.
                metadata = json.loads(mod.read("fabric.mod.json"))  # Sets metadata to json.loads(mod.read("fabric.mod.json")).
                # Requires this condition to pass — metadata["version"] == "2.4.3" and metadata["environment"] == "*" and metadata["depends"]["minecraft"] == game.
                assert metadata["version"] == "2.4.3" and metadata["environment"] == "*" and metadata["depends"]["minecraft"] == game
                # Requires this condition to pass — metadata["entrypoints"] == {"main": ["edu.petra.igso.mods.FabricMonitor"]}.
                assert metadata["entrypoints"] == {"main": ["edu.petra.igso.mods.FabricMonitor"]}
                entry = mod.read("edu/petra/igso/mods/FabricMonitor.class")  # Sets entry to mod.read("edu/petra/igso/mods/FabricMonitor.class").
                # Requires this condition to pass — b"net/fabricmc/api/ModInitializer" in entry and b"onInitializeServer" not in entry, jar.name.
                assert b"net/fabricmc/api/ModInitializer" in entry and b"onInitializeServer" not in entry, jar.name
            else:  # Handle the alternative when the preceding condition is false.
                # Sets metadata to tomllib.loads(mod.read("META-INF/mods.toml").decode()).
                metadata = tomllib.loads(mod.read("META-INF/mods.toml").decode())
                # Requires this condition to pass — metadata["mods"][0]["version"] == "2.4.3", jar.name.
                assert metadata["mods"][0]["version"] == "2.4.3", jar.name
                # Sets dependencies to {row["modId"]: row for row in metadata["dependencies"]["igso_monitor"]}.
                dependencies = {row["modId"]: row for row in metadata["dependencies"]["igso_monitor"]}
                # Requires this condition to pass — dependencies["minecraft"]["versionRange"] == "[" + game + "]", jar.name.
                assert dependencies["minecraft"]["versionRange"] == "[" + game + "]", jar.name
            # Every shipped loader must connect the pairing command to the game's command dispatcher.
            # Sets entry to mod.read(f"edu/petra/igso/mods/{loader.title()}Monitor.class").
            entry = mod.read(f"edu/petra/igso/mods/{loader.title()}Monitor.class")
            # Sets event to (b"net/fabricmc/fabric/api/command/v2/CommandRegistrationCallback" if loader == "fabric".
            event = (b"net/fabricmc/fabric/api/command/v2/CommandRegistrationCallback" if loader == "fabric"
                     else b"net/minecraftforge/event/RegisterCommandsEvent")  # Use the Forge class path for the alternate loader.
            # Requires this condition to pass — event in entry and b"edu/petra/igso/mods/PairingCommand" in entry, jar.name.
            assert event in entry and b"edu/petra/igso/mods/PairingCommand" in entry, jar.name
            # Sets classes to {loader.title()+"Monitor", "WorldMetrics", "LinkSettings", "TelemetrySender", "WorldLink", "WorldPairing", "ServerD….
            classes = {loader.title()+"Monitor", "WorldMetrics", "LinkSettings", "TelemetrySender", "WorldLink", "WorldPairing", "ServerDistance", "DistanceControl", "PairingCommand", "XaeroTerrain", "XaeroRegion", "PlayerMap", "MapAddons", "CrashReports"}
            # Sets expected to {f"edu/petra/igso/mods/{cls}.class" for cls in classes}.
            expected = {f"edu/petra/igso/mods/{cls}.class" for cls in classes}
            # Requires this condition to pass — {name for name in mod.namelist() if name.endswith(".class")} == expected, jar.name.
            assert {name for name in mod.namelist() if name.endswith(".class")} == expected, jar.name
            # Requires this condition to pass — not any(name.endswith((".jar", "igso.properties")) for name in mod.namelist()), jar.name.
            assert not any(name.endswith((".jar", "igso.properties")) for name in mod.namelist()), jar.name
            for name in expected:  # Repeats the block for name in expected.
                data = mod.read(name)  # Sets data to mod.read(name).
                assert data[:4] == bytes.fromhex("cafebabe")  # Requires this condition to pass — data[:4] == bytes.fromhex("cafebabe".
                # Requires this condition to pass — int.from_bytes(data[6:8],"big") <= target["java"]+44, jar.name.
                assert int.from_bytes(data[6:8],"big") <= target["java"]+44, jar.name
        count += 1  # Count another verified archive.
# Reports the operation result — f"Verified {count} compiled mods and {count} matching ZIP downloads.".
print(f"Verified {count} compiled mods and {count} matching ZIP downloads.")

# Distribute just the collector and its setup instructions.
with zipfile.ZipFile(root / "collector.zip") as archive:  # Opens a managed resource for this block and releases it on exit.
    # Keep the allowed paths explicit to prevent packaging local state.
    expected = ["collector/README.md", "collector/collector.py"]  # Sets expected to ["collector/README.md", "collector/collector.py"].
    # Reject extra files, duplicates and missing entries.
    assert sorted(archive.namelist()) == expected  # Requires this condition to pass — sorted(archive.namelist()) == expected.
    # Detect source changes that have not reached the downloadable copy.
    for path in expected:  # Repeats the block for path in expected.
        # Compare bytes so the receiver installed by a host matches its reviewed source.
        # Requires this condition to pass — archive.read(path) == (root / path).read_bytes(), path.
        assert archive.read(path) == (root / path).read_bytes(), path

# Keep the offline baseline download synchronized with its readable repository files.
with zipfile.ZipFile(root / "training-source.zip") as archive:  # Opens a managed resource for this block and releases it on exit.
    # Only the standalone trainer and its usage guide belong in this download.
    # Requires this condition to pass — sorted(archive.namelist()) == ["README.md", "train.py"].
    assert sorted(archive.namelist()) == ["README.md", "train.py"]
    # Check each entry so an obsolete script cannot survive a source update.
    for name in archive.namelist():  # Repeats the block for name in archive.namelist().
        # The extracted file must match the public baseline source exactly.
        # Requires this condition to pass — archive.read(name) == (root / "ml/baseline" / name).read_bytes(.
        assert archive.read(name) == (root / "ml/baseline" / name).read_bytes()
