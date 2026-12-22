using System;
using System.Linq;
using UnityEngine;
using UnityEngine.UIElements;
using System.Reflection;
if(!Application.isBatchMode||Application.isPlaying||!Application.dataPath.EndsWith("/.work/Unity67/Impulse/Assets",StringComparison.Ordinal))throw new Exception("Expected the private screen test.");
var settings=ScriptableObject.CreateInstance<PanelSettings>();
var rt=new RenderTexture(800,640,0){ hideFlags=HideFlags.HideAndDontSave };
var go=new GameObject("Insets"){hideFlags=HideFlags.HideAndDontSave};
try{
 go.SetActive(false);
 settings.scaleMode=PanelScaleMode.ConstantPixelSize;
 settings.targetTexture=rt;
 var doc=go.AddComponent<UIDocument>();
 doc.panelSettings=settings;
 go.SetActive(true);
 var root=doc.rootVisualElement;
 var panel=root.panel;
 var validate=panel.GetType().GetMethod("ValidateLayout",BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic,null,Type.EmptyTypes,null);
 var box=new VisualElement();
 box.style.width=400;box.style.height=240;
 box.style.borderTopWidth=4;box.style.borderBottomWidth=6;box.style.borderLeftWidth=8;box.style.borderRightWidth=12;
 box.style.paddingLeft=14;box.style.paddingTop=10;box.style.paddingRight=6;box.style.paddingBottom=20;
 root.Add(box);
 VisualElement Make(string name,bool margin=true){
   var c=new VisualElement{name=name};
   c.style.position=Position.Absolute;
   if(margin){c.style.marginLeft=3;c.style.marginTop=5;c.style.marginRight=7;c.style.marginBottom=9;}
   box.Add(c);return c;
 }
 var stretch=Make("stretch");
 stretch.style.top=12;stretch.style.bottom=16;stretch.style.left=24;stretch.style.right=34;
 var relative=Make("stretchPct");
 relative.style.top=Length.Percent(10);relative.style.bottom=Length.Percent(20);
 relative.style.left=Length.Percent(10);relative.style.right=Length.Percent(20);
 var manual=Make("manual");
 manual.style.left=12;manual.style.right=44;manual.style.top=10;manual.style.bottom=6;
 manual.style.width=76;manual.style.height=26;
 var edge=Make("edge");
 edge.style.right=30;edge.style.bottom=10;edge.style.width=72;edge.style.height=24;
 var edgePct=Make("edgePct");
 edgePct.style.right=Length.Percent(25);edgePct.style.bottom=Length.Percent(10);
 edgePct.style.width=Length.Percent(25);edgePct.style.height=Length.Percent(20);
 var hidden=Make("hidden");
 hidden.style.top=0;hidden.style.left=0;hidden.style.right=0;hidden.style.bottom=0;
 hidden.style.alignItems=Align.Center;hidden.style.justifyContent=Justify.Center;
 var child=Make("child",false);child.style.position=Position.Relative;
 child.style.width=92;child.style.height=36;hidden.Add(child);
 var cap=Make("cap");
 cap.style.left=0;cap.style.right=0;cap.style.top=0;cap.style.bottom=0;
 cap.style.maxWidth=224;cap.style.minHeight=240;
 var noedge=Make("noedge");
 noedge.style.height=57;noedge.style.width=43;
 float[] Row(){
    validate.Invoke(panel,null);
    return box.Children().Concat(new[]{child}).SelectMany(c=>new[]{c.layout.x,c.layout.y,c.layout.width,c.layout.height}).ToArray();
 }

 float[] Free(){
   var row=Row();
   return row.Skip(28).Take(4).ToArray();
 }
 var defaults=Free();
 box.style.alignItems=Align.Center;box.style.justifyContent=Justify.Center;
 var center=Free();
 box.style.alignItems=Align.FlexEnd;box.style.justifyContent=Justify.FlexEnd;
 var end=Free();
 box.style.flexDirection=FlexDirection.RowReverse;
 var reverse=Free();
 box.style.justifyContent=Justify.FlexStart;
 var reversedStart=Free();
 box.style.flexDirection=FlexDirection.Column;
 box.style.justifyContent=Justify.FlexStart;box.style.alignItems=Align.Stretch;
 var first=Row();
 box.style.width=300;box.style.height=180;var second=Row();
 box.style.borderTopWidth=0;box.style.borderBottomWidth=0;box.style.borderLeftWidth=0;box.style.borderRightWidth=0;
 box.style.paddingTop=0;box.style.paddingBottom=0;box.style.paddingLeft=0;box.style.paddingRight=0;
 manual.style.width=StyleKeyword.Auto;manual.style.height=StyleKeyword.Auto;
 var clean=Row();
 return new {first,second,clean,defaults,center,end,reverse,reversedStart};
}finally{
 UnityEngine.Object.DestroyImmediate(go);
 UnityEngine.Object.DestroyImmediate(settings);
 UnityEngine.Object.DestroyImmediate(rt);
}
