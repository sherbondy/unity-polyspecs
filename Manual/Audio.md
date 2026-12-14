# Audio sources

Use Unity AudioSource components for short effects that respond to gameplay. A standalone Lens plays exported clips on the glasses. [Play to Lens](Player.md) keeps playback in Unity.

## Attach a sound to a target

1. Add an **Audio Source** to a target and assign a short effect you can use. Select **Decompress On Load** in the clip’s import settings. Turn **Play On Awake** off.
2. Set **Spatial Blend** to **3D** for a sound at the target. Set the distance range in Unity units. Use **2D** for interface feedback.
3. Save this script as **DockCue.cs** and add it to the same target. Connect a button click or an XRI **Select Entered** event to **DockCue.Confirm**.
4. Play the scene and trigger the target twice in quick succession. In **Build and Preview**, check **Include audio clips**, export and repeat in the simulator and on glasses.

```csharp
using UnityEngine;

public sealed class DockCue : MonoBehaviour
{
    public void Confirm()
    {
        var source = GetComponent<AudioSource>();
        if (source != null && source.clip != null)
            source.PlayOneShot(source.clip, 0.75f);
    }
}
```

One-shots can overlap. For a sustained effect, assign `clip`, enable `loop` and call `Play()`. To play an effect at a world point without a persistent source, use `AudioSource.PlayClipAtPoint`. The temporary object is released when playback finishes.

## Keep timing in a silent build

Turn **Include audio clips** off to exclude the wave data. The runtime keeps the imported length, channel count, sample rate and clip identity. Scripts can read `timeSamples`, wait for completion and advance through a sequence in silence. For a smaller audible build, trim long clips and inspect the [asset report](Build.md#reduce-the-largest-contributions).

The exporter shares identical audio payloads and stores mono 16-bit PCM at up to 24 kHz. A second at 24 kHz takes about 48 KB before package compression. `AudioClip.samples` and `frequency` describe the imported clip. They can differ from the exported wave data.

## Playback and limits

| Need | Use | Check on SPECS |
| --- | --- | --- |
| Start or seek | `PlayDelayed`, `PlayScheduled`, `time` or `timeSamples` | Scheduling follows an unscaled, frame-based clock. Avoid relying on sample-accurate DSP timing. |
| Pause or stop | `Pause`, `UnPause`, `Stop` and `AudioListener.pause` | Pause retains the position. Stop resets it. Test listener overrides separately. |
| Change volume | Source volume, listener volume and exposed [mixer group](https://polyspecs.dev/bindings/unityengine-audio/) volume parameters | Gain follows the group hierarchy. Mixer effects, snapshots and filters require another implementation. |
| Position an effect | A blend of 0.5 or higher enables spatial playback | Check attenuation in the room. Intermediate blend values, pitch changes and stereo pan have no equivalent audible effect here. |

The bridge allows 32 concurrent voices. Lower numeric priority wins. When all channels are busy, an equal-priority one-shot can be retired to make room. See [AudioSource bindings](https://polyspecs.dev/bindings/unityengine/#type-audiosource), [Unity’s playback API](https://docs.unity3d.com/6000.2/Documentation/ScriptReference/AudioSource.html) and the [Lens audio component](https://developers.snap.com/lens-studio/api/lens-scripting/classes/Built-In.AudioComponent).

## What was tested

Four original scripts from Unity Atrio Demo, Gamekit3D and Endless Runner exercise source selection, scheduling, pause, routing and cleanup. Compare [two silent tracks](https://polyspecs.dev/reports/cues.json) with [metadata only](https://polyspecs.dev/reports/muted.json). Each run checks 25 source values and 20 playback conditions. These tests use digital silence. Verify audible levels, latency and spatial placement on a device.
