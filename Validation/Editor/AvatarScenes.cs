// Author independent tests from locally imported Humanoid Avatars. Copy
// transforms only. Source models, animations and setup stay in CompatLab.
using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEditor;
using UnityEditor.Animations;
using UnityEngine.SceneManagement;
using UnityEditor.SceneManagement;
using Object=UnityEngine.Object;

var original=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||original.isDirty||SceneManager.sceneCount!=1||
   Directory.GetParent(Application.dataPath).Name!="CompatLab")throw new Exception("Use a clean CompatLab.");
if(string.IsNullOrEmpty(original.path))original=EditorSceneManager.OpenScene("Assets/Scenes/SampleScene.unity");
const string folder="Assets/Compatibility";
var models=AssetDatabase.FindAssets("t:Model",new[]{"Assets/Plugins/RootMotion/Shared Demo Assets"})
    .Select(AssetDatabase.GUIDToAssetPath).OrderBy(x=>x,StringComparer.Ordinal).ToArray();
var clip=AssetDatabase.LoadAllAssetsAtPath(models.Single(p=>Path.GetFileNameWithoutExtension(p)=="Idles"))
    .OfType<AnimationClip>().Single(c=>c.name=="Idle"&&c.humanMotion);
if(!AssetDatabase.IsValidFolder(folder))AssetDatabase.CreateFolder("Assets","Compatibility");
var controllerPath=folder+"/Measure.controller";
var controller=AssetDatabase.LoadAssetAtPath<AnimatorController>(controllerPath);
if(!controller){
    controller=AnimatorController.CreateAnimatorControllerAtPath(controllerPath);
    var layers=controller.layers;
    layers[0].iKPass=true;
    var m=layers[0].stateMachine;
    var state=m.AddState("Measure");
    state.motion=clip;
    m.defaultState=state;
    controller.layers=layers;
    EditorUtility.SetDirty(controller);
    AssetDatabase.SaveAssets();
}
int made=0;
foreach(var key in new[]{"Dummy","Pilot","Teddy"}){
    string path=folder+"/Avatar"+key+".unity";
    if(AssetDatabase.LoadAssetAtPath<SceneAsset>(path))continue;
    var source=models.Where(p=>Path.GetFileNameWithoutExtension(p)==key).Select(AssetDatabase.LoadAssetAtPath<GameObject>)
        .Single(o=>o&&o.TryGetComponent<Animator>(out var a)&&a.isHuman);
    var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
    SceneManager.SetActiveScene(scene);
    try{
        var camera=new GameObject("Camera").AddComponent<Camera>();
        camera.tag="MainCamera";camera.transform.position=new Vector3(0,1,-3);
        var root=new GameObject("Client");
        void Copy(Transform src,Transform parent){
            foreach(Transform bone in src){
                var child=new GameObject(bone.name).transform;
                child.SetParent(parent,false);
                child.SetLocalPositionAndRotation(bone.localPosition,bone.localRotation);
                child.localScale=bone.localScale;
                Copy(bone,child);
            }
        }
        Copy(source.transform,root.transform);
        var player=root.AddComponent<Animator>();
        player.avatar=source.GetComponent<Animator>().avatar;
        player.cullingMode=AnimatorCullingMode.AlwaysAnimate;
        player.applyRootMotion=false;
        player.runtimeAnimatorController=controller;
        root.AddComponent<AvatarTrial>().player=player;
        foreach(var joint in new[]{HumanBodyBones.Head,HumanBodyBones.LeftHand,HumanBodyBones.RightHand,
            HumanBodyBones.LeftFoot,HumanBodyBones.RightFoot,HumanBodyBones.LeftLowerArm,HumanBodyBones.RightLowerArm,
            HumanBodyBones.LeftLowerLeg,HumanBodyBones.RightLowerLeg}){
            var dot=GameObject.CreatePrimitive(PrimitiveType.Sphere);
            Object.DestroyImmediate(dot.GetComponent<Collider>());
            dot.name=joint+" Marker";
            dot.transform.SetParent(player.GetBoneTransform(joint),false);
            dot.transform.localScale=Vector3.one*(.035f/Mathf.Max(.001f,Mathf.Abs(dot.transform.lossyScale.x)));
        }
        if(!EditorSceneManager.SaveScene(scene,path))throw new IOException("Could not save "+path);
        made++;
    }finally{
        SceneManager.SetActiveScene(original);
        EditorSceneManager.CloseScene(scene,true);
    }
}
return made;
