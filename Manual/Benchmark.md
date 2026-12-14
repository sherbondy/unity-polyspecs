# Parity benchmark

Track progress toward running Unity games on SPECS with changes limited to input and hardware integration. The score measures 40 specific checks. It cannot predict the percentage of games that will work.

## Compare releases

Each check is worth 2.5 percentage points. **Met** requires evidence for the entire check. **Open** covers partial results, mismatches and missing measurements. A release can add useful features without completing a new check.

**Top priorities** highlights up to three open checks for the selected SDK. They reflect an editorial assessment of impact across engine support, complete games and hardware. The same priority order applies to every release and has no effect on the score.

## Highest impact work

- **Complete more original projects.** The [2D checks](Projects.md) cover a board move and a harvest in the simulator, with longer offline runs and audio excluded. The 3D targets include a checkpoint and respawn, a race and a PICO spatial scene. Isolated controller results cover only part of those workflows.
- **Keep gameplay intact.** Asynchronous Addressables loading, nonlinear effects and Humanoid motion affect shared game systems. The [audio tests](Audio.md#what-was-tested) still need listening checks. The [physics comparison](Physics.md) has 50 of 54 dynamic 2D scenes consistently within tolerance.
- **Measure on glasses.** [Device observations](../Validation/device.md) cover hands and a tunneled live session. Direct Wi-Fi recovery and sustained frame times with real input need separate hardware runs.

## What the score measures

Eight areas have five checks each. Version 1 keeps the same scenarios and weights for every release. A perfect score means that all 40 checks have evidence. It leaves other APIs, overloads and game combinations unmeasured. Check [supported features](Compatibility.md) and run **Analyze** on your own scenes.

The benchmark uses the [test results](../Validation/README.md) present in each release. Evidence can carry forward. A pass records a demonstrated capability and can come from Unity comparisons, offline runs, Lens Studio or physical SPECS as specified. Selecting an older SDK shows a retrospective evaluation of its published evidence. No historical builds are rerun to calculate the score.

## API coverage

The [usage survey](Usage.md) uses 4,222 C# files from 41 pinned repositories. Each release’s actual bridge package is compared with the same 3,536 distinct member names and 57,125 recorded uses. The survey had compiler diagnostics in 1,808 files. It counts resolved names and groups overloads. These figures do not contribute to the behavior score.

## Reproduce the result

Download the [results for every SDK](https://polyspecs.dev/reports/parity.json) or use a full clone of the [public repository](https://github.com/sherbondy/unity-polyspecs). The [scoring script](https://github.com/sherbondy/unity-polyspecs/blob/main/tools/parity.py) reads the recorded reports and inspects archived package data without running previous SDKs.

```bash
python3 -B tools/parity.py --all --open
python3 -B tools/parity.py --release 0.26.0 --open
python3 -B tools/parity.py --history
```

For a project-specific estimate, [scan your own scripts](Usage.md#scan-a-local-project) and test a complete interaction in Unity, Lens Studio and on the glasses.
