// Private local probe. Keep the original contact callbacks of one imported
// bush and pass a small kinematic contact through it. Omit all audio payloads.
using System;
using System.Linq;
using System.IO;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using HappyHarvest;
using Object=UnityEngine.Object;

var orig=SceneManager.GetActiveScene();
if(orig.isDirty||Application.isPlaying||SceneManager.sceneCount!=1||EditorUtility.scriptCompilationFailed)
    throw new InvalidOperationException("Use one clean scene in the disposable project.");
var path=orig.path;
try{
    var farm=EditorSceneManager.OpenScene(EditorBuildSettings.scenes.First(x=>x.path.EndsWith("Farm_Outdoor.unity")).path);
    var bush=farm.GetRootGameObjects().SelectMany(o=>o.GetComponentsInChildren<TriggerEvent>(true))
        .First(x=>x.GetComponentInChildren<ParticleSystem>(true));
    var test=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
    SceneManager.SetActiveScene(test);
    var clip=new AnimationClip{legacy=true,wrapMode=WrapMode.Loop,name="Pass"};
    try{
        var camera=new GameObject("Camera").AddComponent<Camera>();
        camera.tag="MainCamera";camera.transform.position=Vector3.back*5;camera.fieldOfView=38;
        var root=Object.Instantiate(bush.gameObject);
        if(root.scene!=test)SceneManager.MoveGameObjectToScene(root,test);
        // The original ShadowInstance registers with a scene-wide singleton.
        // Exclude only this registration in the isolated, manager-free probe.
        foreach(var shadow in root.GetComponentsInChildren<ShadowInstance>(true))Object.DestroyImmediate(shadow);
        root.name="Contact";
        root.transform.position=Vector3.zero;
        root.SetActive(true);
        var trigger=root.GetComponent<CircleCollider2D>();
        var reach=trigger.radius*Mathf.Abs(root.transform.lossyScale.x)+.72f;
        var center=root.transform.TransformPoint(trigger.offset);
        var mover=new GameObject("Sweep",typeof(CircleCollider2D),typeof(Rigidbody2D),typeof(Animation));
        mover.transform.position=new Vector3(center.x-reach,center.y,0);
        mover.layer=LayerMask.NameToLayer("Player")<0?0:LayerMask.NameToLayer("Player");
        mover.GetComponent<CircleCollider2D>().radius=.06f;
        mover.GetComponent<Rigidbody2D>().bodyType=RigidbodyType2D.Kinematic;
        clip.SetCurve("",typeof(Transform),"localPosition.x",AnimationCurve.Linear(0,center.x-reach,1.6f,center.x+reach));
        var animation=mover.GetComponent<Animation>();
        animation.AddClip(clip,clip.name);
        animation.clip=clip;animation.playAutomatically=true;
        var dir=Path.GetFullPath("Builds/Bush-"+Guid.NewGuid().ToString("N"));
        var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.bush",includeAudio=false,textureLimit=512};
        var ext="AgentScripts/HarvestTrace.js";
        if(File.Exists(ext))opts.extension=Path.GetFullPath(ext);
        var r=LensBuild.Build(dir,opts);
        if(r.accepted)File.WriteAllText("Builds/latest-bush.txt",dir);
        return new{dir,r.accepted,r.objects,r.triangles,r.methods,r.packageBytes,
            errors=r.issues.Where(i=>i.severity=="error").Select(i=>i.message).Take(8).ToArray(),
            warnings=r.issues.Where(i=>i.severity=="warning").Select(i=>i.message).Distinct().Take(5).ToArray()};
    }finally{
        SceneManager.SetActiveScene(farm);EditorSceneManager.CloseScene(test,true);
        Object.DestroyImmediate(clip);
    }
}finally{
    if(!string.IsNullOrEmpty(path))EditorSceneManager.OpenScene(path);
    else EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
}
