"""Check that both download formats contain the compiled mod for the selected loader and game."""
import json
from pathlib import Path
import tomllib
import zipfile

root = Path(__file__).resolve().parents[1]
targets = json.loads((root / "mod-agent/targets.json").read_text())
count = 0
for game, target in targets.items():
    for loader in ("forge", "fabric"):
        if loader == "forge" and target["forge"] is None:
            continue
        jar = root / "mods" / f"igso-{loader}-{game}.jar"
        with zipfile.ZipFile(jar.with_suffix(".zip")) as package:
            assert package.namelist() == [jar.name], package.filename
            assert package.read(jar.name) == jar.read_bytes(), jar.name
        with zipfile.ZipFile(jar) as mod:
            assert mod.testzip() is None
            if loader == "fabric":
                metadata = json.loads(mod.read("fabric.mod.json"))
                assert metadata["version"] == "2.4.3" and metadata["environment"] == "*" and metadata["depends"]["minecraft"] == game
                assert metadata["entrypoints"] == {"main": ["edu.petra.igso.mods.FabricMonitor"]}
                entry = mod.read("edu/petra/igso/mods/FabricMonitor.class")
                assert b"net/fabricmc/api/ModInitializer" in entry and b"onInitializeServer" not in entry, jar.name
            else:
                metadata = tomllib.loads(mod.read("META-INF/mods.toml").decode())
                assert metadata["mods"][0]["version"] == "2.4.3", jar.name
                dependencies = {row["modId"]: row for row in metadata["dependencies"]["igso_monitor"]}
                assert dependencies["minecraft"]["versionRange"] == "[" + game + "]", jar.name
            # Every shipped loader must connect the pairing command to the game's command dispatcher.
            entry = mod.read(f"edu/petra/igso/mods/{loader.title()}Monitor.class")
            event = (b"net/fabricmc/fabric/api/command/v2/CommandRegistrationCallback" if loader == "fabric"
                     else b"net/minecraftforge/event/RegisterCommandsEvent")
            assert event in entry and b"edu/petra/igso/mods/PairingCommand" in entry, jar.name
            classes = {loader.title()+"Monitor", "WorldMetrics", "LinkSettings", "TelemetrySender", "WorldLink", "WorldPairing", "ServerDistance", "DistanceControl", "PairingCommand", "XaeroTerrain", "XaeroRegion", "PlayerMap", "MapAddons", "CrashReports"}
            expected = {f"edu/petra/igso/mods/{cls}.class" for cls in classes}
            assert {name for name in mod.namelist() if name.endswith(".class")} == expected, jar.name
            assert not any(name.endswith((".jar", "igso.properties")) for name in mod.namelist()), jar.name
            for name in expected:
                data = mod.read(name)
                assert data[:4] == bytes.fromhex("cafebabe")
                assert int.from_bytes(data[6:8],"big") <= target["java"]+44, jar.name
        count += 1
print(f"Verified {count} compiled mods and {count} matching ZIP downloads.")

# Distribute just the collector and its setup instructions.
with zipfile.ZipFile(root / "collector.zip") as archive:
    # Keep the allowed paths explicit to prevent packaging local state.
    expected = ["collector/README.md", "collector/collector.py"]
    # Reject extra files, duplicates and missing entries.
    assert sorted(archive.namelist()) == expected
    # Detect source changes that have not reached the downloadable copy.
    for path in expected:
        # Compare bytes so the receiver installed by a host matches its reviewed source.
        assert archive.read(path) == (root / path).read_bytes(), path

# Keep the offline baseline download synchronized with its readable repository files.
with zipfile.ZipFile(root / "training-source.zip") as archive:
    # Only the standalone trainer and its usage guide belong in this download.
    assert sorted(archive.namelist()) == ["README.md", "train.py"]
    # Check each entry so an obsolete script cannot survive a source update.
    for name in archive.namelist():
        # The extracted file must match the public baseline source exactly.
        assert archive.read(name) == (root / "ml/baseline" / name).read_bytes()
