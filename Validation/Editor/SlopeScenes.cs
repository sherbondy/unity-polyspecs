using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEditor;
using UnityEngine.SceneManagement;
using UnityEditor.SceneManagement;
using UnityEditor.Animations;
using Object=UnityEngine.Object;
var original=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||original.isDirty||SceneManager.sceneCount!=1||
   Directory.GetParent(Application.dataPath).Name!="CompatLab")throw new Exception("Use a clean CompatLab.");
const string folder="Assets/Compatibility/";
var controllerPath=folder+"Incline.controller";
var controller=AssetDatabase.LoadAssetAtPath<AnimatorController>(controllerPath);
if(!controller){
    var models=AssetDatabase.FindAssets("t:Model",new[]{"Assets/Plugins/RootMotion/Shared Demo Assets"})
        .Select(AssetDatabase.GUIDToAssetPath).OrderBy(p=>p,StringComparer.Ordinal).ToArray();
    var clips=models.SelectMany(AssetDatabase.LoadAllAssetsAtPath).OfType<AnimationClip>()
        .Where(c=>c.humanMotion).ToArray();
    var idle=clips.First(c=>c.name=="Idle"&&Path.GetFileNameWithoutExtension(AssetDatabase.GetAssetPath(c))=="Idles");
    var stride=clips.First(c=>c.name=="Walk 2");
    controller=AnimatorController.CreateAnimatorControllerAtPath(controllerPath);
    var machine=controller.layers[0].stateMachine;
    var a=machine.AddState("Idle");
    var b=machine.AddState("Stride");
    a.motion=idle;b.motion=stride;a.iKOnFeet=b.iKOnFeet=true;machine.defaultState=a;
    EditorUtility.SetDirty(controller);AssetDatabase.SaveAssets();
}
int created=0;
foreach(var key in new[]{"Dummy","Pilot","Teddy"}){
    var target=folder+"Slope"+key+".unity";
    if(File.Exists(target))continue;
    var source=EditorSceneManager.OpenScene(folder+"Avatar"+key+".unity",OpenSceneMode.Additive);
    var test=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
    try{
        SceneManager.SetActiveScene(test);
        var root=Object.Instantiate(source.GetRootGameObjects().Single(t=>t.name=="Client"));
        SceneManager.MoveGameObjectToScene(root,test);
        root.name="Client";
        Object.DestroyImmediate(root.GetComponent<AvatarTrial>());
        var player=root.GetComponent<Animator>();
        player.runtimeAnimatorController=controller;
        root.AddComponent<SlopeTrial>().player=player;
        var camera=new GameObject("Camera").AddComponent<Camera>();
        camera.tag="MainCamera";
        camera.transform.position=new Vector3(0,1,-2);
        if(!EditorSceneManager.SaveScene(test,target))throw new IOException("Cannot save "+target);
        created++;
    }finally{
        SceneManager.SetActiveScene(original);
        EditorSceneManager.CloseScene(test,true);
        EditorSceneManager.CloseScene(source,true);
    }
}
return created;
