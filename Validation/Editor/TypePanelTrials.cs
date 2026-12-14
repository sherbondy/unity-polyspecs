using System;
using System.IO;
using System.Collections.Generic;
using Newtonsoft.Json;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;
using PolySpecs.Checks;
using PolySpecs.Editor;

var previous=SceneManager.GetActiveScene();
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/Tests/TypePanel-"+Guid.NewGuid().ToString("N"));
try{
    var p=TypePanelFixture.Create();
    var label=p.measure;
    var texts=new[]{"PLAY","Next 03","A B C","iW","Two\nlines","North trail","A longer trail marker","", " -12.5%", "One\nTwo\n","<b>Play</b> now","<size=24>OK</size>"};
    var sizes=new[]{12,14,16,18,20,23,28,32,40};
    var widths=new[]{64,113,220};
    var gaps=new[]{1f,1.25f,.75f};
    var values=new List<float>();
    label.horizontalOverflow=HorizontalWrapMode.Wrap;
    for(int w=0;w<widths.Length;w++){
        label.rectTransform.sizeDelta=new Vector2(widths[w],36);
        label.lineSpacing=gaps[w];
        foreach(int size in sizes){
            label.fontSize=size;
            foreach(FontStyle style in Enum.GetValues(typeof(FontStyle))){
                label.fontStyle=style;
                foreach(string value in texts){
                    label.text=value;
                    values.Add(label.preferredWidth);
                    values.Add(label.preferredHeight);
                }
            }
        }
    }
    var transitions=new List<object>();
    label.lineSpacing=1;
    label.fontStyle=FontStyle.Normal;
    foreach(int size in new[]{14,18,20,23,24,28,32,40}){
        label.fontSize=size;
        foreach(string text in new[]{" -12.5%","-12.5%","12.5%"," Test","Test"," 1234","x 1234"," dd.5"," A b","i W","aaaa bbbb","01234","1-234","--xx","An apple","123 45","A  ","A A A","UI text"}){
            label.text=text;var last=-1f;var steps=new List<float>();
            for(int width=1;width<=320;width++){
                label.rectTransform.sizeDelta=new Vector2(width,36);
                var next=label.preferredHeight;
                if(next!=last){last=next;steps.Add(width);steps.Add(next);}
            }
            transitions.Add(new{size,text,width=label.preferredWidth,steps});
        }
    }
    label.rectTransform.sizeDelta=new Vector2(82,36);
    label.fontSize=20;label.fontStyle=FontStyle.Normal;label.lineSpacing=1;
    label.text="";
    label.horizontalOverflow=HorizontalWrapMode.Overflow;
    var json=JsonConvert.SerializeObject(new{texts,sizes,widths,gaps,values});
    var extension=Path.GetFullPath("Builds/typepanel-trace.js");
    File.WriteAllText(extension,"const typepanelReference="+json+";\n"+File.ReadAllText("../Validation/Interop/TypePanelTrace.js"));
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.typepanel",extension=extension,includeAudio=false};
    var r=LensBuild.Build(dir,options);
    if(!r.accepted||!r.signatureVerified)return new{r.Failed,r.issues};
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(new{texts,sizes,widths,gaps,values,transitions}));
    File.WriteAllText("Builds/latest-typepanel.txt",dir);
    return new{dir,r.methods,r.packageBytes,r.issues};
}finally{
    SceneManager.SetActiveScene(previous);EditorSceneManager.CloseScene(scene,true);
}
