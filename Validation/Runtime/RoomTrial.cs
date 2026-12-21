using System;
using UnityEngine;
using UnityEngine.Audio;

// Uses a zero-filled clip, so the mix can be exercised without speaker output.
public sealed class RoomTrial : MonoBehaviour
{
    public AudioMixer mixer;
    public AudioMixerSnapshot outdoors,indoors,silent;
    public AudioMixerGroup group;
    public AudioSource motor;
    public AudioListener pilot;
    public int count,phase,checks;
    public float[] samples=new float[2048];
    public int[] phaseChecks=new int[32],phaseValues=new int[32];
    public bool complete;
    [NonSerialized] public string failure;
    float elapsed;
    int delay;

    void Read(float value){samples[count++]=value;}
    void Expect(bool ok){
        if(!ok)throw new Exception("Audio check "+checks+" at "+phase);
        checks++;
    }
    float Value(string name){
        Expect(mixer.GetFloat(name,out float value));
        Read(value);
        return value;
    }
    void State(){
        Value("Output");Value("Motor");Value("Atmosphere");Value("Rate");
        Read((int)mixer.updateMode);
    }
    void ReadCurve(AudioSource speaker,AudioSourceCurveType kind){
        var curve=speaker.GetCustomCurve(kind);
        Expect(curve!=null);
        Read(curve.length);Read((int)curve.preWrapMode);Read((int)curve.postWrapMode);
        for(int i=0;i<curve.length;i++){
            var k=curve[i];
            Read(k.time);Read(k.value);Read(k.inTangent);Read(k.outTangent);
        }
        for(int i=-2;i<=10;i++)Read(curve.Evaluate(i/8f));
    }
    void Inspect(AudioSource speaker){
        Read((int)speaker.rolloffMode);Read((int)speaker.velocityUpdateMode);
        Read(speaker.dopplerLevel);Read(speaker.reverbZoneMix);Read(speaker.spread);
        Read(speaker.spatialBlend);Read(speaker.minDistance);Read(speaker.maxDistance);
        Read(speaker.pitch);Read(speaker.priority);Read(speaker.panStereo);
        Read(speaker.bypassEffects?1:0);Read(speaker.bypassListenerEffects?1:0);
        Read(speaker.bypassReverbZones?1:0);Read(speaker.spatialize?1:0);
        Read(speaker.spatializePostEffects?1:0);
        for(int i=0;i<4;i++)ReadCurve(speaker,(AudioSourceCurveType)i);
    }
    void Run(){
        switch(phase){
            case 0:
                Expect(motor.outputAudioMixerGroup==group&&group.audioMixer==mixer);
                Expect(pilot==pilot.GetComponent<AudioListener>());
                Expect(mixer.FindMatchingGroups("Master/Motors").Length==2);
                Expect(mixer.FindMatchingGroups("Interior")[0]==group);
                Expect(mixer.FindSnapshot("outside")==null);
                Expect(mixer.FindSnapshot("Outside")==outdoors);
                Expect(mixer.FindSnapshot("Cockpit")==indoors);
                Expect(outdoors.audioMixer==mixer&&silent.audioMixer==mixer);
                Expect(mixer.outputAudioMixerGroup==null);
                Inspect(motor);
                State();
                indoors.TransitionTo(0);
                break;
            case 1:
                State();
                mixer.TransitionToSnapshots(new[]{outdoors,indoors},new[]{1f,3f},0);
                break;
            case 2:
                State();
                Expect(mixer.SetFloat("Motor",-12));
                State();
                outdoors.TransitionTo(0);
                break;
            case 3:
                State();
                Expect(mixer.ClearFloat("Motor"));
                break;
            case 4:
                State();
                mixer.updateMode=AudioMixerUpdateMode.UnscaledTime;
                mixer.TransitionToSnapshots(new[]{indoors,silent},new[]{.75f,.25f},.05f);
                break;
            case 5:
                State();
                mixer.updateMode=AudioMixerUpdateMode.Normal;
                indoors.TransitionTo(.02f);
                break;
            case 6:
                State();
                var c=motor.gameObject.AddComponent<AudioSource>();
                Inspect(c);
                c.velocityUpdateMode=AudioVelocityUpdateMode.Dynamic;
                c.rolloffMode=AudioRolloffMode.Custom;
                c.dopplerLevel=7;c.spread=445;c.reverbZoneMix=2;c.spatialBlend=2;
                c.panStereo=-2;c.priority=500;c.minDistance=3;c.maxDistance=2;
                c.spatializePostEffects=true;c.bypassListenerEffects=true;
                c.bypassReverbZones=true;c.bypassEffects=true;
                Inspect(c);
                for(int i=0;i<4;i++){
                    var kind=(AudioSourceCurveType)i;
                    var curve=AnimationCurve.Linear(-.5f,1,3,.3f);
                    c.SetCustomCurve(kind,curve);
                    var copy=c.GetCustomCurve(kind);
                    copy.AddKey(.37f,.9f);
                    Expect(c.GetCustomCurve(kind).length==2);
                }
                Inspect(c);
                c.spread=90;c.spatialBlend=.75f;c.reverbZoneMix=.4f;
                var sibling=Instantiate(c);
                Expect(sibling!=c&&sibling.gameObject!=c.gameObject);
                Inspect(sibling);
                Destroy(sibling.gameObject);
                Destroy(c);
                break;
            case 7:
                pilot.velocityUpdateMode=AudioVelocityUpdateMode.Fixed;
                Read((int)pilot.velocityUpdateMode);
                pilot.velocityUpdateMode=AudioVelocityUpdateMode.Auto;
                motor.rolloffMode=AudioRolloffMode.Linear;
                motor.dopplerLevel=.25f;
                motor.loop=true;
                motor.volume=0;
                motor.clip=AudioClip.Create("Motor",48000,1,48000,false);
                motor.Play();
                break;
            case 8:
                Expect(motor.isPlaying);
                motor.Pause();
                Expect(!motor.isPlaying);
                motor.UnPause();
                Expect(motor.isPlaying);
                motor.Stop();
                Expect(!motor.isPlaying);
                motor.PlayOneShot(motor.clip,.35f);
                Expect(motor.isPlaying);
                break;
            case 9:
                motor.Stop();Expect(!motor.isPlaying);
                motor.outputAudioMixerGroup=mixer.FindMatchingGroups("Wind")[0];
                Expect(motor.outputAudioMixerGroup.audioMixer==mixer);
                motor.outputAudioMixerGroup=null;
                Expect(!motor.outputAudioMixerGroup);
                outdoors.TransitionTo(0);
                break;
            case 10:
                State();
                Inspect(motor);
                break;
        }
    }
    void Update(){
        if(complete||failure!=null)return;
        elapsed+=Time.unscaledDeltaTime;
        if(++delay<3||elapsed<.10f)return;
        delay=0;elapsed=0;
        try{
            Run();
            phaseChecks[phase]=checks;phaseValues[phase]=count;complete=++phase==11;
        }catch(Exception ex){failure=ex.ToString();Debug.LogError(failure);}
    }
}
