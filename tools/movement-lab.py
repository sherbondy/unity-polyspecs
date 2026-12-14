"""Verify and stage the movement test inputs in SampleLab."""
from component_lab import run

if __name__ == "__main__":
    run("MotionLab", "movement.lock.json", ("MotionInput.cs", "MotionRecording.cs"))
