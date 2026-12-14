using System;
using System.IO;
using System.Linq;
using System.Reflection;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Audio;
using UnityEngine.SceneManagement;
using Newtonsoft.Json;
using PolySpecs.Editor;
using Object=UnityEngine.Object;

var active=SceneManager.GetActiveScene();
if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||Application.isPlaying||
    active.isDirty||string.IsNullOrEmpty(active.path)||SceneManager.sceneCount!=1)
    throw new InvalidOperationException("Use a clean, saved scene in a private SampleLab project.");
string id=Guid.NewGuid().ToString("N");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/Cue-"+id);
var mixFile="Assets/CueLab/Blank-"+id+".mixer";
var a=AudioClip.Create("Long",96000,2,48000,false);
var b=AudioClip.Create("Short",12000,1,24000,false);
try{
    var mixerType=AppDomain.CurrentDomain.GetAssemblies().Select(asm=>asm.GetType("UnityEditor.Audio.AudioMixerController"))
        .First(t=>t!=null);
    var factory=mixerType.GetMethod("CreateMixerControllerAtPath",BindingFlags.Static|BindingFlags.NonPublic|BindingFlags.Public);
    if(File.Exists(mixFile))throw new IOException("New mixer path expected");
    var mixer=(AudioMixer)factory.Invoke(null,new object[]{mixFile});
    var master=mixer.FindMatchingGroups("Master").Single();
    var camera=new GameObject("Camera").AddComponent<Camera>();
    camera.tag="MainCamera";
    var obj=new GameObject("Cues");
    var trial=obj.AddComponent<CueTrial>();
    trial.first=obj.AddComponent<AudioSource>();
    trial.second=obj.AddComponent<AudioSource>();
    trial.first.playOnAwake=trial.second.playOnAwake=false;
    trial.first.clip=trial.longClip=a;
    trial.second.clip=trial.shortClip=b;
    trial.first.volume=.75f;
    trial.first.priority=68;
    trial.second.minDistance=.25f;
    trial.second.maxDistance=12;
    trial.second.spatialBlend=1;
    trial.second.ignoreListenerPause=true;
    trial.mixer=mixer;
    trial.first.outputAudioMixerGroup=trial.master=master;
    AudioSource Source(string name, AudioClip clip)
    {
        var s=new GameObject(name).AddComponent<AudioSource>();
        s.playOnAwake=false;
        s.clip=clip;
        return s;
    }
    var emit=Source("Room",null);
    var emitter=trial.emitter=emit.gameObject.AddComponent<AudioEmitter>();
    emitter.EmitterAudioSource=emit;
    emitter.AudioMixerGroup=master;
    emitter.AudioContent=a;
    emitter.Volume=.5f;emitter.LoopAudioClip=true;
    emitter.TriggerSampleCountMinMax=Vector2.one;
    emitter.MinMaxPitch=Vector2.one;
    emitter.MinMaxDelayBetweenEmitterReset=Vector2.one*10;
    emitter.MinMaxDelayBetweenSampleTrigger=Vector2.one;
    var bulb=trial.bulb=Source("Lamp",a);
    var light=trial.lightSwitch=Source("Switch",null).gameObject.AddComponent<LightSwitchAudio>();
    light.LightSwitchOnOffAudioRandomContainer=b;
    light.LightBulbVolume=.25f;light.LightSwitchVolume=.75f;
    light.LightGameObject=bulb.gameObject;
    trial.timer=Source("Timer",a).gameObject.AddComponent<CountdownSound>();
    trial.timer.gameObject.SetActive(false);
    var bank=trial.bank=Source("Bank",null).gameObject.AddComponent<Gamekit3D.RandomAudioPlayer>();
    bank.defaultBank.clips=new[]{a};
    bank.overrides=Array.Empty<Gamekit3D.RandomAudioPlayer.MaterialAudioOverride>();
    bank.randomizePitch=false;
    bank.playDelay=.2f;
    var readings=trial.Read();
    var reference=new {readings};
    var trace=Path.GetFullPath("Builds/CueTrace.js");
    var js=File.ReadAllText("Inputs/CueTrace.js");
    var results=new System.Collections.Generic.List<object>();
    foreach(bool media in new[]{true,false}){
        var label=media?"cues":"muted";
        var folder=dir+"/"+label;
        File.WriteAllText(trace,"const cueReference="+JsonConvert.SerializeObject(new{readings,media})+";\n"+js);
        var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests."+label,includeAudio=media,extension=trace};
        var report=LensBuild.Build(folder,options);
        if(!report.accepted||!report.signatureVerified)return new{folder,readings,report.Failed,report.issues};
        var wavs=Directory.GetFiles(Path.Combine(folder,"Project","Assets"),"*.wav",SearchOption.AllDirectories);
        if(wavs.Length!=(media?2:0)||wavs.Any(file=>File.ReadAllBytes(file).Skip(44).Any(sample=>sample!=0)))
            throw new InvalidDataException("Expected only known silence or no audio files.");
        if(report.issues.Any(i=>i.code!="PS152"&&i.code!="PS196"))throw new InvalidOperationException(JsonConvert.SerializeObject(report.issues));
        File.WriteAllText(folder+"/reference.json",JsonConvert.SerializeObject(new{readings,media}));
        File.WriteAllText("Builds/latest-"+label+".txt",folder);
        results.Add(new{label,report.packageBytes,report.methods,clips=wavs.Length});
    }
    return new{dir,accepted=true,reference,results};
}finally{
    SceneManager.SetActiveScene(active);
    EditorSceneManager.CloseScene(scene,true);
    Object.DestroyImmediate(a);
    Object.DestroyImmediate(b);
    if(File.Exists(mixFile))AssetDatabase.DeleteAsset(mixFile);
}
