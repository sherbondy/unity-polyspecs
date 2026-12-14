"""Verify and stage unmodified Input System and 2D example components."""
from component_lab import run

if __name__ == "__main__":
    run("ActionLab", "actions.lock.json",
        ("ActionDriver.cs", "PolySpecs.ActionLab.asmdef"),
        ("RebindChecks.cs", "PolySpecs.ActionTests.asmdef"))
