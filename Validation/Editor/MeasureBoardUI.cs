// Run inside the user's original sample project. Gather only layout metrics
// from an independent panel, without playing or writing to the source scene.
using System;
using System.IO;
using System.Linq;
using System.Reflection;
using UnityEngine;
using UnityEngine.UIElements;
using UnityEditor;
using Object=UnityEngine.Object;

T Load<T>(string name)where T:Object{
    var paths=AssetDatabase.FindAssets(name+" t:"+typeof(T).Name,new[]{"Assets/GemHunterMatch"}).Select(AssetDatabase.GUIDToAssetPath);
    return AssetDatabase.LoadAssetAtPath<T>(paths.First(p=>Path.GetFileNameWithoutExtension(p)==name));
}
float[] Metric(Rect value)=>new[]{value.x,value.y,value.width,value.height};
var host=new GameObject("Private UI measurement");
host.SetActive(false);
var panel=Object.Instantiate(Load<PanelSettings>("PanelSettings"));
var target=new RenderTexture(1152,2048,0);
try{
    panel.targetTexture=target;
    var doc=host.AddComponent<UIDocument>();
    doc.panelSettings=panel;doc.visualTreeAsset=Load<VisualTreeAsset>("MainUI");
    host.SetActive(true);
    var root=doc.rootVisualElement;
    var goals=root.Q("GoalContainer");
    var portrait=root.Q<Image>("RenderTarget");
    portrait.image=Load<RenderTexture>("RenderTex_Portrait");
    var template=Load<VisualTreeAsset>("GoalGemTemplate");
    var validate=root.panel.GetType().GetMethod("ValidateLayout",BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic,null,Type.EmptyTypes,null);
    var metrics=Enumerable.Range(1,4).Select(count=>{
        goals.Clear();
        for(int i=0;i<count;i++)goals.Add(template.Instantiate());
        validate.Invoke(root.panel,null);
        return new{goals=goals.Children().Select(item=>Metric(item.Q("GoalGemTemplate").worldBound)).ToArray(),
            portrait=Metric(portrait.layout),parent=Metric(portrait.parent.worldBound)};
    }).ToArray();
    // Use an array to keep the private report independent of a JSON package.
    Directory.CreateDirectory("Builds");
    File.WriteAllLines("Builds/expected-hud.txt",metrics.Select(m=>string.Join(" ",m.goals.Concat(new[]{m.portrait,m.parent})
        .SelectMany(row=>row).Select(x=>x.ToString("R",System.Globalization.CultureInfo.InvariantCulture)))));
    return new {cases=metrics.Length,rectangles=metrics.Sum(m=>m.goals.Length+2)};
}finally{
    Object.DestroyImmediate(host);Object.DestroyImmediate(panel);Object.DestroyImmediate(target);
}
