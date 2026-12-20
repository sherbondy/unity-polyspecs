using System.IO;
using UnityEngine;
using UnityEngine.Video;

// Play an authored URL to a render target, then switch to a second URL
// supplied by the game. Continue offline with a path in StreamingAssets
// and a file URL in the temporary cache, reusing the same player.
public sealed class ProjectorTrial : MonoBehaviour
{
    public VideoPlayer video;
    public Renderer screen;
    public string origin;
    [System.NonSerialized] public string failure;
    public bool complete;
    public int checks, count, phase;
    public float[] samples = new float[80];

    int starts, prepares, loops, seeks, frames;
    bool validFrame;
    RenderTexture target;
    Material material;
    string cached;

    void OnDestroy()
    {
        if (!string.IsNullOrEmpty(cached) && File.Exists(cached)) File.Delete(cached);
    }
    float until;

    void Check(bool condition, string message)
    {
        checks++;
        if (!condition && failure == null) failure = message;
    }

    void Measure(float value) => samples[count++] = value;
    void Started(VideoPlayer p) { if (p == video) starts++; }
    void Prepared(VideoPlayer p) { if (p == video && p.isPrepared) prepares++; }
    void Looped(VideoPlayer p) { if (p == video) loops++; }
    void Seeked(VideoPlayer p) { if (p == video) seeks++; }
    void Error(VideoPlayer p, string message) { failure = message; }
    void Frame(VideoPlayer p, long frame)
    {
        if (p != video || frame < 0) return;
        frames++;
        if (p.texture) validFrame = true;
    }

    void Capture()
    {
        Measure(video.width); Measure(video.height);
        Measure(video.frameCount); Measure(video.frameRate); Measure((float)video.length);
        Measure(video.pixelAspectRatioNumerator); Measure(video.pixelAspectRatioDenominator);
        Measure(video.texture.width); Measure(video.texture.height);
        Measure(video.audioTrackCount); Measure((int)video.source); Measure((int)video.renderMode);
    }

    void Start()
    {
        until = Time.realtimeSinceStartup + 35;
        Check(video.source == VideoSource.Url && !video.clip, "authored URL");
        Check(video.url == origin + "/Crossing.mp4", "first URL");
        Check(video.renderMode == VideoRenderMode.RenderTexture, "output");
        Check(!video.isPrepared && !video.isPlaying && !video.texture, "initial state");
        video.started += Started;
        video.prepareCompleted += Prepared;
        video.seekCompleted += Seeked;
        video.loopPointReached += Looped;
        video.frameReady += Frame;
        video.errorReceived += Error;
        video.sendFrameReadyEvents = true;
        target = new RenderTexture(160,144,0);
        video.aspectRatio = VideoAspectRatio.FitInside;
        video.targetTexture = target;
        material = screen.material;
        material.mainTexture = target;
        video.isLooping = true;
        video.Play();
    }

    void Update()
    {
        if (complete || failure != null) return;
        if (Time.realtimeSinceStartup > until) { failure = "timeout"; return; }
        if (phase == 0)
        {
            if (starts < 1 || prepares < 1 || !validFrame || video.frame < 3) return;
            Check(video.isPlaying && video.isPrepared, "playing URL");
            Check(video.targetTexture == target && material.mainTexture == target, "render target");
            Check(video.frameRate > 29 && video.frameRate < 31, "frame rate");
            Capture();
            video.Pause();
            Check(video.isPaused && !video.isPlaying, "pause");
            video.time = 1.5;
            phase++;
        }
        else if (phase == 1)
        {
            if (seeks < 1 || video.frame != 45) return;
            Check(video.isPaused && video.isPrepared, "paused seek");
            Measure(video.frame); Measure((float)video.time);
            video.Play();
            phase++;
        }
        else if (phase == 2)
        {
            // The end callback can precede delivery of the first new frame.
            if (loops < 1 || video.frame < 2 || video.frame >= 15) return;
            Check(loops == 1 && video.isPlaying, "loop restarted " + loops + " " + video.isPlaying);
            video.Stop();
            Check(!video.texture && !video.isPrepared, "release first URL");
            video.targetTexture = null;
            material.mainTexture = null;
            target.Release();
            Destroy(target);
            video.isLooping = false;
            video.renderMode = VideoRenderMode.APIOnly;
            video.url = origin + "/Echo.mp4";
            Check(video.source == VideoSource.Url && !video.clip && video.url.EndsWith("/Echo.mp4"), "replacement URL");
            video.audioOutputMode = VideoAudioOutputMode.Direct;
            video.controlledAudioTrackCount = 1;
            video.EnableAudioTrack(0, true);
            video.SetDirectAudioMute(0, true);
            video.SetDirectAudioVolume(0, .25f);
            validFrame = false;
            if (failure != null) return;
            video.Prepare();
            phase++;
        }
        else if (phase == 3)
        {
            if (prepares != 2 || !video.texture) return;
            Check(!video.isPlaying && video.isPrepared, "explicit prepare");
            Check(video.GetDirectAudioMute(0) && video.IsAudioTrackEnabled(0), "muted URL");
            Check(video.audioTrackCount == 1, "audio");
            Capture();
            Measure(video.GetAudioChannelCount(0)); Measure(video.GetAudioSampleRate(0));
            Measure(video.GetDirectAudioVolume(0));
            material.mainTexture = video.texture;
            video.Play();
            phase++;
        }
        else if (phase == 4)
        {
            if (!validFrame || video.frame < 8) return;
            Check(material.mainTexture && material.mainTexture == video.texture, "API output");
            Check(video.isPlaying && !video.isLooping, "replacement playing");
            Check(starts >= 2 && frames > 1, "playback events");
            Measure(prepares); Measure(loops); Measure(seeks);
            video.Stop();
            material.mainTexture = null;
            Check(!video.isPlaying && !video.texture, "release remote source");

            video.audioOutputMode = VideoAudioOutputMode.None;
            video.url = Application.streamingAssetsPath + "/Film reel.mp4";
            Check(File.Exists(video.url), "streaming path");
            validFrame = false;
            video.Play();
            phase++;
        }
        else if (phase == 5)
        {
            if (prepares < 3 || !validFrame || video.frame < 4) return;
            Check(video.isPrepared && video.isPlaying && starts >= 3, "offline playback");
            Check(video.width == 160 && video.height == 90, "streaming frame");
            Capture();
            video.Stop();
            var src = Application.streamingAssetsPath + "/Film reel.mp4";
            cached = Application.temporaryCachePath + "/" + System.Guid.NewGuid().ToString("N") + ".mp4";
            File.WriteAllBytes(cached, File.ReadAllBytes(src));
            video.url = "file://" + cached;
            validFrame = false;
            video.Prepare();
            phase++;
        }
        else if (phase == 6)
        {
            if (prepares < 4 || !video.isPrepared) return;
            Check(!video.isPlaying && video.texture, "cache ready");
            Check(video.url.StartsWith("file://"), "cache URI");
            material.mainTexture = video.texture;
            video.Play();
            phase++;
        }
        else if (phase == 7)
        {
            if (!validFrame || video.frame < 4) return;
            Check(video.isPlaying && video.texture == material.mainTexture, "cache playback");
            Check(video.width == 160 && video.height == 90, "cache frame");
            Capture();
            Measure(prepares); Measure(loops); Measure(seeks);
            video.Stop();
            material.mainTexture = null;
            Check(!video.isPlaying && !video.texture, "final stop");
            File.Delete(cached);
            Check(!File.Exists(cached), "cache cleanup");
            cached = null;
            video.started -= Started;
            video.prepareCompleted -= Prepared;
            video.seekCompleted -= Seeked;
            video.loopPointReached -= Looped;
            video.frameReady -= Frame;
            video.errorReceived -= Error;
            Destroy(material);
            phase++;
            complete = failure == null;
        }
    }
}
