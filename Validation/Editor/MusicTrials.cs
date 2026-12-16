// Run in a private validation project with the three original Boat Attack
// audio files and their importer metadata, plus MusicTrace.js in AgentScripts.
// Write one mode (adaptive, balanced, compact or pcm) in Builds/audio-mode.txt.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using BuildOptions=PolySpecs.Editor.BuildOptions;

var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||EditorApplication.isCompiling||
    EditorUtility.scriptCompilationFailed||previous.isDirty||SceneManager.sceneCount!=1||
    string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Run in a clean batch project with a saved scene.");
var mode=File.ReadAllText("Builds/audio-mode.txt").Trim();
var paths=new[]{"Assets/Audio/Water/Jetty.wav","Assets/Audio/Water/ShoreWaves.aiff","Assets/Audio/Music/MainTrack.wav"};
var opts=new BuildOptions{packageId="dev.polyspecs.tests.audiosource",includeBuildScenes=false,includeAudio=true};
switch(mode){
    case "adaptive":break;
    case "balanced":opts.budgetBytes=3000000;break;
    case "compact":opts.audioEncoding=AudioEncoding.Compact;break;
    case "pcm":opts.audioEncoding=AudioEncoding.Pcm;paths=paths.Take(1).ToArray();break;
    default:throw new InvalidOperationException("Choose adaptive, balanced, compact or pcm");
}
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
var dir=Path.GetFullPath("Builds/Audio-"+Guid.NewGuid().ToString("N"));
SceneManager.SetActiveScene(scene);
opts.extension=Path.GetFullPath("AgentScripts/Playback-"+Guid.NewGuid().ToString("N")+".js");
try{
    var camera=new GameObject("Camera").AddComponent<Camera>();
    camera.tag="MainCamera";
    using var sha=SHA256.Create();
    var meta=new Dictionary<string,byte[]>();
    foreach(var key in paths){
        var clip=AssetDatabase.LoadAssetAtPath<AudioClip>(key);
        if(!clip)throw new FileNotFoundException(key);
        foreach(string path in new[]{key,key+".meta"})meta[path]=sha.ComputeHash(File.ReadAllBytes(path));
        var a=new GameObject(clip.name).AddComponent<AudioSource>();
        a.clip=clip;a.volume=0;a.playOnAwake=true;a.loop=true;
        // Force the PCM file through the same queues as the encoded variants.
        if(mode=="pcm")a.pitch=.875f;
    }
    File.WriteAllText(opts.extension,"var musicCount="+paths.Length+";\n"+File.ReadAllText("AgentScripts/MusicTrace.js"));
    var r=LensBuild.Build(dir,opts);
    if(meta.Any(p=>!p.Value.SequenceEqual(sha.ComputeHash(File.ReadAllBytes(p.Key)))))
        throw new InvalidDataException("Audio changed");
    if(!r.accepted||!r.signatureVerified)throw new InvalidDataException("Inspect "+Path.Combine(dir,"report.json"));
    File.WriteAllText("Builds/latest-play"+mode+".txt",dir);
    return new{r.signatureVerified,r.packageBytes,r.sizeChecks,r.objects,r.methods};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    if(File.Exists(opts.extension))File.Delete(opts.extension);
}
