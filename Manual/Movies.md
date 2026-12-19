# Play video in a game

A replay on a scoreboard, a cutscene and a camera background can all use Unity’s [VideoPlayer](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Video.VideoPlayer.html). Start with a short clip on a quad. Add a second player only if you need another playback position.

## Put a film on a screen

1. Install FFmpeg with libx264, AAC and libvorbis on the build Mac. If Unity cannot find it, set `POLYSPECS_FFMPEG` to the absolute executable path before opening the Editor.
2. Import a short MP4 into **Assets**. Create a **Quad** facing the camera and match its proportions to the clip. Try 0.8 by 0.45 units for a 16∶9 image.
3. Add **Video Player**. Choose **Video Clip**, assign the asset, then set **Render Mode** to **Material Override**. Select the quad’s renderer. Use the material’s main texture property, such as `_BaseMap` for URP Lit.
4. Enable **Play On Awake**, set **Audio Output Mode** to **None** for the first test and enter Play Mode. Build a [standalone Lens](Build.md) and check the same surface in Preview. Try pausing on a recognizable frame and resuming.

The player overrides that renderer. Another quad using the same material keeps its original image. For several screens showing the same moment, use one player and share its render texture. Two players using the same clip share the packaged media but each needs its own decoder.

## Fit a video

A 160 × 90 image inside a 160 × 144 target leaves 27 empty rows above and below. **Fit Inside** keeps the whole image. **Fit Outside** fills the target by cropping the sides. Switch to a wide target to see which edges change.

| Output | Setup | What determines the shape |
| --- | --- | --- |
| Material Override | Choose a renderer and texture property. | The mesh UVs and the shape of the surface. |
| Render Texture | Assign a 2D color target. Use it on a material or RawImage. | The player’s aspect setting and target dimensions. Read the target after a draw completes. |
| Camera Near Plane | Choose a virtual camera and set **Alpha**. | The video covers the camera image before it reaches the game surface. |
| Camera Far Plane | Use the video as a backdrop. | Geometry draws over the fitted image. |
| API Only | Read `player.texture` after preparation and assign it to a material. | Your game controls presentation. Clear the reference when you stop. |

Use [Game View](Cameras.md) or an offscreen camera target for the two camera modes. The physical view through the glasses remains separate. Side-by-side and over-under layouts select one eye for the virtual camera’s single image. Check binocular content separately.

## Change the source

Turn off **Play On Awake** for a player controlled by your script. Set up the output once in the Inspector. Call `Show` when the user selects a film. When preparation finishes, the URL’s frame rate, size and track metadata are available.

```csharp
using UnityEngine;
using UnityEngine.Video;

public sealed class FilmShelf : MonoBehaviour
{
    public VideoPlayer screen;

    void OnEnable()
    {
        screen.prepareCompleted += Ready;
        screen.errorReceived += Failed;
    }

    public void Show(string url)
    {
        screen.Stop();
        screen.url = url;
        screen.Prepare();
    }

    void Ready(VideoPlayer player) => player.Play();

    void Failed(VideoPlayer player, string message)
    {
        Debug.LogWarning(message);
    }

    void OnDisable()
    {
        screen.prepareCompleted -= Ready;
        screen.errorReceived -= Failed;
        screen.Stop();
    }
}
```

- **Imported clip** · Prefer `screen.clip = replay;` for media you already have as a `VideoClip` field. The exporter encodes the video once, limits the longest edge with the build’s texture settings and includes the result in the signed size check.
- **Offline file** · Put an H.264 MP4 in **Assets/StreamingAssets**. Pass `Application.streamingAssetsPath + "/Film reel.mp4"` to `Show`. StreamingAssets are bundled as file bytes. Remove unused files before building. For downloaded files use the game’s cache or persistent storage and a local path or `file://` URL.
- **Server** · Add the exact HTTPS origin under **Build and Preview → Web origins**. Use a complete MP4 URL without credentials. For a URL assigned in code, a missing origin can only be detected when the game loads it. See [web request settings](Requests.md) for response limits and redirects.

URL playback buffers the complete file before decoding. Keep downloads short and provide a skip button. A server saves Lens package space but still costs memory and startup time. Adaptive streams, encrypted media and alpha video need another content format or presentation.

## Control time and sound

For a predictable first frame, call `Prepare()` and start playback in `prepareCompleted`. With **Wait For First Frame** off, `started` can fire before a texture exists. Resuming from pause can fire it again. A direct `Play()` on a non-looping URL can also produce a `seekCompleted` during startup. Track your own pending seek if a scrubber needs to distinguish that event from a user action.

After `Prepare`, use `frame` or `time` to seek. Wait for `seekCompleted` and the following displayed frame before comparing an image. Set `sendFrameReadyEvents` only while you need frame notifications. Use `loopPointReached` to count loops. A stopped player releases its texture and needs preparation again.

Use [timeUpdateMode](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Video.VideoPlayer-timeUpdateMode.html) with **Game Time** to follow a paused game or **Unscaled Game Time** to keep a menu playing. The Lens [video texture provider](https://developers.snap.com/lens-studio/api/lens-scripting/classes/Built-In.VideoTextureProvider.html) controls frame delivery. Changes to rate or looping can reload the decoder. Check timing on glasses for rhythm games. Frame delivery at every source timestamp, reverse playback and sample-accurate DSP synchronization are outside this path.

For an imported clip, keep **Include audio clips** and **Include native module** enabled. Choose **Audio Source** and assign a source to each wanted track for mixer routing, or use **Direct** and set volume and mute per track. Enable tracks before starting. Separate packaged tracks use stereo Vorbis at 48 kHz. For URL media and a single embedded track without the native module, the video provider controls the first track’s gain. Use imported media for independent tracks and spatial sound. **API Only** audio sample extraction is unavailable.

## Check a build

- [Reel](../Validation/simulator/reel.json) compares two players on one object, independent seeks, a second clip, a camera plane and a muted audio source. The [C# example](../Validation/Runtime/ReelTrial.cs) covers preparation, stepping and callbacks.
- [Projector](../Validation/simulator/projector.json) changes from two URLs to a bundled file and a cached copy. It checks pixels inside and outside the fitted picture. See the [source changes](../Validation/Runtime/ProjectorTrial.cs).
- Use the [signed build report](Build.md) to check the movie and sound costs alongside everything else. Test cold startup, pause, time to the first visible frame and audio sync on glasses. The Simulator checks use muted audio. Listening and sustained hardware performance remain separate tests.
