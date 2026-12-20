using UnityEngine;
using UnityEngine.Video;

// Drive two decoders from one clip. Wait for the frame after seekCompleted,
// since the callback can arrive while the previous texture is still visible.
public sealed class ReelTrial : MonoBehaviour
{
    public VideoPlayer screen, standby;
    public Camera view;
    public VideoClip pattern, tone;
    public Renderer panel;
    public AudioSource speaker;
    [System.NonSerialized] public string failure;
    public bool complete;
    public int count, checks, phase;
    public float[] samples = new float[200];
    VideoPlayer second;
    int prepared, started, frameEvents, seeks, loops;
    float until;
    bool visible, keyframe;

    void Check(bool condition, string message)
    {
        checks++;
        if (!condition && failure == null) failure = message;
    }

    void Measure(float reading) => samples[count++] = reading;
    void Ready(VideoPlayer player) { if (player == screen && player.isPrepared) prepared++; }
    void Started(VideoPlayer player) { if (player == screen) started++; }
    void Seeked(VideoPlayer player) { if (player == screen) seeks++; }
    void Ended(VideoPlayer player) { if (player == screen) loops++; }
    void Frame(VideoPlayer player, long index)
    {
        if (player == screen && index >= 0)
        {
            frameEvents++;
            if (player.texture != null) visible = true;
            if (index == 13) keyframe = true;
        }
    }
    void Error(VideoPlayer player, string message) { failure = message; }

    void Clip(VideoClip clip)
    {
        Measure(clip.width); Measure(clip.height); Measure((float)clip.frameRate);
        Measure(clip.frameCount); Measure((float)clip.length);
        Measure(clip.pixelAspectRatioNumerator); Measure(clip.pixelAspectRatioDenominator);
        Measure(clip.sRGB ? 1 : 0); Measure(clip.audioTrackCount);
    }

    void Player(VideoPlayer p)
    {
        Measure(p.width); Measure(p.height); Measure(p.frameRate);
        Measure(p.frameCount); Measure((float)p.length);
        Measure(p.pixelAspectRatioNumerator); Measure(p.pixelAspectRatioDenominator);
        Measure(p.audioTrackCount); Measure(p.controlledAudioTrackCount);
        Measure((int)p.source); Measure((int)p.audioOutputMode); Measure((int)p.renderMode);
        Measure(p.playOnAwake ? 1 : 0); Measure(p.isLooping ? 1 : 0);
        Measure(p.canSetTime ? 1 : 0); Measure(p.canStep ? 1 : 0); Measure(p.canSetPlaybackSpeed ? 1 : 0);
        Measure(p.canSetDirectAudioVolume ? 1 : 0); Measure(p.canSetTimeUpdateMode ? 1 : 0);
        Measure(p.playbackSpeed); Measure((int)p.timeUpdateMode); Measure((int)p.timeReference);
        Measure(p.waitForFirstFrame ? 1 : 0); Measure(p.skipOnDrop ? 1 : 0);
        Measure(p.canSetSkipOnDrop ? 1 : 0); Measure((int)p.targetCamera3DLayout);
#pragma warning disable CS0618
        p.timeSource = VideoTimeSource.AudioDSPTimeSource;
        Measure(p.canSetTimeSource ? 1 : 0); Measure((int)p.timeSource);
        Check(!p.canSetTimeSource && p.timeUpdateMode == VideoTimeUpdateMode.UnscaledGameTime, "legacy source");
#pragma warning restore CS0618
    }

    void Start()
    {
        until = Time.realtimeSinceStartup + 20;
        Clip(pattern); Clip(tone);
        Check(pattern != tone && screen.clip == pattern, "shared clip");
        Check(pattern.name == "Crossing" && tone.name == "Echo", "clip names");
        Check(pattern.originalPath.EndsWith("Patterns/Crossing.mp4"), "project path");
        Check(pattern.audioTrackCount == 0 && tone.audioTrackCount == 1, "track count");
        Check(tone.GetAudioLanguage(0) == "eng", "audio language");
        Measure(tone.GetAudioChannelCount(0)); Measure(tone.GetAudioSampleRate(0));
        Check(screen.targetMaterialRenderer == panel, "authored renderer");
        Check(screen.renderMode == VideoRenderMode.MaterialOverride, "render mode");
        Check(screen.targetMaterialProperty == "_MainTex", "material property");
        Check(screen.texture == null && !screen.isPrepared && screen.frame == -1, "before prepare");
        Player(screen);
        var initial = panel.GetComponents<VideoPlayer>();
        Check(initial.Length == 2 && initial[0] == screen && initial[1] == standby, "authored order");
        Check(standby.clip == tone && !standby.isPrepared && !standby.playOnAwake, "standby");
        var copy = Instantiate(panel.gameObject);
        var players = copy.GetComponents<VideoPlayer>();
        Check(players.Length == 2 && players[0] != screen && players[1] != standby, "clone order");
        Check(players[0].clip == pattern && players[1].clip == tone, "clone assets");
        Check(players[0].targetMaterialRenderer == copy.GetComponent<Renderer>(), "clone target");
        Destroy(copy);
        screen.waitForFirstFrame = false;
        Check(!screen.waitForFirstFrame, "start clock immediately");
        screen.waitForFirstFrame = true;
        screen.targetCamera3DLayout = Video3DLayout.OverUnder3D;
        Check(screen.targetCamera3DLayout == Video3DLayout.OverUnder3D, "stacked video");
        screen.targetCamera3DLayout = Video3DLayout.No3D;
        screen.prepareCompleted += Ready;
        screen.started += Started;
        screen.loopPointReached += Ended;
        screen.frameReady += Frame;
        screen.seekCompleted += Seeked;
        screen.errorReceived += Error;
        screen.sendFrameReadyEvents = true;
        screen.playbackSpeed = 1.25f;
        screen.timeUpdateMode = VideoTimeUpdateMode.UnscaledGameTime;
        screen.timeReference = VideoTimeReference.Freerun;
        screen.isLooping = false;
        screen.Prepare();

        second = panel.gameObject.AddComponent<VideoPlayer>();
        second.playOnAwake = false;
        second.errorReceived += Error;
        second.renderMode = VideoRenderMode.APIOnly;
        second.audioOutputMode = VideoAudioOutputMode.None;
        second.clip = pattern;
        Check(panel.GetComponents<VideoPlayer>().Length == 3 && panel.GetComponent<VideoPlayer>() == screen, "add player");
        second.Prepare();
    }

    void Update()
    {
        if (complete || failure != null) return;
        if (Time.realtimeSinceStartup > until) { failure = "timeout"; return; }
        if (phase == 0)
        {
            if (prepared == 0 || !second.isPrepared) return;
            Check(screen.isPrepared && !screen.isPlaying, "prepare only");
            Check(screen.clip == second.clip, "clip identity");
            Check(screen.texture && second.texture && screen.texture != second.texture, "independent providers");
            Check(screen.sendFrameReadyEvents, "frame events enabled");
            Player(screen);
            screen.skipOnDrop = false;
            Check(!screen.skipOnDrop, "disable drops");
            screen.skipOnDrop = true;
            Check(screen.skipOnDrop, "enable drops");
            Measure(screen.texture.width); Measure(screen.texture.height);
            screen.Play();
            second.Play();
            phase++;
        }
        else if (phase == 1)
        {
            if (screen.frame < 2 || frameEvents < 1 || second.frame < 2) return;
            Check(started == 1 && screen.isPlaying && second.isPlaying, "started");
            Check(visible, "texture during callback");
            Check(screen.time > 0 && screen.clockTime >= 0, "clock advancing");
            screen.Pause();
            second.Pause();
            Check(screen.isPaused && second.isPaused, "pause");
            Check(!screen.isPlaying && !second.isPlaying, "after pause");
            screen.frame = 13;
            second.time = 1;
            phase++;
        }
        else if (phase == 2)
        {
            if (seeks == 0 || screen.frame != 13 || second.frame != 30) return;
            Check(keyframe && screen.isPaused && second.isPaused, "seek callback");
            Measure(screen.frame); Measure(second.frame); Measure((float)screen.time);
            screen.StepForward();
            phase++;
        }
        else if (phase == 3)
        {
            if (screen.frame != 14) return;
            Check(second.frame == 30, "other player did not step");
            Measure(screen.frame); Measure(second.frame);
            second.Stop();
            Check(!second.isPrepared && second.frame == -1 && !second.texture, "release second");
            screen.playbackSpeed = 1.5f;
            screen.Play();
            phase++;
        }
        else if (phase == 4)
        {
            if (loops == 0) return;
            Check(loops == 1 && !second.isPlaying, "end of first clip");
            Measure(screen.playbackSpeed);
            screen.Stop();
            Check(screen.frame == -1 && screen.texture == null, "stop");
            screen.url = "https://example.invalid/clip.mp4";
            Check(screen.source == VideoSource.Url && screen.url.EndsWith("clip.mp4"), "select URL");
            Check(screen.clip == pattern && screen.width == 0, "suspend clip");
            screen.source = VideoSource.VideoClip;
            Check(screen.clip == pattern && screen.width == 160, "restore source");
            screen.clip = tone;
            Check(screen.url == "", "clear URL");
            screen.renderMode = VideoRenderMode.CameraFarPlane;
            screen.targetCamera = view;
            screen.aspectRatio = VideoAspectRatio.FitInside;
            screen.targetCameraAlpha = 0.625f;
            Check(screen.targetCamera == view, "camera destination");
            Measure(screen.targetCameraAlpha); Measure((int)screen.aspectRatio);
            screen.audioOutputMode = VideoAudioOutputMode.Direct;
            screen.controlledAudioTrackCount = 1;
            Check(screen.clip == tone && screen.audioTrackCount == 1, "new track layout");
            Check(screen.GetAudioLanguageCode(0) == "eng", "track language");
            Measure(screen.GetAudioSampleRate(0)); Measure(screen.GetAudioChannelCount(0));
            Measure(VideoPlayer.controlledAudioTrackMaxCount);
            screen.EnableAudioTrack(0, false);
            Check(!screen.IsAudioTrackEnabled(0), "disabled track");
            screen.EnableAudioTrack(0, true);
            screen.SetDirectAudioVolume(0, 0.375f); screen.SetDirectAudioMute(0, true);
            Check(screen.GetDirectAudioMute(0) && screen.IsAudioTrackEnabled(0), "direct mute");
            Measure(screen.GetDirectAudioVolume(0));
            screen.audioOutputMode = VideoAudioOutputMode.AudioSource;
            screen.SetTargetAudioSource(0, speaker);
            Check(screen.GetTargetAudioSource(0) == speaker, "audio routing");
            Check(speaker.mute, "test is silent");
            Player(screen);
            screen.Prepare();
            phase++;
        }
        else if (phase == 5)
        {
            if (prepared != 2) return;
            Check(screen.texture && screen.texture.width == 128 && screen.texture.height == 96, "new texture");
            screen.Play();
            phase++;
        }
        else if (phase == 6)
        {
            if (screen.frame < 6) return;
            Check(screen.audioTrackCount == 1 && screen.isPlaying, "audio clip started");
            Check(screen.frameCount == 48 && screen.frameRate == 24, "frame timing");
            screen.Stop();
            screen.prepareCompleted -= Ready;
            screen.started -= Started;
            screen.loopPointReached -= Ended;
            screen.frameReady -= Frame;
            screen.seekCompleted -= Seeked;
            screen.errorReceived -= Error;
            second.errorReceived -= Error;
            screen.clip = null;
            Check(screen.clip == null && screen.width == 0 && screen.frame == -1, "clear");
            Measure(prepared); Measure(loops);
            Destroy(second);
            phase++;
        }
        else
        {
            Check(!second, "remove temporary player");
            var kept = panel.GetComponents<VideoPlayer>();
            Check(kept.Length == 2 && kept[0] == screen && kept[1] == standby, "remove one of three");
            Check(standby.clip == tone && !standby.isPrepared && !standby.texture, "standby stayed idle");
            complete = failure == null;
        }
    }
}
