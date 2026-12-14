using System;
using System.IO;
using UnityEditor;
using UnityEngine;
using UnityEngine.UI;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using Unity.QualitySettingsTools;
using PolySpecs.Editor;
using PolySpecs.Measurements;
using Gamekit3D;
using Gamekit3D.Cameras;
using Object=UnityEngine.Object;

var previous=SceneManager.GetActiveScene();
if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||
    Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Use a clean saved scene in SampleLab.");
if(QualitySettings.names.Length!=2||QualitySettings.GetQualityLevel()!=1)
    throw new InvalidOperationException("Use the URP starter project with Mobile and PC quality levels and PC active.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/Tiers-"+Guid.NewGuid().ToString("N"));
var rt=new RenderTexture(256,128,16,RenderTextureFormat.ARGB32);
var mat=new Material(Shader.Find("Universal Render Pipeline/Unlit"));
try{
    Camera View(string name,float depth)
    {
        var view=new GameObject(name).AddComponent<Camera>();
        view.orthographic=true;view.orthographicSize=1.5f;
        view.transform.position=Vector3.back*5;
        view.aspect=2;view.depth=depth;
        view.clearFlags=CameraClearFlags.SolidColor;view.backgroundColor=Color.black;
        view.allowHDR=false;view.allowMSAA=false;
        return view;
    }
    var cam=View("Main",0);cam.tag="MainCamera";cam.gameObject.AddComponent<PolySpecs.PolyScreen>().aspectRatio=2;
    cam.gameObject.AddComponent<CustomAxisSortCamera>();
    var other=View("Secondary",1);other.targetTexture=rt;
    var cube=GameObject.CreatePrimitive(PrimitiveType.Cube);
    cube.name="Detail";cube.layer=26;
    Object.DestroyImmediate(cube.GetComponent<BoxCollider>());
    mat.SetColor("_BaseColor",Color.green);cube.GetComponent<Renderer>().sharedMaterial=mat;
    var group=cube.AddComponent<LODGroup>();
    group.SetLODs(new[]{new LOD(.5f,new[]{cube.GetComponent<Renderer>()})});
    var probe=new GameObject("Probe").AddComponent<TierProbe>();
    var tuner=new GameObject("Tuner");tuner.SetActive(false);
    probe.choice=tuner.AddComponent<BoatAttack.LodTweaker>();
    probe.choice.enabled=false;tuner.SetActive(true);
    var canvas=new GameObject("Display",typeof(RectTransform),typeof(Canvas));
    canvas.GetComponent<Canvas>().renderMode=RenderMode.WorldSpace;
    canvas.GetComponent<RectTransform>().sizeDelta=new Vector2(600,300);
    canvas.transform.position=Vector3.back;
    canvas.transform.localScale=Vector3.one*.01f;
    var label=new GameObject("Bias",typeof(RectTransform),typeof(CanvasRenderer),typeof(Text));
    label.transform.SetParent(canvas.transform,false);
    var display=label.GetComponent<Text>();
    display.font=Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
    display.rectTransform.anchoredPosition=new Vector2(-150,70);
    display.text="LOD";
    probe.option=new GameObject("Options").AddComponent<MaxLodOption>();
    probe.option.displayText=display;
    var body=new GameObject("Body").AddComponent<Rigidbody2D>();
    body.gravityScale=0;body.position=Vector2.left;
    var centre=body.gameObject.AddComponent<CenterOfMass>();
    centre.LocalCenterOfMass=new Vector2(-.25f,.25f);
    var gating=new GameObject("Gate");gating.SetActive(false);
    var gate=gating.AddComponent<QualitySettingCheck>();
    gate.minimumQualitySettings=1;gate.targets=new MonoBehaviour[]{centre};gating.SetActive(true);
    var layers=probe.culling=cam.gameObject.AddComponent<LayerCullDistances>();
    LayerCullDistances.QualitySpecificSettings Setting(int level)
    {
        var value=new LayerCullDistances.QualitySpecificSettings{minimumQualitySetting=level,nearPlane=.1f,farPlane=40+level*40};
        value.distances[26]=level==0?3:24;
        return value;
    }
    layers.settings=new[]{Setting(0),Setting(1)};
    var city=probe.city=new GameObject("Block");
    new GameObject("Roof").transform.SetParent(city.transform,false);
    var activator=city.AddComponent<QualitySettingsObjectActivator>();
    using(var data=new SerializedObject(activator)){
        data.FindProperty("m_MinimalTargetQuality").intValue=1;
        data.FindProperty("m_CheckIntervalInFrames").intValue=1;
        data.ApplyModifiedPropertiesWithoutUndo();
    }
    var orbit=new GameObject("Orbit").AddComponent<TMPro.Examples.CameraController>();
    orbit.MovementSmoothing=false;orbit.FollowDistance=20;orbit.CameraTarget=cube.transform;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.tiers",includeAudio=false,
        drawGizmos=true,extension=Path.GetFullPath("Inputs/TiersTrace.js")};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText("Builds/latest-tiers.txt",dir);
    return new{dir,report.accepted,report.packageBytes,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    Object.DestroyImmediate(rt);Object.DestroyImmediate(mat);
}
