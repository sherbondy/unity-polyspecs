# Current release

PolySpecs 0.37.0 includes the Unity bridge, XR integration and 21 editable sample scenes. Use Unity 6000.2.6f2 with URP 17, Lens Studio 5.25.2 and Node.js 22.12 or later on an Apple silicon Mac.

## Compatibility at a glance

**82.5% of the [fixed benchmark v1](Benchmark.md)** · 33 of 40 scenarios met. 7 remain open. This score measures the listed workflows.

Top priorities include [2D physics](Physics.md#read-the-comparisons) · [Happy Harvest](Projects.md#happy-harvest) · [On-device frame times](Device.md#record-useful-evidence).

The [original package scenes](Packages.md#compare-the-scenes) have a separate score for each Unity reference. Both counts include every scene in the catalog.

| Unity reference | Matched | Differed | Export blocked | No reference |
| --- | --- | --- | --- | --- |
| macOS player (Metal) | 83 / 84 (98.8%) | 0 | 0 | 1 |
| Editor Play Mode | 72 / 84 (85.7%) | 12 | 0 | 0 |

The [focused clients](Packages.md#what-ran-in-the-simulator) ran 2,145 checks across 25 programs and 19,263 measurements. A matching trace covers only the tested actions.

### Remaining checks

- Match all 54 dynamic PhysicsExamples2D scenes within 1 cm and 1° across five captures.
- Place objects on a tracked plane and restore an AR Foundation anchor after relaunch on glasses.
- Compose, edit and commit multilingual text in both uGUI and UI Toolkit on glasses.
- Harvest two items in Happy Harvest and reload inventory offline at four rates.
- Complete a 3D Game Kit checkpoint, respawn and level transition with input adaptations only.
- Finish a round and reconnect to the Editor directly over local Wi-Fi on glasses.
- Sustain 30 fps at the 95th percentile for 10 minutes each in a 2D and 3D game on SPECS.

## Choose a download

Open [GitHub Releases](https://github.com/sherbondy/unity-polyspecs/releases/latest) and expand **Assets** for the version you need. Use the named ZIPs for installation. GitHub’s source archives contain the development repository.

- [PolySpecs Arcade](Arcade.md) includes the packages and all scenes. Start with Orbit Foundry to try hand interaction.
- [Unity SDK](Install.md) includes three tarballs for an existing project. Install the bridge, XR and samples in that order.
- [API usage inspector](Usage.md#scan-a-local-project) scans local C# files and produces a report you can open in the browser.

## Read the manual offline

Extract the **polyspecs-manual** ZIP. From the folder containing `PolySpecsManual`, run this command with Python 3.

```bash
python3 -m http.server 8000 --bind 127.0.0.1 --directory PolySpecsManual
```

Open `http://127.0.0.1:8000/` in your browser. Use **Search** to find a type, or open **Unity bindings** to browse by namespace. The manual includes this SDK and Arcade project, screenshots, interactive samples and comparison data. Links to Unity, Snap and earlier releases require a connection. Press **Ctrl+C** to stop the server.

## Explore this release

- [Run a complete race](Projects.md#boat-attack). The 22.30 MB Boat Attack export reaches the results screen and starts a rematch. The Simulator averaged 1.1 frames per second with material fallbacks.
- [Capture a reflection](Cameras.md#capture-a-reflection). Refresh a probe or update a single face of a cube target.
- [Edit several meshes with jobs](Rendering.md#edit-several-meshes-with-jobs). Read snapshots, fill writable buffers and apply changes to the right meshes.
- [Load two instances of a scene](Panels.md#unload-one-instance). Keep the correct camera and object references when unloading a room.
- [Inspect an HDRP profile](Volumes.md#inspect-an-hdrp-profile). Check the data your scripts use and review any missing effects.
- [Check type discovery](Packages.md#check-type-discovery). Compare which classes a dependency can find in linked player assemblies.

Check [feature coverage](Compatibility.md) and [sample results](../Validation/README.md) before adapting a project.

## Match an existing project

Use the same release for all installed PolySpecs packages. Rebuild your standalone Lens and any private Play to Lens host after changing package versions. The [release archive](https://github.com/sherbondy/unity-polyspecs/releases) lists published builds. Compare the file digest with the matching entry in `SHA256SUMS.txt`.
