using UnityEngine;
using UnityEngine.Audio;
using System;

// This check uses only two procedurally allocated buffers of digital silence.
public sealed class CueTrial : MonoBehaviour
{
    public AudioClip longClip, shortClip;
    public AudioSource first, second;
    public AudioMixer mixer;
    public AudioEmitter emitter;
    public LightSwitchAudio lightSwitch;
    public AudioSource bulb;
    public CountdownSound timer;
    public Gamekit3D.RandomAudioPlayer bank;
    public AudioMixerGroup master;
    [NonSerialized] public int checks;
    [NonSerialized] public string failure;
    [NonSerialized] public float started;
    [NonSerialized] public AudioSource added;
    [NonSerialized] public bool complete;
    float pausedAt, resumedAt, stoppedAt, scaledStart;
    int pausedSample;
    int phase;
    bool triggered;

    void Check(bool ok, string label)
    {
        if (!ok && string.IsNullOrEmpty(failure)) failure = label;
        ++checks;
    }

    public int[] Read()
    {
        var sources = GetComponents<AudioSource>();
        var groups = mixer.FindMatchingGroups("Master");
        return new[] {
            longClip.samples, longClip.channels, longClip.frequency, Mathf.RoundToInt(longClip.length * 1000),
            shortClip.samples, shortClip.channels, shortClip.frequency, Mathf.RoundToInt(shortClip.length * 1000),
            sources.Length, sources[0] == first ? 1 : 0, sources[1] == second ? 1 : 0,
            groups.Length, groups[0] == master ? 1 : 0, master.audioMixer == mixer ? 1 : 0,
            first.outputAudioMixerGroup == master ? 1 : 0, second.outputAudioMixerGroup == null ? 1 : 0,
            first.clip == longClip ? 1 : 0, second.clip == shortClip ? 1 : 0,
            first.priority, Mathf.RoundToInt(first.volume * 1000), first.playOnAwake ? 1 : 0,
            second.ignoreListenerPause ? 1 : 0, Mathf.RoundToInt(second.minDistance * 1000),
            (int)longClip.loadState, AudioSettings.outputSampleRate
        };
    }

    public int[] readings;
    void Start()
    {
        readings = Read();
        timer.gameObject.SetActive(true);
        scaledStart = Time.time;
        first.timeSamples = 12000;
        Check(first.timeSamples == 12000, "sample cursor");
        first.loop = true;
        first.Play();
        second.PlayDelayed(.15f);
        Check(first.isPlaying && second.isPlaying, "delay");
        second.outputAudioMixerGroup = first.outputAudioMixerGroup;
        Check(second.outputAudioMixerGroup == master, "reroute");
        added = gameObject.AddComponent<AudioSource>();
        added.playOnAwake = false;
        added.clip = longClip;
        added.PlayScheduled(AudioSettings.dspTime + .4);
        added.SetScheduledStartTime(AudioSettings.dspTime + .25);
        added.SetScheduledEndTime(AudioSettings.dspTime + .75);
        first.PlayOneShot(shortClip, .3f);
        AudioSource.PlayClipAtPoint(shortClip, new Vector3(1, 0, 2), .5f);
        started = Time.unscaledTime;
    }

    bool MatchesCursor(float seconds)
    {
        float length = longClip.length;
        float error = Mathf.Abs(first.time - seconds % length);
        return Mathf.Min(error, Mathf.Abs(length - error)) < .00025f;
    }

    void Update()
    {
        float elapsed = Time.unscaledTime - started;
        if (!triggered)
        {
            lightSwitch.LightSwitchOn();
            Check(bulb.isPlaying && Mathf.Approximately(bulb.volume, .25f), "light on");
            var source = lightSwitch.GetComponent<AudioSource>();
            Check(source.isPlaying && source.clip == shortClip && Mathf.Approximately(source.volume, .75f), "switch");
            bank.PlayRandomClip();
            Check(bank.clip == longClip && bank.audioSource.isPlaying, "sound bank");
            Check(timer.GetComponent<AudioSource>().isPlaying, "countdown");
            triggered = true;
        }
        // Frame stalls can delay an individual action. Check its cursor
        // against that action's clock instead of assuming a startup rate.
        if (phase == 0 && elapsed > .12f)
        {
            var voice = emitter.EmitterAudioSource;
            Check(voice.clip == longClip && voice.loop && voice.isPlaying, "emitter");
            Check(voice.outputAudioMixerGroup == master && Mathf.Approximately(voice.volume, .5f), "source gain");
            first.Pause();
            Check(!first.isPlaying, "pause");
            pausedAt = elapsed;
            pausedSample = first.timeSamples;
            Check(MatchesCursor(.25f + elapsed), "cursor");
            ++phase;
        }
        else if (phase == 1 && elapsed - pausedAt > .15f)
        {
            lightSwitch.LightSwitchOff();
            Check(!bulb.isPlaying && lightSwitch.GetComponent<AudioSource>().isPlaying, "light off");
            if (first.timeSamples != pausedSample) failure = "paused cursor moved";
            resumedAt = elapsed;
            first.UnPause();
            first.time = 1.5f;
            Check(first.isPlaying && first.timeSamples == 72000, "resume seek");
            ++phase;
        }
        else if (phase == 2 && elapsed - resumedAt > .95f)
        {
            Check(first.isPlaying && first.loop && MatchesCursor(1.5f + elapsed - resumedAt), "loop");
            stoppedAt = elapsed;
            Check(!second.isPlaying && !added.isPlaying, "natural and scheduled ends");
            first.Stop();
            Check(!first.isPlaying && first.timeSamples == 0, "stop");
            Destroy(added);
            ++phase;
        }
        else if (phase == 3 && elapsed - stoppedAt > .12f)
        {
            Check(GetComponents<AudioSource>().Length == 2 && added == null, "remove one");
            Check(GameObject.Find("One shot audio") == null, "one shot cleanup");
            Check(first.enabled && second.enabled, "sibling source");
            emitter.EmitterAudioSource.Stop();
            bank.audioSource.Stop();
            ++phase;
        }
        else if (phase == 4 && Time.time - scaledStart > longClip.length + .12f)
        {
            Check(!timer.gameObject.activeSelf, "end of countdown");
            complete = true;
            ++phase;
        }
    }
}
