# Audio sources

Keep game logic on [AudioSource](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/AudioSource.html). A standalone Lens can play music, one-shots and sounds made in C#. [Play to Lens](Player.md) keeps the sound on the Unity host.

## Play Echo Keys

Open **Assets / PolySpecs Arcade / Echo Keys / Echo Keys.unity** in the [starter project](Arcade.md). In an existing project with the samples installed, save your work and choose **Tools / PolySpecs / Samples / Echo Keys**.

1. Enter Play Mode. Wait for **Try a key or press Play**. Try the four keys. Listen for the stereo position of each note and watch the bars above the keyboard.
2. Choose **Play**. Wait for **Your turn**, then repeat C, G, E. Watch the colored markers fill in. Each round adds one more note.
3. Miss a note to hear the phrase again. Use **Replay** for another listen. **Reset** returns to free play.
4. Build a standalone Lens with **Include audio clips** and **Include native module** enabled. Try pointing and pinching, then use an index finger to press the same keys directly.

The [game script](../Playground/Packages/com.polyspecs.samples/Runtime/EchoKeys.cs) writes one block of 1,200 samples per frame. Each note lasts 400 ms at 24 kHz. Try changing the second harmonic in `Synthesize` or the pan in the four sources. The bars come from actual signal measurements. A louder harmonic should change the display even if the key animation stays the same.

## Attach a sound to a target

1. Give the target an **Audio Source** and assign a clip. Turn **Play On Awake** off.
2. Choose **2D** for a menu sound. For an effect at the target, set **Spatial Blend** to **3D** and set the distance range in Unity units.
3. Add this component to the target. Connect a button click or XRI **Select Entered** event to **DockCue.Confirm**.
4. Trigger it twice quickly. Check the two overlapping sounds in Unity, in Lens Studio Simulator and on glasses.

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

For background music, assign `clip`, enable `loop` and call `Play()`. For a world sound without a persistent source, use `AudioSource.PlayClipAtPoint`. The temporary object is released when playback finishes.

## Keep short effects responsive

For a puzzle board or menu, put one AudioSource on the board, leave its clip empty, turn off **Play On Awake** and call `PlayOneShot` for each cue. Leave audio and the native backend enabled. [Lightwell](Lightwell.md) uses this setup for the turn sound and the chord when a star lights up.

The exporter includes the native audio module for scenes that use imported one-shots. In a scene with one eligible source the Lens can prepare a silent output during setup. After a sound finishes, up to two idle outputs can be reused on the same object. Each new voice has its own clip position, volume, pan and pitch. Only a naturally completed one-shot can leave its output ready for reuse. Idle outputs yield to active sounds.

Check the first turn after opening the Lens, then pause for a few seconds and try again. Measure [frame intervals](Performance.md) in the Simulator. On SPECS, listen for the attack of each sound while turning two tiles quickly. Compare close and distant sources separately. The browser puzzle uses visual feedback only.

## Fit a soundtrack

In **Build and Preview**, leave **Include audio clips** on. Start with **Track encoding** set to **Adaptive**. PolySpecs shares identical payloads across sources and includes the native decoder only when needed. The imported sample count and frequency stay visible to C# even when the stored payload changes.

| Track encoding | Ordinary clips | Choose it for |
| --- | --- | --- |
| Adaptive | Up to 48 kHz stereo, then lower settings if required | First builds and games with a mix of music and short cues |
| Balanced | Up to 24 kHz stereo | Long tracks where left and right matter |
| Compact | Up to 24 kHz mono | Voice, distant ambience and small size budgets |
| Pcm | Up to 48 kHz, 16-bit PCM, no Vorbis encoding | Avoiding lossy compression in short effects |

With native audio, Adaptive tries Vorbis for tracks of at least half a second. Balanced and Compact start at one eighth of a second. The encoder keeps PCM if it is smaller. Rates below 8 kHz also stay PCM. Surround input is mixed down to mono. **PS361** means the exporter decoded the local source to read a compressed or streaming import. Check its level against the imported mix.

Open `report.json` and inspect `sizeChecks`. Each entry measures a signed package. When audio can close the gap, Adaptive tries Balanced and then Compact as needed. Each smaller texture size starts again at the higher audio setting. **PS363** flags a soundtrack reduction. Pick a fixed encoding to keep control over this choice. If the result exceeds the [budget](Build.md#reduce-the-largest-contributions), the build fails.

A [three-track test](../Validation/music.json) used just over five minutes of music and ambience from Unity’s Boat Attack. The signed test Lens took 5,174,655 bytes with Adaptive. With a 3,000,000-byte budget the first attempt measured 5,174,357 bytes and the Balanced retry fit at 2,837,799 bytes. These sizes include the playback test. Measure the full game separately.

## Generate and edit clips

Use [AudioClip.Create](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/AudioClip.Create.html) with a frame count per channel. In `GetData` and `SetData`, offsets count frames. Buffers contain interleaved floats. A stereo buffer with 2,400 floats holds 1,200 frames. A read or write can wrap to the beginning of a clip.

- **Imported samples.** Set **Load Type** to **Decompress On Load** for clips you need to read or edit. When scripts access sample data, the exporter keeps those clips as full-rate floats. A stereo second at 48 kHz costs 384,000 bytes before packaging. Watch the [asset report](Build.md#reduce-the-largest-contributions).
- **Generated samples.** Use a non-streaming clip for random access. Keep each writable clip within eight channels, 192 kHz and 16,777,216 interleaved values. Split large writes across frames to avoid delaying input.
- **Continuous synthesis.** Pass the PCM reader and position callbacks to the streaming overload. Fill the entire buffer, including short final blocks. Callbacks run during bridge processing and can be requested ahead of playback. Avoid blocking operations. Use the position callback to reset synthesis after a seek or loop.
- **Downloaded audio.** [UnityWebRequestMultimedia](Requests.md) buffers the response before playback. PCM and float WAV can retain the original channels. Other formats depend on the platform decoder. Test the actual files you plan to ship.

## Record a short clip

Turn on [Microphone Input](Build.md#choose-camera-and-microphone-access) for a standalone game that takes voice input. Explain the purpose before recording. Connect **Begin** and **Finish** to visible controls. This example keeps the recording in a mono `AudioClip` and never starts playback.

```csharp
using UnityEngine;

public sealed class VoiceTake : MonoBehaviour
{
    public AudioClip Take { get; private set; }
    string device;

    public void Begin()
    {
        Finish();
        var devices = Microphone.devices;
        if (devices.Length == 0) return;
        device = devices[0];
        if (Take != null) Destroy(Take);
        Take = Microphone.Start(device, false, 3, 48000);
        if (Take == null) device = null;
    }

    public void Finish()
    {
        if (device != null) Microphone.End(device);
        device = null;
    }

    void OnDisable() => Finish();
}
```

Use [Microphone.GetPosition](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Microphone.GetPosition.html) while recording to check whether samples are arriving. `Start` allocates the requested duration up front. If you end early, read the position before `End` and process only that prefix. In a loop the cursor wraps. A suspended Lens stops recording and needs another explicit start.

The bridge exposes a single local input when available. Starting a new take replaces active capture. The provider can negotiate a different sample rate, which the bridge converts to the requested clip rate. Three seconds at 48 kHz takes 576,000 bytes for the mono float samples. Keep recordings short and destroy unused clips.

Test silence, early stop, loss of access and a second take. The [microphone tests](../tests/microphone.test.mjs) use generated samples. Confirm levels and privacy behavior on the glasses before relying on live input.

## Test a generator

For a procedural instrument, keep control messages small and write frames in batches. [ToneGenerator](../Validation/Runtime/ToneGenerator.cs) implements `IAudioGenerator`. Its controller passes note and reset messages to a voice, which fills each channel of a `ChannelBuffer`.

Use a manual control context to check the format and samples before routing sound. The [AudioMessages comparison](../Validation/Runtime/AccessorTrial.cs) creates a stereo voice at 48 kHz, sends messages and checks blocks of 128 frames. Dispose the context when finished. Keep buffers within their processing callback. The Lens runs managed generators on the script thread. Check audible output, CPU cost and dropouts on the target device.

## Read the sound

Use a reusable power-of-two float array for `GetSpectrumData`. Echo Keys reads 512 bins with `FFTWindow.Hanning`. With a 48 kHz output each bin covers 46.875 Hz. Read channel 0 and channel 1 separately for stereo. Use `GetOutputData` for waveform samples.

**PS369** identifies the measurement point. The runtime samples the 48 kHz output queues before Lens spatial processing. A source tap isolates one emitter. A listener tap measures the mix. The measurements can lead the sound from the glasses. Avoid using the first nonzero bin as a sample-accurate timing signal.

## Change a mix during play

For two clips with overlapping playback, [connect a PlayableGraph or bind a Timeline Audio track](Playables.md#crossfade-two-sounds). The AudioSource receives the result. Allow room for both voices during the transition.

Set up the mixer groups and snapshots in Unity. Assign an `AudioSource` to a group in its **Output** field. To fade to an indoor mix, assign that snapshot to a field and call [TransitionTo](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Audio.AudioMixerSnapshot.TransitionTo.html).

```csharp
using UnityEngine;
using UnityEngine.Audio;

public sealed class RoomSound : MonoBehaviour
{
    public AudioMixerSnapshot indoors, outdoors;
    public void EnterRoom() => indoors.TransitionTo(0.25f);
    public void LeaveRoom() => outdoors.TransitionTo(0.5f);
}
```

For a weighted transition, use `AudioMixer.TransitionToSnapshots` with snapshots from one mixer and a matching weight for each. If a volume stays fixed, check whether code called `SetFloat` on an exposed parameter. `ClearFloat` gives control back to the snapshot.

Use audio filter components on a source for low pass, high pass, echo, distortion, chorus and reverb. Enable native libraries. Keep [OnAudioFilterRead](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/MonoBehaviour.OnAudioFilterRead.html) short and avoid allocations. The Lens fills 48 kHz stereo queues on the update thread. Listener processing works per voice, so nonlinear effects and reverb tails can sound different. The [parameter comparison](Performance.md#check-a-unity-api) covers state and control values. Listen on SPECS to judge sound and latency.

## Keep timing in a silent build

Turn **Include audio clips** off for a silent timing test. Imported clips keep identity, length, rate and channel count. Scripts can seek, wait for completion and advance through a sequence. Imported sample data is unavailable. Check **PS366** if gameplay depends on reading it.

## Playback and limits

| Need | Behavior |
| --- | --- |
| Start and seek | `PlayDelayed`, `PlayScheduled`, `time` and `timeSamples` follow an unscaled, frame-based clock. Allow for output buffering. |
| Pause and stop | `Pause`, `UnPause` and `AudioListener.pause` retain position. `Stop` resets it. Test listener overrides separately. |
| Pitch and pan | Keep native modules enabled. The bridge resamples audio for pitch changes and applies stereo pan. With native modules disabled PS196 warns that changes affect script state only. |
| Mix | Source and listener volume, mixer routing, gain, pitch and snapshot transitions affect playback. Additional DSP inserts on mixer groups are bypassed (PS152). |
| Spatial sound | Verify attenuation and direction on device. Spatializer plug-ins and ambisonic decoders cannot run here (PS372). |
| Concurrent voices | Up to 32. Lower numeric priority wins. An equal-priority one-shot can be retired to make room. |

Use Lens Studio **Simulator** to exercise native audio. Editor **Preview** may use the platform decoder and a different channel mix. Check stereo separation, spatial placement, dropouts and latency on physical SPECS.

## What was tested

The [sample data run](../Validation/simulator/sample-data.json) exercises seven simultaneous voices, callbacks, edits, pause, reverse and release. The [spectrum run](../Validation/simulator/audio-meter.json) measures two frequencies with all six FFT windows. The [download run](../Validation/simulator/audio-download.json) covers 16 local requests across four rates. [Echo Keys](../Validation/simulator/kit-echo.json) tests all three rounds, replay, a mistake, spectrum activity and both forms of hand input.

Four scripts from Unity Atrio Demo, Gamekit3D and Endless Runner exercise source selection, scheduling, pause, routing and cleanup. Compare [two silent tracks](../Validation/simulator/cues.json) with [metadata only](../Validation/simulator/muted.json). These are automated playback and signal checks. They cannot establish how a game sounds through the glasses.
