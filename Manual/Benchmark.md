# Parity benchmark

Track progress toward running Unity games on SPECS with changes limited to input and hardware integration. The score measures 40 specific checks. It cannot predict the percentage of games that will work.

## Compare releases

See the [current score and remaining checks](Releases.md#compatibility-at-a-glance). Each check is worth 2.5 percentage points. **Met** requires evidence for the entire check. **Open** covers partial results, mismatches and missing measurements. A release can add useful features without completing a new check.

**Top priorities** highlights up to three open checks for the selected SDK. They reflect an editorial assessment of impact across engine support, complete games and hardware. The same priority order applies to every release and has no effect on the score.

## Package comparisons

Use the [third-party scene results](Packages.md#compare-the-scenes) to check the original project cases for this release. They retain build blockers, first-frame differences and unmatched objects. The [API inventory](Packages.md#check-dependency-coverage) distinguishes references to specific overloads and fields from calls observed during execution. Both measurements stay separate from the 40 historical scenarios.

The [UI Toolkit](Elements.md#read-the-comparison), [Jobs101](Jobs.md), [XR Examples](Stations.md#follow-the-hands) and [optimized character](Animation.md#test-an-optimized-character) comparisons exercise search jobs, interactions, animation and mesh deformation in additional projects. Their results appear separately so the 40 scenarios stay comparable across versions.

## Highest impact work

- **Complete more original projects.** Use the [tilemap and design pattern comparisons](Projects.md#compare-a-game-input) for a short test of controls, saved commands and map changes. They are separate from the 40 fixed checks. The [2D checks](Projects.md) cover a board move and a harvest in the simulator, with exported audio and longer offline input runs. Happy Harvest throws on three empty light references. The [scene setup](Projects.md#set-up-the-house-lights) lets you play through with the same game code. Only the original project counts here. The [PICO Spatial UI test](Projects.md#pico-spatial-ui) covers placement, interaction and reset. [Boat Attack](Projects.md#boat-attack) completes a race and rematch in the Simulator, with substantial frame time and material limits. [3D Game Kit](Projects.md#3d-game-kit) reaches checkpoint five at a low frame rate. Its complete level transition remains unverified.
- **Close library gaps.** Compare contact, full-body motion and [muscle channels](Humanoid.md#move-a-character-at-runtime). Check text and material appearance as fonts, layouts and shaders change. Check async cancellation and tween timelines in complete games.
- **Keep gameplay intact.** [Cue Sheet](Animation.md#verify-the-export) checks blend weights, clip events and playback when characters return from a pool. [Stride Sync](Humanoid.md) compares root movement and planted feet on two Humanoid rigs. [Camera effects](Volumes.md#inspect-the-recorded-colors) compare sampled colors, optical effects and [custom passes](RendererFeatures.md#compare-the-colors). Check bloom and grain visually with moving content. [Cloth](Cloth.md#compare-the-meshes) compares vertices and normals around moving colliders. Test high strain and layered sheets separately. The [audio tests](Audio.md#what-was-tested) still need listening checks. The [physics comparison](Physics.md#inspect-the-2d-measurements) matches all 54 dynamic scenes against the macOS player. For the fixed benchmark, 51 match across five Unity Editor captures. The other three also vary between Editor loads.
- **Measure on glasses.** [Device observations](../Validation/device.md) cover hands and a tunneled live session. Direct Wi-Fi recovery and sustained frame times with real input need separate hardware runs.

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
