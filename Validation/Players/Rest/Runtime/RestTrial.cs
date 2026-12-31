using System;
using System.Collections.Generic;
using UnityEngine;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class RestTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[14];
    public float[] samples = new float[6000];
    public string failure;
    public bool complete;
    void Check(bool success, string reason)
    {
        checks++;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Note(float x)
    {
        if (!float.IsFinite(x)) failure = "Nonfinite measurement";
        samples[count++] = x;
    }

    void Note(bool b) => Note(b ? 1f : 0f);
    void Note(Vector2 v) { Note(v.x); Note(v.y); }
    void Note(Vector3 v) { Note(v.x); Note(v.y); Note(v.z); }
    void Note(Quaternion v) { Note(v.x); Note(v.y); Note(v.z); Note(v.w); }
    void Note(Rect v) { Note(v.x); Note(v.y); Note(v.width); Note(v.height); }
    void End() => sections[stage++] = count;

    AudioSource channel, other;
    AudioClip stereo, mono;
    void Start()
    {
        channel = gameObject.AddComponent<AudioSource>();
        other = gameObject.AddComponent<AudioSource>();
        channel.mute = other.mute = true;
        channel.playOnAwake = other.playOnAwake = false;
        mono = AudioClip.Create("Quiet one", 96000, 1, 48000, false);
        stereo = AudioClip.Create("Quiet two", 88200, 2, 44100, false);
        other.clip = mono;
    }

    void Record(AudioSource voice)
    {
        var clip = voice.clip;
        Note(clip == mono);
        Note(clip == stereo);
        Note(clip == null);
        Note(voice.resource == clip);
        Note(voice.timeSamples); Note(voice.time);
        Note(voice.mute); Note(voice.loop);
        Note(voice.ignoreListenerVolume); Note(voice.ignoreListenerPause);
        Note(voice.spatialize); Note(voice.isPlaying);
    }

    void Update()
    {
        if (complete) return;
        var clip = stage % 2 == 0 ? mono : stereo;
        if (stage % 3 == 0) channel.clip = clip;
        else channel.resource = clip;
        Check(channel.clip == clip && channel.resource == clip, "Audio resource assignment");
        channel.loop = stage % 4 < 2;
        channel.ignoreListenerVolume = stage % 5 == 2;
        channel.ignoreListenerPause = stage % 3 == 0;
        channel.spatialize = stage % 2 != 0;
        Note(clip.length); Note(clip.frequency); Note(clip.channels); Note(clip.samples);
        Note(channel.SetSpatializerFloat(0, .5f));
        channel.time = (stage + 1) * .1025f;
        Record(channel);
        int target = clip.samples / (stage + 2);
        channel.timeSamples = target;
        Record(channel);
        Check(channel.timeSamples == target, "Seek to sample frame");
        other.timeSamples = 1111 + stage;
        if (stage % 3 == 0) channel.PlayDelayed(120f);
        else if (stage % 3 == 1) channel.PlayScheduled(AudioSettings.dspTime + 120);
        else channel.Play(44100UL * 120);
        Record(channel);
        channel.Stop();
        Record(channel);
        Check(!channel.isPlaying && other.timeSamples == 1111 + stage, "Independent stopped channels");
        channel.timeSamples = target;
        channel.resource = clip;
        Record(channel);
        if (stage % 2 == 0) channel.resource = null;
        else channel.clip = null;
        Record(channel);
        Record(other);
        End();
        complete = stage == sections.Length;
        if (complete)
        {
            other.clip = null; Destroy(stereo); Destroy(mono);
        }
    }
}
