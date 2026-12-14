using Unity.MegacityMetro.UI;using UnityEngine.InputSystem;
using System;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UIElements;
using Newtonsoft.Json;
using PolySpecs.Editor;
using Object=UnityEngine.Object;

var active=SceneManager.GetActiveScene();
if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||Application.isPlaying||
    active.isDirty||string.IsNullOrEmpty(active.path)||SceneManager.sceneCount!=1)
    throw new InvalidOperationException("Use a saved private SampleLab scene.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/Metro-"+Guid.NewGuid().ToString("N"));
var settings=ScriptableObject.CreateInstance<PanelSettings>();
var target=new RenderTexture(960,540,0);
var back=new InputAction("Back", InputActionType.Button,"<Keyboard>/escape");
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";
    cam.transform.position=Vector3.back*4;
    cam.orthographic=true;
    cam.orthographicSize=3;
    cam.aspect=16f/9;
    var rootObject=new GameObject("Signals");
    rootObject.SetActive(false);
    var doc=rootObject.AddComponent<UIDocument>();
    settings.referenceResolution=new Vector2Int(960,540);
    settings.targetTexture=target;
    settings.scaleMode=PanelScaleMode.ConstantPixelSize;
    doc.panelSettings=settings;
    doc.visualTreeAsset=AssetDatabase.LoadAssetAtPath<VisualTreeAsset>("Assets/MetroLab/Metro.uxml");
    if(!doc.visualTreeAsset)throw new InvalidOperationException("Stage Metro.uxml.");
    rootObject.AddComponent<Notification>();
    var modalInstance=rootObject.AddComponent<ModalWindow>();
    typeof(ModalWindow).GetField("BackAction",BindingFlags.NonPublic|BindingFlags.Instance).SetValue(modalInstance,back);
    var g=rootObject.AddComponent<MetroTrial>();
    rootObject.SetActive(true);
    var root=doc.rootVisualElement;
    var flags=BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance;
    void Layout()=>root.panel.GetType().GetMethod("ValidateLayout",flags).Invoke(root.panel,null);
    Layout();
    var panelContainer = root.Q("modal-window-container");
    var modalPanel = root.Q("modal-window-panel");
    var confirm = root.Q<Button>("modal-confirm-button");
    var spinner = root.Q("matchmaking-loading-bar-0");
    var message = root.Q("top-message-container");
    object[] Running(VisualElement targetElement)
    {
        var pending = typeof(VisualElement).GetField("m_RunningAnimations", flags).GetValue(targetElement);
        return pending is System.Collections.IEnumerable values ? values.Cast<object>().ToArray() : Array.Empty<object>();
    }
    void Advance(VisualElement element, int ms)
    {
        var values=Running(element);
        if(!values.Any())throw new InvalidOperationException("Missing animation on "+element.name);
        foreach(var a in values){
            long start = (long)a.GetType().GetField("m_StartTimeMs",flags).GetValue(a);
            a.GetType().GetMethods(flags).Single(z=>z.Name.EndsWith(".Tick")).Invoke(a,new object[]{start+ms});
        }
        Layout();
    }
    object[] Curve(Func<int,object> row)
    {
        return new[]{0,100,250,400,500}.Select(row).ToArray();
    }
    // Record the actual offset, timing and focus transfer of the upstream
    // UI. Networking, input transport and the surrounding game are absent.
    var owner = typeof(ModalWindow).GetProperty("Instance",BindingFlags.Public|BindingFlags.Static);
    var old = owner.GetValue(null);
    var modal = rootObject.GetComponent<ModalWindow>();
    var notification = rootObject.GetComponent<Notification>();
    object reference;
    try{
        owner.SetValue(null,null);
        typeof(ModalWindow).GetMethod("Awake",flags).Invoke(modal,null);
        typeof(ModalWindow).GetMethod("OnEnable",flags).Invoke(modal,null);
        typeof(Notification).GetMethod("Awake",flags).Invoke(notification,null);
        g.Start();
        var spin = Curve(ms=>{
            Advance(spinner,ms);
            var q = spinner.transform.rotation;
            return new{ms,q.z,q.w};
        });
        modal.Show("Signal the ferry?","Signal","Wait",()=>{});
        Layout();
        var opening = Curve(ms=>{
            Advance(panelContainer,ms);
            Advance(modalPanel,ms);
            return new{ms,top=modalPanel.style.top.value.value,alpha=panelContainer.style.opacity.value};
        });
        bool focused=root.panel.focusController.focusedElement==confirm;
        typeof(ModalWindow).GetMethod("AnimateOut",flags).Invoke(modal,null);
        Layout();
        var closing = Curve(ms=>{
            Advance(panelContainer,ms);
            Advance(modalPanel,ms);
            return new{ms,top=modalPanel.style.top.value.value,alpha=panelContainer.style.opacity.value};
        });
        bool closed=panelContainer.style.display.value==DisplayStyle.None;
        notification.Message("Signal received");
        Layout();
        var incoming = new[]{0,100,250,400,450}.Select(ms=>{
            Advance(message,ms);
            return new{ms,top=message.style.top.value.value,alpha=message.style.opacity.value};
        }).ToArray();
        reference=new {spin,opening,closing,focused,closed,incoming};
    }finally{
        owner.SetValue(null,old);
        back.Disable();
    }
    var json=JsonConvert.SerializeObject(reference);
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.metro",includeAudio=false};
    if(File.Exists("Inputs/MetroTrace.js")){
        var trace=Path.GetFullPath("Builds/MetroTrace.js");
        File.WriteAllText(trace,"const metroReference="+json+";\n"+File.ReadAllText("Inputs/MetroTrace.js"));
        options.extension=trace;
    }
    var report=LensBuild.Build(dir,options);
    if(!report.accepted||!report.signatureVerified)return new{dir,reference,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-metro.txt",dir);
    return new{dir,reference,report.accepted,report.packageBytes,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(active);
    EditorSceneManager.CloseScene(scene,true);
    Object.DestroyImmediate(settings);
    Object.DestroyImmediate(target);
    back.Dispose();
}
