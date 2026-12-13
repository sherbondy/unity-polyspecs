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
using UnityEngine.UIElements;
using System.Collections.Generic;
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/panels-"+Guid.NewGuid().ToString("N"));
var panels=new List<PanelSettings>();
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.panels",includeAudio=false};
    var asset=AssetDatabase.LoadAssetAtPath<VisualTreeAsset>("Assets/BridgeChecks/Runtime/Toolkit.uxml");
    if(!asset)throw new Exception("Missing Toolkit.uxml");
    var origin=new GameObject("Panel stand").transform;
    origin.localRotation=Quaternion.Euler(3,4,0);
    var manager=new GameObject("Panel routing").AddComponent(typeof(UIDocument).Assembly.GetType("UnityEngine.UIElements.PanelInputConfiguration"));
    using(var so=new SerializedObject(manager)){
        var routing=so.FindProperty("m_Settings");
        routing.FindPropertyRelative("m_ProcessWorldSpaceInput").boolValue=true;
        routing.FindPropertyRelative("m_InteractionLayers").intValue=1<<5;
        routing.FindPropertyRelative("m_MaxInteractionDistance").floatValue=3.5f;
        so.ApplyModifiedPropertiesWithoutUndo();
    }
    var samples=new List<object>();
    for(int i=0;i<2;i++){
        var settings=ScriptableObject.CreateInstance<PanelSettings>();
        panels.Add(settings);
        using(var so=new SerializedObject(settings)){
            so.FindProperty("m_RenderMode").intValue=1;
            so.FindProperty("m_PixelsPerUnit").floatValue=100;
            so.ApplyModifiedPropertiesWithoutUndo();
        }
        var host=new GameObject(i==0?"West":"East");host.SetActive(false);
        host.layer=5;host.transform.SetParent(origin,false);
        host.transform.localScale=Vector3.one*.045f;
        host.transform.localPosition=i==0?new Vector3(-.47f,.12f,0):new Vector3(.255f,0,0);
        host.transform.localRotation=Quaternion.Euler(0,i==0?-14:9,0);
        var doc=host.AddComponent<UIDocument>();
        using(var so=new SerializedObject(doc)){
            so.FindProperty("m_WorldSpaceSizeMode").intValue=1;
            so.FindProperty("m_WorldSpaceWidth").floatValue=i==0?960:1050;
            so.FindProperty("m_WorldSpaceHeight").floatValue=i==0?540:560;
            so.FindProperty("m_Pivot").intValue=i==0?1:0;
            so.ApplyModifiedPropertiesWithoutUndo();
        }
        doc.panelSettings=settings;doc.visualTreeAsset=asset;
        host.AddComponent<ToolkitProbe>();host.SetActive(true);
        var root=doc.rootVisualElement;
        var flags=BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance;
        root.panel.GetType().GetMethod("ValidateLayout",flags).Invoke(root.panel,null);
        var p=root.Q<Button>("Cast").worldBound.center;
        var size=doc.worldSpaceSize;
        var off=i==0?Vector2.zero:size*.5f;
        var pos=host.transform.TransformPoint(new Vector3((p.x-off.x)*.01f,(off.y-p.y)*.01f,0));
        samples.Add(new{name=host.name,layout=new[]{root.layout.width,root.layout.height},cast=new[]{pos.x,pos.y,pos.z}});
    }
    opts.extension=Path.GetFullPath("../Validation/Interop/PanelTrace.js");
    var report=LensBuild.Build(dir,opts);
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(samples));
    File.WriteAllText("Builds/latest-panels.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    foreach(var panel in panels)UnityEngine.Object.DestroyImmediate(panel);
}
