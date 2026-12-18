using System;
using System.IO;
using System.Collections.Generic;
using UnityEngine.UI;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Checks;
using PolySpecs.Editor;
var previous=SceneManager.GetActiveScene();
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/Tests/Deck-"+Guid.NewGuid().ToString("N"));
try{
    PointerDeckFixture.Create();
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.deck",
        extension=Path.GetFullPath("../Validation/Interop/DeckTrace.js"),includeAudio=false};
    var r=LensBuild.Build(dir,options);
    if(!r.accepted||!r.signatureVerified)return new{r.Failed,r.issues};
    // Measure Unity's stream replacement and append rules independently
    // from the tests that run inside the Lens.
    var rows=Observe();
    File.WriteAllText(dir+"/reference.json",Newtonsoft.Json.JsonConvert.SerializeObject(new{unity=Application.unityVersion,rows}));
    File.WriteAllText("Builds/latest-deck.txt",dir);
    return new{dir,r.methods,r.packageBytes,r.issues};
}finally{
    SceneManager.SetActiveScene(previous);EditorSceneManager.CloseScene(scene,true);
}

List<object> Observe()
{
    var verts=new List<UIVertex>();
    for(int i=0;i<6;i++){var p=UIVertex.simpleVert;p.position=Vector3.right*(i+10);verts.Add(p);}
    var data=new List<object>();
    foreach(var operations in new[]{"st","ts","ss","tt","qs","qt","t","s"}){
        using var h=new VertexHelper();var sample=UIVertex.simpleVert;
        foreach(char op in operations){
            if(op=='s')h.AddUIVertexStream(verts.GetRange(3,3),new List<int>{0,2,1});
            if(op=='t')h.AddUIVertexTriangleStream(verts.GetRange(0,3));
            if(op=='q')h.AddUIVertexQuad(verts.ToArray());
        }
        var pos=new List<float>();for(int i=0;i<h.currentVertCount;i++){h.PopulateUIVertex(ref sample,i);pos.Add(sample.position.x);}
        int[] indices=null;
        if(!operations.StartsWith("q")||h.currentVertCount>=4){
            var m=new Mesh();h.FillMesh(m);indices=m.triangles;UnityEngine.Object.DestroyImmediate(m);
        }
        data.Add(new{operations,h.currentVertCount,h.currentIndexCount,pos,indices});
    }
    return data;
}
