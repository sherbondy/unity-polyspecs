// Generate a silent test pattern outside the package. The published
// fixture contains only scene data, compiled C# and clip metadata.
using System;
using System.Linq;
using System.IO;
using Newtonsoft.Json;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Checks;
using PolySpecs.Editor;
using System.Reflection;

var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/video-"+Guid.NewGuid().ToString("N"));
var media="Assets/SilentTest-"+Guid.NewGuid().ToString("N")+".mp4";
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.video",includeAudio=false};
    var ffmpeg=Environment.GetEnvironmentVariable("POLYSPECS_FFMPEG")??"/opt/homebrew/bin/ffmpeg";
    var command=new System.Diagnostics.ProcessStartInfo(ffmpeg,
        "-nostdin -n -v error -f lavfi -i testsrc2=duration=3:size=176x96:rate=30 -an -c:v libx264 -pix_fmt yuv420p -movflags +faststart "+media)
        {UseShellExecute=false,CreateNoWindow=true};
    using(var process=System.Diagnostics.Process.Start(command)){
        if(!process.WaitForExit(30000)||process.ExitCode!=0)throw new IOException("Could not generate silent test pattern.");
    }
    AssetDatabase.ImportAsset(media,ImportAssetOptions.ForceSynchronousImport);
    var clip=AssetDatabase.LoadAssetAtPath<UnityEngine.Video.VideoClip>(media);
    if(!clip||clip.audioTrackCount!=0||clip.frameCount!=90)throw new InvalidDataException("Expected 90 frames without sound.");
    var panel=GameObject.CreatePrimitive(PrimitiveType.Quad);
    panel.name="Monitor";panel.transform.localScale=new Vector3(1.76f,.96f,1);
    var probe=panel.AddComponent<VideoProbe>();
    var video=panel.AddComponent<UnityEngine.Video.VideoPlayer>();
    video.playOnAwake=false;video.renderMode=UnityEngine.Video.VideoRenderMode.RenderTexture;
    video.audioOutputMode=UnityEngine.Video.VideoAudioOutputMode.None;video.clip=clip;
    probe.player=video;probe.surface=panel.GetComponent<MeshRenderer>();
    void Button(string name,UnityEngine.Events.UnityAction signal){
        var button=new GameObject(name,typeof(RectTransform)).AddComponent<UnityEngine.UI.Button>();
        UnityEditor.Events.UnityEventTools.AddPersistentListener(button.onClick,signal);
    }
    Button("Seek",probe.Seek);Button("Step",probe.Step);Button("Resume",probe.Resume);
    opts.extension=Path.GetFullPath("../Validation/Interop/VideoTrace.js");
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,failures=report.issues.Where(i=>i.severity=="error").ToArray()};
    File.WriteAllText("Builds/latest-video.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    if(File.Exists(media))AssetDatabase.DeleteAsset(media);
}
