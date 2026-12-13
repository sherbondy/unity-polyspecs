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
using UnityEngine.Tilemaps;
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/terrain-"+Guid.NewGuid().ToString("N"));
var temp=new System.Collections.Generic.List<UnityEngine.Object>();
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.terrain",includeAudio=false};
    cam.orthographic=true;cam.orthographicSize=2.05f;
    var p=new GameObject("Earth").AddComponent<TerrainProbe>();
    p.boards=new Tilemap[4];
    Tile Make(Color color,Tile.ColliderType kind){
        var tex=new Texture2D(32,32,TextureFormat.RGBA32,false);
        bool cliff=kind==Tile.ColliderType.Sprite;
        for(int y=0;y<32;y++)for(int x=0;x<32;x++)
            tex.SetPixel(x,y,!cliff||x+y<27||x<6||y<9?color:Color.clear);
        tex.Apply();
        var sp=Sprite.Create(tex,new Rect(0,0,32,32),new Vector2(.35f,.6f),32,0,SpriteMeshType.Tight,Vector4.zero,true);
        var t=ScriptableObject.CreateInstance<Tile>();
        t.sprite=sp;t.colliderType=kind;t.flags=TileFlags.None;
        temp.Add(t);temp.Add(sp);temp.Add(tex);return t;
    }
    p.floor=Make(new Color(.12f,.7f,.46f),Tile.ColliderType.Grid);
    p.slope=Make(new Color(.9f,.68f,.12f),Tile.ColliderType.Sprite);
    for(int i=0;i<4;i++){
        var root=new GameObject("Terrain "+i).AddComponent<Grid>();
        root.cellLayout=(GridLayout.CellLayout)i;
        root.cellSize=new Vector3(1.1f,.82f,0);root.cellGap=new Vector3(.06f,.04f,0);
        root.transform.localPosition=new Vector3((i%2)*2-1.7f,(i/2)*1.7f-1.1f,0);
        root.transform.rotation=Quaternion.Euler(0,0,i*4);
        var go=new GameObject("Layer");go.transform.SetParent(root.transform,false);
        if(i==3){
            var body=go.AddComponent<Rigidbody2D>();body.bodyType=RigidbodyType2D.Static;
            root.transform.localScale=new Vector3(1.2f,1.4f,1);
        }
        var map=p.boards[i]=go.AddComponent<Tilemap>();
        go.AddComponent<TilemapRenderer>();
        map.tileAnchor=new Vector3(.22f,.34f,0);
        var wall=go.AddComponent<TilemapCollider2D>();wall.offset=new Vector2(-.12f,.09f);
        map.SetTile(Vector3Int.zero,p.floor);wall.ProcessTilemapChanges();
    }
    Physics2D.SyncTransforms();
    opts.extension=Path.GetFullPath("../Validation/Interop/TerrainTrace.js");
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.issues};
    p.Check();
    var reference=new{p.staged,p.rebuilt,p.cleared,p.deferred,p.resumed,p.rows};
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(reference));
    File.WriteAllText("Builds/latest-terrain.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    foreach(var item in temp)UnityEngine.Object.DestroyImmediate(item);
}
