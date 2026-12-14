"""Verify and stage the menu test inputs in SampleLab."""
from component_lab import run

if __name__ == "__main__":
    run("MenuLab", "menu.lock.json", ("InputReader.cs", "MenuDriver.cs"))
