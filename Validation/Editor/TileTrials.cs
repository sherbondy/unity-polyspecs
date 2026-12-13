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
var dir=Path.GetFullPath("Builds/Tests/tiles-"+Guid.NewGuid().ToString("N"));
var temp=new System.Collections.Generic.List<UnityEngine.Object>();
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.tiles",includeAudio=false};
    opts.displayAspect=4f/3f;
    cam.orthographic=true;cam.orthographicSize=.8f;
    var root=new GameObject("Board").AddComponent<Grid>();
    root.cellSize=new Vector3(.26f,.26f,0);
    root.transform.position=new Vector3(-.13f,-.13f,0);
    var map=new GameObject("Fields",typeof(Tilemap),typeof(TilemapRenderer)).GetComponent<Tilemap>();
    map.transform.SetParent(root.transform,false);
    var probe=root.gameObject.AddComponent<TileProbe>();probe.map=map;
    Tile NewTile(Color accent){
        var tile=ScriptableObject.CreateInstance<Tile>();
        var tex=new Texture2D(32,32,TextureFormat.RGBA32,false){filterMode=FilterMode.Point,wrapMode=TextureWrapMode.Clamp};
        for(int y=0;y<32;y++)for(int x=0;x<32;x++){
            float dist=(new Vector2(x-15.5f,y-15.5f)).magnitude;
            Color paint=dist>14.6f?Color.clear:dist>12?new Color(.13f,.2f,.23f):dist<6?Color.white:accent;
            tex.SetPixel(x,y,paint);
        }
        tex.Apply();
        var sprite=Sprite.Create(tex,new Rect(0,0,32,32),Vector2.one*.5f,128,0,SpriteMeshType.FullRect);
        tile.sprite=sprite;tile.flags=TileFlags.None;
        temp.Add(tile);temp.Add(sprite);temp.Add(tex);
        return tile;
    }
    var pad=NewTile(new Color(.18f,.82f,.68f));
    probe.alternate=NewTile(new Color(1,.68f,.12f));
    for(int y=-2;y<3;y++)for(int x=-3;x<3;x++)map.SetTile(new Vector3Int(x,y,0),pad);
    var special=new GameObject("Launch markers",typeof(Tilemap),typeof(LaunchProbe)).GetComponent<Tilemap>();
    special.transform.SetParent(root.transform,false);
    var marker=ScriptableObject.CreateInstance<LaunchTile>();temp.Add(marker);
    marker.editorIcon=pad.sprite;
    special.SetTile(new Vector3Int(3,0,0),marker);
    special.SetTile(new Vector3Int(4,0,0),marker);
    opts.extension=Path.GetFullPath("../Validation/Interop/DisplayTrace.js");
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.issues};
    probe.Check();
    int[] I(Vector3Int p)=>new[]{p.x,p.y,p.z};
    var reference=new{probe.picked,probe.before,probe.after,probe.changed,probe.block,probe.distinct,probe.lookups,
        probe.lockRed,probe.unlockedRed,lower=I(probe.lower),extent=I(probe.extent),
        center=new[]{probe.center.x,probe.center.y,probe.center.z}};
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(reference));
    File.WriteAllText("Builds/latest-tiles.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    foreach(var item in temp)UnityEngine.Object.DestroyImmediate(item);
}
