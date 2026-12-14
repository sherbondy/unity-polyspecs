"""Stage the local UI Toolkit trial plus a single pinned Unity sample helper."""
from component_lab import run
run("EntryLab", "entry.lock.json", [
    "EntryTrial.cs", "Terminal.uxml", "ManifestTrial.cs", "Manifest.uxml", "PolySpecs.EntryLab.asmdef"
])
