using System.IO;
using UnityEditor.Events;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Events;
using UnityEngine.EventSystems;
using UnityEngine.SceneManagement;
using UnityEngine.UI;
using PolySpecs.Checks;
using PolySpecs.Editor;

var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/EventTrigger-"+System.Guid.NewGuid().ToString("N"));
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;cam.fieldOfView=40;cam.aspect=1.5f;
    var root=new GameObject("Card",typeof(RectTransform),typeof(Canvas),typeof(SignalReceiver));
    root.GetComponent<Canvas>().renderMode=RenderMode.WorldSpace;
    root.transform.localScale=Vector3.one*.001f;
    root.GetComponent<RectTransform>().sizeDelta=new Vector2(640,400);
    var receive=root.GetComponent<SignalReceiver>();
    new GameObject("Events",typeof(EventSystem));
    var face=new GameObject("Pad",typeof(RectTransform),typeof(Image),typeof(EventTrigger));
    face.transform.SetParent(root.transform,false);
    face.GetComponent<RectTransform>().sizeDelta=new Vector2(384,240);
    face.GetComponent<Image>().color=new Color(.16f,.32f,.98f);
    var meter=new GameObject("Meter",typeof(RectTransform),typeof(Slider)).GetComponent<Slider>();
    meter.transform.SetParent(root.transform,false);
    meter.targetGraphic=null;meter.transition=Selectable.Transition.None;
    var lamp=GameObject.CreatePrimitive(PrimitiveType.Cube);
    lamp.name="Indicator";lamp.transform.position=new Vector3(.31f,0,-.12f);
    lamp.transform.localScale=Vector3.one*.095f;
    var sound=root.AddComponent<AudioSource>();sound.playOnAwake=false;
    var trigger=face.GetComponent<EventTrigger>();
    EventTrigger.TriggerEvent Entry(EventTriggerType phase){
        var item=new EventTrigger.Entry{eventID=phase};
        trigger.triggers.Add(item);
        return item.callback;
    }
    UnityEventTools.AddPersistentListener<BaseEventData>(Entry(EventTriggerType.PointerEnter),receive.Enter);
    UnityEventTools.AddFloatPersistentListener(Entry(EventTriggerType.PointerEnter),(UnityAction<float>)System.Delegate.CreateDelegate(typeof(UnityAction<float>),sound,"set_pitch"),1.25f);
    UnityEventTools.AddVoidPersistentListener(Entry(EventTriggerType.PointerExit),receive.Exit);
    UnityEventTools.AddVoidPersistentListener(Entry(EventTriggerType.PointerDown),receive.Down);
    UnityEventTools.AddVoidPersistentListener(Entry(EventTriggerType.PointerUp),receive.Up);
    UnityEventTools.AddVoidPersistentListener(Entry(EventTriggerType.PointerClick),receive.Click);
    UnityEventTools.AddVoidPersistentListener(Entry(EventTriggerType.BeginDrag),receive.Begin);
    UnityEventTools.AddPersistentListener<BaseEventData>(Entry(EventTriggerType.Drag),receive.Drag);
    UnityEventTools.AddVoidPersistentListener(Entry(EventTriggerType.EndDrag),receive.End);
    UnityEventTools.AddVoidPersistentListener(Entry(EventTriggerType.Drop),receive.Drop);
    var nested=new SignalReceiver.Entry();
    receive.entries.Add(nested);
    UnityEventTools.AddFloatPersistentListener(nested.fire,
        (UnityAction<float>)System.Delegate.CreateDelegate(typeof(UnityAction<float>),meter,"set_value"),.625f);
    UnityEventTools.AddBoolPersistentListener(nested.fire,
        (UnityAction<bool>)System.Delegate.CreateDelegate(typeof(UnityAction<bool>),lamp.GetComponent<MeshRenderer>(),"set_enabled"),false);
    UnityEventTools.AddPersistentListener<float>(meter.onValueChanged,receive.Value);
    UnityEventTools.AddPersistentListener<float>(meter.onValueChanged,SignalReceiver.ReadMeter);
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.signals",includeAudio=false};
    var r=LensBuild.Build(dir,opts,false);
    if(!r.Failed)File.WriteAllText("Builds/latest-events.txt",dir);
    return new{dir,r.Failed,r.methods,r.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
}
