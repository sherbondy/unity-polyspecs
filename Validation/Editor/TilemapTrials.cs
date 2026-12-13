// Read-only source scenes. Private test exports contain the user's tile
// art and prefabs. Publish only the counts from tools/tilemaps.mjs.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Newtonsoft.Json;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.Tilemaps;
using PolySpecs.Editor;
using BuildOptions=PolySpecs.Editor.BuildOptions;

if(Application.isPlaying||SceneManager.sceneCount!=1||SceneManager.GetActiveScene().isDirty||
   EditorApplication.isCompiling||EditorUtility.scriptCompilationFailed)
    throw new InvalidOperationException("Run with one clean scene in Edit Mode.");
var original=SceneManager.GetActiveScene().path;
var dir=Path.GetFullPath("Builds/Tiles-"+Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(dir);
var reports=new List<object>();
try{
    foreach(var entry in EditorBuildSettings.scenes.Where(x=>x.enabled)){
        var source=EditorSceneManager.OpenScene(entry.path);
        var maps=source.GetRootGameObjects().SelectMany(root=>root.GetComponentsInChildren<Tilemap>(true)).ToArray();
        if(maps.Length==0)continue;
        var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
        SceneManager.SetActiveScene(trial);
        try{
            var camera=new GameObject("Camera").AddComponent<Camera>();
            camera.tag="MainCamera";camera.fieldOfView=36;
            var references=new List<object>();
            var bounds=new Bounds();bool first=true;
            var groups=new Dictionary<Grid,Grid>();
            int occupied=0;
            foreach(var t in maps){
                var parent=t.layoutGrid;
                if(!groups.TryGetValue(parent,out var grid)){
                    grid=new GameObject("Root").AddComponent<Grid>();
                    grid.transform.SetPositionAndRotation(parent.transform.position,parent.transform.rotation);
                    grid.transform.localScale=parent.transform.lossyScale;
                    grid.cellLayout=parent.cellLayout;grid.cellSwizzle=parent.cellSwizzle;
                    grid.cellSize=parent.cellSize;grid.cellGap=parent.cellGap;
                    groups.Add(parent,grid);
                }
                var node=new GameObject("Layer "+references.Count,typeof(Tilemap),typeof(TilemapRenderer));
                node.transform.SetParent(grid.transform,false);
                node.transform.SetPositionAndRotation(t.transform.position,t.transform.rotation);
                node.transform.localScale=t.transform.localScale;
                var r=t.GetComponent<TilemapRenderer>();
                var renderer=node.GetComponent<TilemapRenderer>();
                renderer.sortingOrder=r.sortingOrder;renderer.sortingLayerID=r.sortingLayerID;
                renderer.sortOrder=r.sortOrder;renderer.mode=r.mode;renderer.enabled=r.enabled;
                var clone=node.GetComponent<Tilemap>();
                clone.tileAnchor=t.tileAnchor;clone.orientation=t.orientation;clone.orientationMatrix=t.orientationMatrix;
                clone.color=t.color;clone.animationFrameRate=t.animationFrameRate;
                var positions=new List<Vector3Int>();
                var tiles=new List<TileBase>();
                var refs=new List<object>();
                foreach(var p in t.cellBounds.allPositionsWithin){
                    var item=t.GetTile(p);
                    if(!item)continue;
                    occupied++;
                    var image=t.GetSprite(p);
                    var prefab=t.GetObjectToInstantiate(p);
                    var instance=t.GetInstantiatedObject(p);
                    var at=t.GetCellCenterWorld(p);
                    var pos=instance?instance.transform.position:at;
                    positions.Add(p);tiles.Add(item);
                    refs.Add(new{p=new[]{p.x,p.y,p.z},tile=item.name,sprite=image?image.name:null,prefab=prefab?prefab.name:null,
                        center=new[]{at.x,at.y,at.z},position=new[]{pos.x,pos.y,pos.z}});
                    if(first){bounds=new Bounds(at,Vector3.one);first=false;}else bounds.Encapsulate(at);
                }
                clone.SetTiles(positions.ToArray(),tiles.ToArray());
                clone.RefreshAllTiles();
                references.Add(new{node=node.name,cells=refs});
            }
            if(maps.Length>5){
                var crops=AssetDatabase.FindAssets("t:RuleTile",new[]{"Assets"})
                    .Select(g=>AssetDatabase.LoadAssetAtPath<RuleTile>(AssetDatabase.GUIDToAssetPath(g)))
                    .Where(t=>t&&t.m_DefaultGameObject&&t.m_TilingRules.Count==0).Cast<TileBase>().ToArray();
                if(crops.Length>0){
                    var node=new GameObject("Changes",typeof(Tilemap),typeof(TilemapRenderer));
                    node.transform.SetParent(groups.Values.First().transform,false);
                    var clone=node.GetComponent<Tilemap>();
                    for(int k=0;k<crops.Length;k++)clone.SetTile(new Vector3Int(k,0,0),crops[k]);
                }
            }
            camera.orthographic=true;
            camera.orthographicSize=Mathf.Max(.5f,bounds.size.x/camera.aspect,bounds.size.y)*.53f;
            camera.transform.position=bounds.center+Vector3.back*20;
            var folder=Path.Combine(dir,source.name);
            var opts=new BuildOptions{packageId="dev.polyspecs.tests.tiles",includeAudio=false,textureLimit=1024};
            var report=LensBuild.Build(folder,opts);
            if(report.Failed)return new{dir,source.name,errors=report.issues.Where(x=>x.severity=="error").Take(8)};
            File.WriteAllText(Path.Combine(folder,"reference.json"),JsonConvert.SerializeObject(references));
            reports.Add(new{source.name,maps=maps.Length,occupied,report.objects,report.meshes,report.packageBytes});
        }finally{
            SceneManager.SetActiveScene(source);
            EditorSceneManager.CloseScene(trial,true);
        }
    }
    File.WriteAllText("Builds/latest-tiles.txt",dir);
    return new{dir,reports};
}finally{
    if(!string.IsNullOrEmpty(original))EditorSceneManager.OpenScene(original);
    else EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
}
