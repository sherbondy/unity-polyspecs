"""Stage original components from verified local Unity sample checkouts."""
from component_lab import run

run("CueLab", "cue.lock.json", ["CueTrial.cs","PolySpecs.CueLab.asmdef"])
