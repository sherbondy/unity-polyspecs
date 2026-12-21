using System;
using UnityEngine;
using UnityEngine.Audio;
using UnityEngine.Playables;

// Route two short cues through a manual crossfade. Retarget the output
// while changing the delay, loop and playback speed of just one input.
public sealed class SoundstageTrial : HallTrial
{
    public AudioSource stage,monitor;
    public AudioClip first,second;
    PlayableGraph graph;
    AudioClipPlayable lead,bed;
    AudioPlayableOutput output;
    AudioMixerPlayable mixer;
    int step;
#if UNITY_EDITOR
    public static AudioClip MakeTone(string assets,string name,int frames,double frequency){
        const int hz=48000;
        string path=assets+"/"+name+".wav";
        using(var f=new System.IO.BinaryWriter(System.IO.File.Create(path))){
            void Chunk(string s)=>f.Write(System.Text.Encoding.ASCII.GetBytes(s));
            Chunk("RIFF");f.Write(36+frames*2);Chunk("WAVE");Chunk("fmt ");f.Write(16);
            f.Write((short)1);f.Write((short)1);f.Write(hz);f.Write(2*hz);f.Write((short)2);f.Write((short)16);
            Chunk("data");f.Write(frames*2);
            for(int i=0;i<frames;i++){
                double ramp=Math.Min(1,Math.Min(i,frames-1-i)/600.0);
                f.Write((short)(Math.Sin(2*Math.PI*frequency*i/hz)*ramp*600));
            }
        }
        UnityEditor.AssetDatabase.ImportAsset(path,UnityEditor.ImportAssetOptions.ForceSynchronousImport);
        return UnityEditor.AssetDatabase.LoadAssetAtPath<AudioClip>(path);
    }
    public override void Prepare(string assets,Camera camera){
        first=MakeTone(assets,"Lead",72000,440);
        second=MakeTone(assets,"Bed",36000,220);
        stage=gameObject.AddComponent<AudioSource>();stage.playOnAwake=false;
        monitor=new GameObject("Monitor").AddComponent<AudioSource>();monitor.playOnAwake=false;
        camera.gameObject.AddComponent<AudioListener>();
    }
#endif
    void Open(){
        graph=PlayableGraph.Create("Stage");
        graph.SetTimeUpdateMode(DirectorUpdateMode.Manual);
        lead=AudioClipPlayable.Create(graph,first,false);
        bed=AudioClipPlayable.Create(graph,second,true);
        mixer=AudioMixerPlayable.Create(graph,2,true);
        output=AudioPlayableOutput.Create(graph,"Mix",stage);
        Check(graph.Connect(lead,0,mixer,0));Check(graph.Connect(bed,0,mixer,1));
        mixer.SetInputWeight(0,.75f);mixer.SetInputWeight(1,.25f);
        output.SetSourcePlayable(mixer);
        var binding=AudioPlayableBinding.Create("Mix",stage);
        Check(binding.sourceObject==stage&&binding.streamName=="Mix"&&binding.outputTargetType==typeof(AudioSource));
        Check(graph.GetOutputCountByType<AudioPlayableOutput>()==1);
        Check(output.GetEvaluateOnSeek()&&output.GetTarget()==stage);
        Check(!AudioPlayableOutput.Null.IsOutputValid());
        Check(output.GetHandle()!=PlayableOutputHandle.Null);
        Check(lead.GetHandle()!=PlayableHandle.Null&&mixer.GetHandle()!=PlayableHandle.Null);
        Check(!lead.GetLooped()&&bed.GetLooped()&&bed.GetClip()==second&&lead.GetClip()==first);
        Playable p=lead;
        Playable m=mixer;
        PlayableOutput o=output;
        Check(((AudioClipPlayable)p).Equals(lead)&&((AudioMixerPlayable)m).Equals(mixer));
        Check(((AudioPlayableOutput)o).GetTarget()==stage);
        Check(p.IsPlayableOfType<AudioClipPlayable>()&&m.GetPlayableType()==typeof(AudioMixerPlayable));
        Check(o.GetPlayableOutputType()==typeof(AudioPlayableOutput));
        Add(lead.CanChangeInputs());Add(lead.CanSetWeights());
        Add(mixer.CanChangeInputs());Add(mixer.CanSetWeights());
        Add((float)bed.GetDuration());
        graph.Play();
    }
    void Sample(){
        Check(mixer.GetInput(0).IsValid()&&mixer.GetInput(1).IsValid());
        Check(output.GetSourcePlayable().IsPlayableOfType<AudioMixerPlayable>());
        Check(lead.GetClip()!=null);
        Add((float)lead.GetTime());Add((float)lead.GetPreviousTime());
        Add((float)lead.GetStartDelay());Add((float)lead.GetPauseDelay());
        Add(lead.GetDuration()>9999?-1f:(float)lead.GetDuration());
        Add((int)lead.GetPlayState());Add(lead.IsDone());
        Add((float)mixer.GetTime());Add(mixer.GetInputWeight(0));Add(mixer.GetInputWeight(1));
        Add(output.GetWeight());Add(output.GetEvaluateOnSeek());Add(output.GetTarget()==monitor);
        Add(lead.GetLooped());Add((float)lead.GetSpeed());Add(lead.GetClip()==second);
        Mark();
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            if(step==0)Open();
            else if(step==1)graph.Evaluate(.25f);
            else if(step==2){
                lead.SetLooped(true);lead.SetClip(second);
                lead.Seek(.125,.25,.5);
                output.SetTarget(monitor);output.SetWeight(.8f);
                Check(output.GetTarget()==monitor&&lead.GetLooped()&&lead.GetClip()==second);
            }else if(step<=9){
                mixer.SetInputWeight(0,(step-2)/8f);mixer.SetInputWeight(1,(10-step)/8f);
                graph.Evaluate(.125f);
            }else if(step==10){
                output.SetEvaluateOnSeek(false);
                lead.SetSpeed(2);lead.SetLooped(false);lead.SetClip(first);
                lead.Seek(.375,.25,.5);lead.SetDone(false);
                Check(!output.GetEvaluateOnSeek());
            }else if(step<=14)graph.Evaluate(.125f);
            else if(step==15){
                lead.SetSpeed(1);lead.Seek(.1,.3);lead.SetDone(false);
                output.SetTarget(stage);output.SetEvaluateOnSeek(true);graph.Evaluate(.1f);
                Check(output.GetTarget()==stage&&lead.GetPlayState()==PlayState.Playing);
            }else if(step==16){
                graph.Evaluate(.5f);lead.SetClip(null);
                Check(!lead.GetClip());Add(lead.IsChannelPlaying());
                lead.SetClip(first);lead.Pause();graph.Stop();
                Check(!graph.IsPlaying());
            }else{
                graph.Destroy();Check(!graph.IsValid());Finish();return;
            }
            Sample();step++;
        }catch(Exception ex){Fail(ex);}
    }
    void OnDestroy(){if(graph.IsValid())graph.Destroy();}
}
