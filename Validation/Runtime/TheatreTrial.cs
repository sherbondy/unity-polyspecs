using System;
using UnityEngine;
using UnityEngine.Audio;
using UnityEngine.Playables;
using UnityEngine.Timeline;

// A Timeline authored with two overlapping cues and an animated audio
// mixer. A second AudioSource takes the output part way through.
public sealed class TheatreTrial : HallTrial
{
    public PlayableDirector show;
    public TimelineAsset timeline;
    public AudioSource original,alternate;
    public AudioClip intro,verse;
    public AudioTrack music;
    public AudioPlayableAsset theme;
    PlayableGraph scratch;
    AudioPlayableOutput output;
    int step;

#if UNITY_EDITOR
    public override void Prepare(string assets,Camera camera){
        intro=SoundstageTrial.MakeTone(assets,"Intro",48000,330);
        verse=SoundstageTrial.MakeTone(assets,"Verse",24000,110);
        camera.gameObject.AddComponent<AudioListener>();
        original=gameObject.AddComponent<AudioSource>();original.playOnAwake=false;
        alternate=new GameObject("Balcony").AddComponent<AudioSource>();alternate.playOnAwake=false;
        timeline=ScriptableObject.CreateInstance<TimelineAsset>();
        UnityEditor.AssetDatabase.CreateAsset(timeline,assets+"/Show.playable");
        music=timeline.CreateTrack<AudioTrack>(null,"Music");
        var a=music.CreateClip(intro);
        a.start=.25;a.duration=1;a.clipIn=.125;a.timeScale=.75;
        a.easeInDuration=.125;a.blendOutDuration=.25;
        theme=(AudioPlayableAsset)a.asset;
        var b=music.CreateClip(verse);
        b.start=1;b.duration=1.5;b.timeScale=1.5;
        ((AudioPlayableAsset)b.asset).loop=true;
        b.blendInDuration=.25;b.easeOutDuration=.25;
        using(var track=new UnityEditor.SerializedObject(music)){
            track.FindProperty("m_TrackProperties.volume").floatValue=.6f;
            track.FindProperty("m_TrackProperties.stereoPan").floatValue=.25f;
            track.FindProperty("m_TrackProperties.spatialBlend").floatValue=.4f;
            track.ApplyModifiedPropertiesWithoutUndo();
        }
        using(var clip=new UnityEditor.SerializedObject(theme)){
            clip.FindProperty("m_ClipProperties.volume").floatValue=.75f;
            clip.ApplyModifiedPropertiesWithoutUndo();
        }
        music.CreateCurves("Mix");
        UnityEditor.AnimationUtility.SetEditorCurve(music.curves,
            UnityEditor.EditorCurveBinding.FloatCurve("",typeof(AudioTrack),"m_TrackProperties.volume"),
            AnimationCurve.Linear(.25f,.4f,1.25f,1));
        UnityEditor.EditorUtility.SetDirty(timeline);UnityEditor.EditorUtility.SetDirty(music);
        UnityEditor.AssetDatabase.SaveAssets();
        show=gameObject.AddComponent<PlayableDirector>();show.playOnAwake=false;
        show.playableAsset=timeline;show.timeUpdateMode=DirectorUpdateMode.Manual;
        show.SetGenericBinding(music,original);
    }
#endif
    void Inspect(){
        Check(timeline.GetOutputTrack(0)==music);
        Check(show.GetGenericBinding(music)==original);
        int outputs=0;
        foreach(var b in music.outputs){
            Check(b.outputTargetType==typeof(AudioSource)&&b.sourceObject==music);
            Check(b.streamName=="Music");outputs++;
        }
        Check(outputs==1&&theme.clip==intro&&!theme.loop);
        Add((float)theme.duration);Add((int)theme.clipCaps);
        Add((float)timeline.duration);Add((float)music.start);Add((float)music.end);
        scratch=PlayableGraph.Create("Audition");
        var p=theme.CreatePlayable(scratch,gameObject);
        Check(p.IsPlayableOfType<AudioClipPlayable>());
        Check(((AudioClipPlayable)p).GetClip()==intro);
        theme.clip=verse;theme.loop=true;
        Add((float)theme.duration);Add((int)theme.clipCaps);
        Check(((AudioClipPlayable)p).GetClip()==intro);
        var q=(AudioClipPlayable)theme.CreatePlayable(scratch,gameObject);
        Check(q.GetClip()==verse&&q.GetLooped());
        theme.clip=null;Check(!theme.CreatePlayable(scratch,gameObject).IsValid());
        theme.clip=intro;theme.loop=false;
        scratch.Destroy();
        show.Play();
        var graph=show.playableGraph;
        Check(graph.IsValid()&&graph.GetOutputCountByType<AudioPlayableOutput>()==1);
        output=(AudioPlayableOutput)graph.GetOutputByType<AudioPlayableOutput>(0);
        Check(output.GetTarget()==original);
    }
    void Evaluate(double t){
        show.time=t;show.Evaluate();
        Check(Math.Abs(show.time-t)<.0001);
        Check(output.IsOutputValid());
        Add((float)show.time);Add(output.GetTarget()==alternate);
        int count=0;
        foreach(var c in music.GetClips()){
            Add((float)c.ToLocalTime(t));Add(c.EvaluateMixIn(t));Add(c.EvaluateMixOut(t));
            Add((float)c.clipIn);Add((float)c.timeScale);Add((float)c.duration);
            var item=(AudioPlayableAsset)c.asset;
            Check(item.clip!=null);
            Check(c.animationClip==null);
            count++;
        }
        Check(count==2);
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            if(step==0)Inspect();
            else if(step<=20){
                if(step==9){show.SetGenericBinding(music,alternate);show.RebindPlayableGraphOutputs();Check(output.GetTarget()==alternate);}
                Evaluate((step-1)*.125);
            }else if(step==21){show.Pause();show.Resume();Evaluate(.3125);}
            else if(step==22){show.Stop();Check(!show.playableGraph.IsValid());}
            else{
                Check(music.CreateClip(null)==null);
                var extra=music.CreateClip(verse);
                Check(extra.displayName==verse.name&&((AudioPlayableAsset)extra.asset).clip==verse);
                Add((float)extra.start);Add((float)extra.duration);Add((float)music.end);
                Finish();return;
            }
            step++;Mark();
        }catch(Exception ex){Fail(ex);}
    }
    void OnDestroy(){if(scratch.IsValid())scratch.Destroy();}
}
