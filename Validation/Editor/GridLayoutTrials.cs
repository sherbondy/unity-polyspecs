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

var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/layouts-"+Guid.NewGuid().ToString("N"));

try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.layouts",includeAudio=false};
    var root=new GameObject("Parent").transform;
    root.position=new Vector3(1.02f,-.63f,2.1f);
    root.rotation=Quaternion.Euler(12,34,-56);root.localScale=new Vector3(1.3f,.8f,1.6f);
    var references=new System.Collections.Generic.List<object>();
    var random=new System.Random(91305);
    foreach(var layout in (GridLayout.CellLayout[])Enum.GetValues(typeof(GridLayout.CellLayout)))
        foreach(var axes in (GridLayout.CellSwizzle[])Enum.GetValues(typeof(GridLayout.CellSwizzle))){
            var g=new GameObject(layout+" "+axes).AddComponent<Grid>();
            g.cellLayout=layout;
            g.cellSize=new Vector3(1.42f,2.27f,.73f);
            g.cellGap=new Vector3(.2f,.08f,.27f);
            g.cellSwizzle=axes;
            var t=g.transform;
            t.SetParent(root,false);
            t.localPosition=new Vector3(-.4f,1.2f,2);
            t.localScale=new Vector3(.8f,.7f,1.4f);
            t.localRotation=Quaternion.Euler(33,-25,-5);
            var probe=g.gameObject.AddComponent<GridProbe>();probe.source=g;
            typeof(GridProbe).GetMethod("Start",BindingFlags.NonPublic|BindingFlags.Instance).Invoke(probe,null);
            float[] V(Vector3 p)=>new[]{p.x,p.y,p.z};
            int[] I(Vector3Int p)=>new[]{p.x,p.y,p.z};
            float Next()=>(float)(random.NextDouble()*9-4.5);
            var values=Enumerable.Range(0,27).Select(i=>{
                var p=new Vector3(Next(),Next(),Next());
                var k=Vector3Int.FloorToInt(p);
                var cell=g.GetBoundsLocal(k);
                var region=g.GetBoundsLocal(k,new Vector3(2,3,4));
                return new{p=V(p),k=I(k),local=V(g.CellToLocalInterpolated(p)),world=V(g.CellToWorld(k)),
                    pivot=V(g.GetCellCenterLocal(k)),coord=I(g.WorldToCell(p)),
                    integer=I(g.LocalToCell(p)),fraction=V(g.LocalToCellInterpolated(p)),
                    min=V(cell.min),max=V(cell.max),region=V(region.center),size=V(region.size)};
            }).ToArray();
            references.Add(new{node=g.name,center=V(probe.center),cell=I(probe.cell),point=V(probe.point),inverse=V(probe.inverse),values});
        }
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.issues};
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(references));
    File.WriteAllText("Builds/latest-layouts.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);

}
