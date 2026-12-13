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
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.AffordanceSystem.State;
using UnityEngine.XR.Interaction.Toolkit.AffordanceSystem.Theme;
using UnityEngine.XR.Interaction.Toolkit.AffordanceSystem.Theme.Primitives;
using UnityEngine.XR.Interaction.Toolkit.AffordanceSystem.Receiver.Rendering;
using UnityEngine.XR.Interaction.Toolkit.AffordanceSystem.Receiver.Transformation;
using UnityEngine.XR.Interaction.Toolkit.AffordanceSystem.Rendering;
#pragma warning disable CS0618
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/responses-"+Guid.NewGuid().ToString("N"));

try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.responses",includeAudio=false};
    var manager=new GameObject("Manager").AddComponent<XRInteractionManager>();
    var ray=new GameObject("Right").AddComponent<XRRayInteractor>();
    ray.handedness=InteractorHandedness.Right;ray.maxRaycastDistance=10;
    var cube=GameObject.CreatePrimitive(PrimitiveType.Cube);
    cube.name="Press";cube.transform.localScale=Vector3.one*.36f;
    var driver=cube.AddComponent<XRSimpleInteractable>();
    var other=GameObject.CreatePrimitive(PrimitiveType.Sphere);
    other.name="Alternative";other.transform.localScale=Vector3.one*.36f;
    other.transform.position=Vector3.right*.6f;
    var alternate=other.AddComponent<XRSimpleInteractable>();
    var probe=cube.AddComponent<ResponseProbe>();
    probe.other=alternate;
    var target=probe.source=cube.AddComponent<XRInteractableAffordanceStateProvider>();
    target.interactableSource=driver;
    target.transitionDuration=.06f;
    var pointer=probe.pointer=ray.gameObject.AddComponent<XRInteractorAffordanceStateProvider>();
    pointer.interactorSource=ray;
    var block=cube.AddComponent<MaterialPropertyBlockHelper>();
    block.rendererTarget=cube.GetComponent<MeshRenderer>();
    var tint=cube.AddComponent<ColorMaterialPropertyAffordanceReceiver>();
    tint.affordanceStateProvider=target;tint.materialPropertyBlockHelper=block;
    tint.colorPropertyName="_BaseColor";tint.replaceIdleStateValueWithInitialValue=false;
    var palette=new ColorAffordanceTheme();
    var colors=new[]{Color.black,Color.blue,Color.green,Color.cyan,Color.red,Color.magenta,Color.yellow};
    palette.SetAffordanceThemeDataList(colors.Select(t=>new AffordanceThemeData<Color>{
        animationStateStartValue=t,animationStateEndValue=t}).ToList());
    palette.SetAnimationCurve(AnimationCurve.Linear(0,0,1,1));
    tint.affordanceThemeDatum=new ColorAffordanceThemeDatumProperty(palette);
    var grow=cube.AddComponent<UniformTransformScaleAffordanceReceiver>();
    grow.transformToScale=cube.transform;grow.affordanceStateProvider=target;
    var sizes=new FloatAffordanceTheme();
    sizes.SetAffordanceThemeDataList(new[]{.8f,1,1.25f,1.3f,.9f,.75f,1}.Select(t=>new AffordanceThemeData<float>{
        animationStateStartValue=t,animationStateEndValue=t}).ToList());
    sizes.SetAnimationCurve(AnimationCurve.Linear(0,0,1,1));
    grow.affordanceThemeDatum=new FloatAffordanceThemeDatumProperty(sizes);
    if(grow.valueUpdated==null)grow.valueUpdated=new();
    UnityEditor.Events.UnityEventTools.AddPersistentListener(grow.valueUpdated,probe.ScaleChanged);
    var button=new GameObject("Rebind",typeof(RectTransform)).AddComponent<UnityEngine.UI.Button>();
    UnityEditor.Events.UnityEventTools.AddPersistentListener(button.onClick,probe.Toggle);
    opts.extension=Path.GetFullPath("../Validation/Interop/ResponseTrace.js");
    var report=LensBuild.Build(dir,opts);
    File.WriteAllText("Builds/latest-responses.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);

}
