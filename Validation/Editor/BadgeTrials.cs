using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;
using UnityEngine.EventSystems;
using PolySpecs.Editor;
using PolySpecs.Checks;
using TMPro;

var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||previous.isDirty||SceneManager.sceneCount!=1)
    throw new InvalidOperationException("Use a saved, isolated batch project.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var rules=ScriptableObject.CreateInstance<BadgeValidator>();
var observer=Path.GetTempFileName();
var dir=Path.GetFullPath("Builds/Badge-"+Guid.NewGuid().ToString("N"));
try{
    var cam=new GameObject("Eye").AddComponent<Camera>();
    cam.tag="MainCamera";
    cam.transform.position=new Vector3(0,0,-2);
    var canvas=new GameObject("Registry",typeof(RectTransform),typeof(Canvas),typeof(GraphicRaycaster));
    canvas.GetComponent<Canvas>().renderMode=RenderMode.WorldSpace;
    canvas.GetComponent<RectTransform>().sizeDelta=new Vector2(680,452);
    canvas.transform.localScale=Vector3.one*.0022f;
    new GameObject("Events",typeof(EventSystem));
    var probe=canvas.AddComponent<BadgeProbe>();
    TMP_InputField Row(string name,float y){
        var input=new GameObject(name,typeof(RectTransform),typeof(Image),typeof(TMP_InputField));
        input.transform.SetParent(canvas.transform,false);
        var bg=input.GetComponent<Image>();
        bg.color=new Color(.075f,.23f,.29f);
        var viewport=input.GetComponent<RectTransform>();
        viewport.sizeDelta=new Vector2(548,94);
        viewport.anchoredPosition=new Vector2(0,y);
        var label=new GameObject("Text",typeof(RectTransform),typeof(TextMeshProUGUI));
        label.transform.SetParent(input.transform,false);
        label.GetComponent<RectTransform>().sizeDelta=new Vector2(502,76);
        var field=input.GetComponent<TMP_InputField>();
        field.textViewport=viewport;
        field.textComponent=label.GetComponent<TextMeshProUGUI>();
        field.textComponent.alignment=TextAlignmentOptions.Center;
        field.textComponent.fontSize=39;
        field.textComponent.richText=false;
        field.textComponent.raycastTarget=false;
        field.targetGraphic=bg;
        field.characterLimit=16;
        // Use the Inspector settings. Calling the setters in a desktop
        // Editor forces the desktop keyboard preference into the scene.
        var inputOptions=new SerializedObject(field);
        inputOptions.FindProperty("m_HideSoftKeyboard").boolValue=false;
        inputOptions.FindProperty("m_HideMobileInput").boolValue=false;
        inputOptions.ApplyModifiedPropertiesWithoutUndo();
        field.onFocusSelectAll=false;
        return field;
    }
    probe.callsign=Row("Call",121);
    probe.number=Row("Number",0);
    probe.word=Row("Word",-121);
    rules.name="Alphabet";
    probe.rules=rules;
    probe.callsign.inputValidator=rules;
    probe.callsign.characterValidation=TMP_InputField.CharacterValidation.CustomValidator;
    if(probe.callsign.characterValidation!=TMP_InputField.CharacterValidation.CustomValidator
        ||probe.callsign.inputValidator!=rules) throw new InvalidOperationException("Validator configuration");
    probe.number.characterValidation=TMP_InputField.CharacterValidation.Regex;
    var config=new SerializedObject(probe.number);
    config.FindProperty("m_RegexValue").stringValue="^[2-7]$";
    config.ApplyModifiedPropertiesWithoutUndo();
    Canvas.ForceUpdateCanvases();
    File.WriteAllText(observer,File.ReadAllText("Inputs/ManagedEntries.js")+"\n"+File.ReadAllText("Inputs/BadgeTrace.js"));
    var opts=new PolySpecs.Editor.BuildOptions{
        recordFrameIntervals=true,apiUsageFrame=-1,packageId="dev.polyspecs.tests.badge",includeAudio=false,
        extension=observer
    };
    var report=LensBuild.Build(dir,opts);
    if(report.accepted&&report.signatureVerified)File.WriteAllText("Builds/latest-badge.txt",dir);
    return new{dir,report.Failed,report.methods,report.packageBytes,report.accepted,report.signatureVerified,report.issues};
}finally{
    File.Delete(observer);
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    UnityEngine.Object.DestroyImmediate(rules);
}
