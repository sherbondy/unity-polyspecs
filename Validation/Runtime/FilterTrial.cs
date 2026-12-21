using System;
using UnityEngine;

// Use a silent generator so the host can request real output buffers
// without playing a tone or storing audio in the comparison.
public sealed class FilterTrial : MonoBehaviour
{
    public AudioSource speaker;
    public AudioLowPassFilter low;
    public AudioEchoFilter echo;
    public AudioReverbFilter room;
    public AudioReverbZone zone;
    AudioHighPassFilter high;
    AudioChorusFilter chorus;
    AudioDistortionFilter drive;
    public int count,phase,checks;
    public float[] samples=new float[3072];
    public int[] phaseChecks=new int[32],phaseValues=new int[32];
    public bool complete;
    [NonSerialized] public string failure;
    int delay;
    volatile int received;
    void OnAudioFilterRead(float[] data,int channels){
        if(channels<=0||data.Length<channels||data.Length%channels!=0){received=-1;return;}
        if(received==0&&data[0]==0&&data[data.Length-1]==0)received=1;
    }
    void Read(float value){samples[count++]=value;}
    void Expect(bool ok){
        if(!ok)throw new Exception("Filter check "+checks+" at "+phase);
        checks++;
    }
    void Cut(AudioLowPassFilter f){
        Read(f.cutoffFrequency);Read(f.lowpassResonanceQ);
        var c=f.customCutoffCurve;
        Expect(c!=null&&c.length>0);
        Read((int)c.preWrapMode);Read((int)c.postWrapMode);
        Read(c.length);
        foreach(var k in c.keys){Read(k.time);Read(k.value);Read(k.inTangent);Read(k.outTangent);}
    }
    void Signal(){
        Cut(low);
        Read(high.cutoffFrequency);Read(high.highpassResonanceQ);
        Read(echo.delay);Read(echo.dryMix);Read(echo.wetMix);Read(echo.decayRatio);
        Read(chorus.dryMix);Read(chorus.wetMix1);Read(chorus.wetMix2);Read(chorus.wetMix3);
        Read(chorus.delay);Read(chorus.rate);Read(chorus.depth);
        Read(drive.distortionLevel);
    }
    void Space(){
        Read((int)room.reverbPreset);Read(room.dryLevel);Read(room.room);Read(room.roomHF);Read(room.roomLF);
        Read(room.reflectionsLevel);Read(room.reflectionsDelay);Read(room.reverbLevel);Read(room.reverbDelay);
        Read(room.hfReference);Read(room.lfReference);Read(room.decayTime);Read(room.decayHFRatio);
        Read(room.diffusion);Read(room.density);
        Read((int)zone.reverbPreset);Read(zone.room);Read(zone.roomHF);Read(zone.roomLF);
        Read(zone.reflections);Read(zone.reflectionsDelay);Read(zone.reverb);Read(zone.reverbDelay);
        Read(zone.HFReference);Read(zone.LFReference);Read(zone.decayTime);Read(zone.decayHFRatio);
        Read(zone.diffusion);Read(zone.density);Read(zone.minDistance);Read(zone.maxDistance);
    }
    void Run(){
        switch(phase){
            case 0:
                Expect(GetComponent<AudioSource>()==speaker);
                Expect(GetComponent<AudioEchoFilter>()==echo);
                Expect(GetComponent<AudioLowPassFilter>()==low);
                Expect(GetComponent<AudioReverbFilter>()==room);
                Expect(zone.gameObject!=gameObject);
                high=gameObject.AddComponent<AudioHighPassFilter>();
                chorus=gameObject.AddComponent<AudioChorusFilter>();
                drive=gameObject.AddComponent<AudioDistortionFilter>();
                Expect(high.enabled&&chorus.enabled&&drive.enabled);
                Signal();Space();
                break;
            case 1:
                low.cutoffFrequency=4543;low.lowpassResonanceQ=1.8f;
                high.cutoffFrequency=374;high.highpassResonanceQ=3;
                echo.delay=42.75f;echo.dryMix=.82f;echo.wetMix=.3f;echo.decayRatio=.67f;
                chorus.delay=23;chorus.rate=1.5f;chorus.depth=.43f;
                chorus.dryMix=.27f;chorus.wetMix1=.15f;chorus.wetMix2=.28f;chorus.wetMix3=.9f;
                drive.distortionLevel=.42f;
                Signal();
                break;
            case 2:
                low.customCutoffCurve=AnimationCurve.Linear(0,.2f,1,.9f);
                Cut(low);
                var custom=low.customCutoffCurve;
                custom.AddKey(.75f,.5f);
                Expect(low.customCutoffCurve.length==2);
                low.customCutoffCurve=custom;
                Cut(low);
                low.customCutoffCurve=new AnimationCurve(new Keyframe(0,.4f));
                Cut(low);
                low.cutoffFrequency=3000;
                Cut(low);
                high.enabled=false;
                Expect(!high.isActiveAndEnabled);
                break;
            case 3:
                for(int i=0;i<=(int)AudioReverbPreset.User;i++){
                    var preset=(AudioReverbPreset)i;
                    room.reverbPreset=preset;zone.reverbPreset=preset;
                    Expect(room.reverbPreset==preset);
                    Expect(zone.reverbPreset==preset);
                    Space();
                }
                break;
            case 4:
                zone.minDistance=2;zone.maxDistance=16;
                zone.room=-667;zone.roomHF=-300;zone.roomLF=-100;zone.HFReference=6100;zone.LFReference=120;
                zone.decayTime=2;zone.decayHFRatio=.5f;zone.diffusion=85;zone.density=74;
                zone.reflections=-331;zone.reflectionsDelay=.05f;zone.reverb=-544;zone.reverbDelay=.06f;
                room.dryLevel=-946;room.room=-900;room.roomHF=-665;room.roomLF=-120;room.hfReference=5700;room.lfReference=125;
                room.decayTime=3.5f;room.decayHFRatio=.7f;room.diffusion=47;room.density=17;
                room.reflectionsLevel=-111;room.reflectionsDelay=.02f;room.reverbLevel=-53;room.reverbDelay=.01f;
                Space();
                room.reverbPreset=AudioReverbPreset.Hallway;
                zone.reverbPreset=AudioReverbPreset.Hallway;
                room.room=-333;zone.room=-444;
                Space();
                Expect(high&&!high.enabled);
                high.enabled=true;
                break;
            case 5:
                var copy=Instantiate(gameObject);
                copy.GetComponent<FilterTrial>().enabled=false;
                var clone=copy.GetComponent<AudioEchoFilter>();
                Expect(clone&&clone!=echo&&clone.delay==echo.delay);
                clone.delay=65;
                Expect(clone.delay!=echo.delay);
                Cut(copy.GetComponent<AudioLowPassFilter>());
                Destroy(copy);
                Destroy(drive);
                break;
            case 6:
                Expect(!drive&&GetComponent<AudioDistortionFilter>()==null);
                Expect(!speaker.isPlaying&&!speaker.clip);
                speaker.Play();
                break;
            case 7:
                Expect(received==1);
                Expect(!speaker.clip);
                speaker.Stop();
                Expect(!speaker.isPlaying);
                Read(received);
                break;
        }
    }
    void Update(){
        if(complete||failure!=null||++delay<4)return;
        if(phase==7&&received==0&&delay<75)return;
        delay=0;
        try{
            Run();
            phaseChecks[phase]=checks;phaseValues[phase]=count;complete=++phase==8;
        }catch(Exception ex){failure=ex.ToString();Debug.LogError(failure);}
    }
}
