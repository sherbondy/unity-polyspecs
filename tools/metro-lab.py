"""Stage UI controls from the pinned Megacity Metro source for offline testing."""
from component_lab import run
run("MetroLab", "metro.lock.json", ["MetroTrial.cs", "Metro.uxml", "PolySpecs.MetroLab.asmdef"])
