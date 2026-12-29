# Parity benchmark

Track progress toward running Unity games on SPECS with changes limited to input and hardware integration. The score measures 40 specific checks. It cannot predict the percentage of games that will work.

## Compare releases

See the [current score and remaining checks](Releases.md#compatibility-at-a-glance). Each check is worth 2.5 percentage points. **Met** requires evidence for the entire check. **Open** covers partial results, mismatches and missing measurements. A release can add useful features without completing a new check.

**Top priorities** highlights up to three open checks for the selected SDK. They reflect an editorial assessment of impact across engine support, complete games and hardware. The same priority order applies to every release and has no effect on the score.

## Package comparisons

Use the [third-party scene results](Packages.md#compare-the-scenes) to check the original project cases for this release. They retain build blockers, first-frame differences and unmatched objects. The [API inventory](Packages.md#check-dependency-coverage) distinguishes references to specific overloads and fields from calls observed during execution. Both measurements stay separate from the 40 historical scenarios.

The [UI Toolkit](Elements.md#read-the-comparison), [Jobs101](Jobs.md), [XR Examples](Stations.md#follow-the-hands) and [optimized character](Animation.md#test-an-optimized-character) comparisons exercise search jobs, interactions, animation and mesh deformation in additional projects. Their results appear separately so the 40 scenarios stay comparable across versions.

## Highest impact work

Seven checks remain open. Three need repeatable results in the reference projects. Four require a physical pair of glasses.

| Reference project | What still needs to pass |
| --- | --- |
| [PhysicsExamples2D](Physics.md#inspect-the-2d-measurements) | Match all 54 scenes within 1 cm and 1° across five Unity Editor captures. All 54 match the standalone player. Three also vary between Editor captures, leaving 51 repeatable matches. |
| [Happy Harvest](Projects.md#happy-harvest) | Harvest twice and restore inventory offline at four rates. The original scene has three missing light references. [Repairing the scene](Projects.md#set-up-the-house-lights) enables play but changes the reference. |
| [3D Game Kit](Projects.md#3d-game-kit) | Complete a checkpoint, respawn and change levels with input adaptations alone. The recording reaches checkpoint five. The level transition still needs a playable run. |

| On glasses | What to verify |
| --- | --- |
| [Frame times](Device.md#measure-sustained-play) | Play **Tidepool** and **Orbit Foundry** for ten minutes each. In each game at least 95% of frame intervals must be at most 1/30 second. |
| [Direct Wi-Fi](Device.md#compare-live-behavior) | Finish a round and reconnect to Unity over local Wi-Fi. A tunneled preview uses a different network path. |
| [Text composition](Device.md#check-the-keyboard-in-both-ui-systems) | Compose, edit and commit multilingual text in both uGUI and UI Toolkit on the device keyboard. |
| [Persistent placement](Device.md#check-a-persistent-anchor) | Place an object on a tracked plane, quit the Lens and recover the same AR Foundation anchor after relaunch. |

For a shorter project check, [run Unity’s 2D platformer](Projects.md#run-the-2d-platformer) or [follow a finger through a button press](Hands.md#trace-a-poke). The [comparison results](Performance.md#compare-two-players) describe which values were measured. A matching game state can still have visible differences or miss the frame budget.

## What the score measures

Eight areas have five checks each. Version 1 keeps the same scenarios and weights for every release. A perfect score means that all 40 checks have evidence. It leaves other APIs, overloads and game combinations unmeasured. Check [supported features](Compatibility.md) and run **Analyze** on your own scenes.

The benchmark uses the [test results](../Validation/README.md) present in each release. Evidence can carry forward. A pass records a demonstrated capability and can come from Unity comparisons, offline runs, Lens Studio or physical SPECS as specified. Selecting an older SDK shows a retrospective evaluation of its published evidence. No historical builds are rerun to calculate the score.

## API coverage

The [engine inventory](https://polyspecs.dev/engine/) tracks 44,396 public method declarations across 66 built-in Unity 6.7 player modules. Overloads, constructors and property accessors have separate entries. **Observed** means a signed Simulator replay reached a bound call or entered a compiled C# body. **Compiled only** means a build contained the method and no replay reached it. **No evidence** includes APIs outside the tested projects. For any of these, run a scene that checks the behavior you need.

This inventory and the survey below have different scopes. The inventory includes methods absent from the sample code and excludes separate packages. The survey measures names used by real projects. The [current release](Releases.md#compatibility-at-a-glance) reports both alongside the fixed scenario score.

The [usage survey](Usage.md) uses 4,222 C# files from 41 pinned repositories. Each release’s actual bridge package is compared with the same 3,536 distinct member names and 57,125 recorded uses. The survey had compiler diagnostics in 1,808 files. It counts resolved names and groups overloads. These figures do not contribute to the behavior score.

## Reproduce the result

Download the [results for every SDK](../Validation/parity.json) or use a full clone of the [public repository](https://github.com/sherbondy/unity-polyspecs). The [scoring script](https://github.com/sherbondy/unity-polyspecs/blob/main/tools/parity.py) reads the recorded reports and inspects archived package data without running previous SDKs.

```bash
python3 -B tools/parity.py --all --open
python3 -B tools/parity.py --release 0.26.0 --open
python3 -B tools/parity.py --history
```

For a project-specific estimate, [scan your own scripts](Usage.md#scan-a-local-project) and test a complete interaction in Unity, Lens Studio and on the glasses.
