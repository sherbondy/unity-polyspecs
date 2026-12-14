// Evaluate with Unity Pipeline in Playground. The comparison uses only
// the game panel, the two package style sheets and the exported pointer API.
using System;
using System.IO;
using System.Linq;
using System.Reflection;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UIElements;
using Newtonsoft.Json;
using PolySpecs.Arcade;
using PolySpecs.Editor;
using BuildOptions=PolySpecs.Editor.BuildOptions;

var scene=SceneManager.GetActiveScene();
var saved=scene.path;
if(Application.isPlaying||scene.isDirty||SceneManager.sceneCount!=1||string.IsNullOrEmpty(saved))
    throw new InvalidOperationException("Open a saved scene in an idle editor.");
var dir=Path.GetFullPath("Builds/Tests/desk-"+Guid.NewGuid().ToString("N"));
var sample="Assets/PolySpecs Arcade/Ferry Desk/Ferry Desk.unity";
try{
    var loaded=EditorSceneManager.OpenScene(sample);
    var g=loaded.GetRootGameObjects().Select(o=>o.GetComponent<FerryDesk>()).Single(o=>o);
    var doc=g.GetComponent<UIDocument>();
    var root=doc.rootVisualElement;
    var flags=BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance;
    void Layout()=>root.panel.GetType().GetMethod("ValidateLayout",flags).Invoke(root.panel,null);
    Layout();
    var desk=root.Q("Desk");
    var title=root.Q<Label>("Title");
    var plate=root.Q("Order");
    var reset=root.Q<Button>("Reset");
    var message=root.Q<Label>("Message");
    object Palette(){
        Layout();
        return new {bg=ColorUtility.ToHtmlStringRGBA(desk.resolvedStyle.backgroundColor),
            title=ColorUtility.ToHtmlStringRGBA(title.resolvedStyle.color),
            plate=ColorUtility.ToHtmlStringRGBA(plate.resolvedStyle.backgroundColor),
            reset=ColorUtility.ToHtmlStringRGBA(reset.resolvedStyle.backgroundColor),
            caption=ColorUtility.ToHtmlStringRGBA(message.resolvedStyle.color),
            size=message.resolvedStyle.fontSize,sheets=desk.styleSheets.count};
    }
    var dark=Palette();
    desk.styleSheets.Add(g.Daylight);
    var light=Palette();
    message.AddToClassList("reserved");
    var ok=Palette();
    message.RemoveFromClassList("reserved");
    desk.styleSheets.Remove(g.Daylight);
    var again=Palette();
    if(!dark.Equals(again)||dark.Equals(light)||ok.Equals(light))throw new InvalidOperationException("Check the palette.");
    var reference=new {dark,light,ok,again};
    var json=JsonConvert.SerializeObject(reference);
    var trace=Path.GetFullPath("Builds/Tests/desk-trace.js");
    Directory.CreateDirectory(Path.GetDirectoryName(trace));
    File.WriteAllText(trace,"const deskReference="+json+";\n"+File.ReadAllText("../Validation/Interop/FerryDeskTrace.js"));
    var opts=new BuildOptions{packageId="dev.polyspecs.desk",includeAudio=false,extension=trace};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-desk.txt",dir);
    return new{dir,reference,report.accepted,report.packageBytes,report.methods,report.issues};
}finally{
    EditorSceneManager.OpenScene(saved);
}
