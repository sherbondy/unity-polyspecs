#!/usr/bin/env python3
"""Stage the three pinned UI Toolkit scripts in a private SampleLab."""
from component_lab import run

run("PaintLab", "painting.lock.json", ["PanelInkDriver.cs", "PolySpecs.PaintLab.asmdef"])
