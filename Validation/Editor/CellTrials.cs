using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.Tilemaps;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using UnityEditor.Build.Reporting;

var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||previous.isDirty||SceneManager.sceneCount!=1||
    !Application.dataPath.EndsWith("/.work/Unity67/Tiles/Assets",StringComparison.Ordinal)||
    EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use the isolated Tiles project in batch mode.");
var path=previous.path;
const string assets="Assets/BoardValidation/Generated";
var root=Path.GetFullPath("Builds/Cells-"+Guid.NewGuid().ToString("N"));
if(Directory.Exists(root)||Directory.Exists(assets))throw new InvalidOperationException("Choose a fresh output.");
Directory.CreateDirectory(root);
if(String.IsNullOrEmpty(AssetDatabase.CreateFolder("Assets/BoardValidation","Generated")))
    throw new InvalidOperationException("Cannot create generated assets.");
var labels=new[]{"queryarrays","polygonpaths","tileedits"};
var scenes=labels.Select(label=>assets+"/"+label+".unity").ToArray();
var receipts=new System.Collections.Generic.List<object>();
try{
    for(int index=0;index<labels.Length;index++){
        string label=labels[index],source=scenes[index];
        var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
        var camera=new GameObject("Main Camera").AddComponent<Camera>();
        camera.tag="MainCamera";
        camera.orthographic=true;
        camera.orthographicSize=5;
        camera.transform.position=new Vector3(0,0,-10);
        if(label=="queryarrays"){
            var client=new GameObject("Client").AddComponent<QueryTrial>();
            GameObject Make(string label,float x,float y){
                var obj=new GameObject(label);
                obj.transform.position=new Vector3(x,y,0);
                return obj;
            }
            var start=Make("Origin",-2,0);
            client.body=start.AddComponent<Rigidbody2D>();
            client.body.bodyType=RigidbodyType2D.Kinematic;
            client.origin=start.AddComponent<BoxCollider2D>();
            var extra=Make("Sensor",-2,2);
            extra.transform.SetParent(start.transform,true);
            client.trigger=extra.AddComponent<CircleCollider2D>();
            client.trigger.isTrigger=true;
            client.wall=Make("Wall",1,0).AddComponent<BoxCollider2D>();
            client.nearby=Make("Return",2.75f,0).AddComponent<CircleCollider2D>();
            var ball=Make("Roller",6,.99f);
            client.roller=ball.AddComponent<Rigidbody2D>();
            client.roller.gravityScale=0;
            client.contact=ball.AddComponent<CircleCollider2D>();
            client.other=Make("Ground",6,0).AddComponent<BoxCollider2D>();
            client.custom=Make("Custom",19,0).AddComponent<CustomCollider2D>();
            client.polygon=Make("Path",10,0).AddComponent<PolygonCollider2D>();
            client.polygon.points=new[]{new Vector2(0,0),new Vector2(1,0),new Vector2(.7f,1),new Vector2(0,1)};
            var holder=Make("Composite",14,0);
            holder.AddComponent<Rigidbody2D>().bodyType=RigidbodyType2D.Static;
            client.composite=holder.AddComponent<CompositeCollider2D>();
            client.composite.geometryType=CompositeCollider2D.GeometryType.Polygons;
            client.member=holder.AddComponent<BoxCollider2D>();
            client.member.compositeOperation=Collider2D.CompositeOperation.Merge;
            client.composite.GenerateGeometry();
        }
        else if(label=="polygonpaths"){
            var client=new GameObject("Client").AddComponent<ContoursTrial>();
            client.polygon=new GameObject("Path").AddComponent<PolygonCollider2D>();
            var root=new GameObject("Union");
            root.AddComponent<Rigidbody2D>().bodyType=RigidbodyType2D.Static;
            client.composite=root.AddComponent<CompositeCollider2D>();
            client.composite.geometryType=CompositeCollider2D.GeometryType.Polygons;
            client.composite.offsetDistance=0;
            client.composite.vertexDistance=.0005f;
            client.source=root.AddComponent<PolygonCollider2D>();
            client.source.compositeOperation=Collider2D.CompositeOperation.Merge;
            var board=new GameObject("Grid").AddComponent<Grid>();
            var ground=new GameObject("Ground");
            ground.transform.SetParent(board.transform,false);
            client.map=ground.AddComponent<Tilemap>();
            client.map.tileAnchor=Vector3.zero;
            ground.AddComponent<TilemapRenderer>();
            client.cells=ground.AddComponent<TilemapCollider2D>();
            var t=new Texture2D(64,64,TextureFormat.RGBA32,false);
            var colors=new Color32[4096];
            for(int y=8;y<56;y++)for(int x=8;x<56;x++){
                bool hole=x>=19&&x<45&&y>=19&&y<45;
                colors[y*64+x]=new Color32(111,180,197,hole?(byte)0:x>=40?(byte)200:(byte)255);
            }
            t.SetPixels32(colors);t.Apply();
            string file=assets+"/Region.png";
            File.WriteAllBytes(file,t.EncodeToPNG());UnityEngine.Object.DestroyImmediate(t);
            AssetDatabase.ImportAsset(file,ImportAssetOptions.ForceSynchronousImport);
            var importer=(TextureImporter)AssetImporter.GetAtPath(file);
            importer.textureType=TextureImporterType.Sprite;
            importer.spriteImportMode=SpriteImportMode.Single;
            importer.textureCompression=TextureImporterCompression.Uncompressed;
            importer.isReadable=true;
            importer.spritePixelsPerUnit=16;importer.mipmapEnabled=false;
            importer.SaveAndReimport();
            var item=ScriptableObject.CreateInstance<Tile>();
            item.sprite=AssetDatabase.LoadAssetAtPath<Sprite>(file);
            if(!item.sprite)throw new InvalidOperationException("Missing sprite");
            item.flags=TileFlags.None;item.colliderType=Tile.ColliderType.Sprite;
            AssetDatabase.CreateAsset(item,assets+"/Region.asset");
            client.tile=item;
        }
        else if(label=="tileedits"){
            var board=new GameObject("Grid").AddComponent<Grid>();
            var map=new GameObject("Ground").AddComponent<Tilemap>();map.transform.SetParent(board.transform,false);
            var client=new GameObject("Client").AddComponent<BoardTrial>();
            client.map=map;client.target=map.gameObject.AddComponent<TilemapRenderer>();
            var items=new Tile[3];
            for(int i=0;i<3;i++){
                var t=new Texture2D(8,8,TextureFormat.RGBA32,false);
                t.SetPixels(Enumerable.Repeat(new Color((i+1)*.25f,.75f,.25f,1),64).ToArray());t.Apply();
                string file=assets+"/Tile"+i+".png";
                File.WriteAllBytes(file,t.EncodeToPNG());UnityEngine.Object.DestroyImmediate(t);
                AssetDatabase.ImportAsset(file,ImportAssetOptions.ForceSynchronousImport);
                var importer=(TextureImporter)AssetImporter.GetAtPath(file);
                importer.textureType=TextureImporterType.Sprite;importer.spriteImportMode=SpriteImportMode.Single;
                importer.spritePixelsPerUnit=8;importer.mipmapEnabled=false;importer.SaveAndReimport();
                var item=ScriptableObject.CreateInstance<Tile>();
                item.sprite=AssetDatabase.LoadAssetAtPath<Sprite>(file);
                if(!item.sprite)throw new InvalidOperationException("Missing sprite");
                item.flags=i==0?TileFlags.None:i==1?TileFlags.LockColor:TileFlags.LockTransform;
                item.colliderType=i==0?Tile.ColliderType.Grid:i==1?Tile.ColliderType.None:Tile.ColliderType.Sprite;
                AssetDatabase.CreateAsset(item,assets+"/Piece"+i+".asset");
                items[i]=item;
            }
            client.a=items[0];client.b=items[1];client.c=items[2];
            client.ticker=ScriptableObject.CreateInstance<TickerTile>();
            client.ticker.icons=items.Select(i=>i.sprite).ToArray();
            AssetDatabase.CreateAsset(client.ticker,assets+"/Ticker.asset");
        }
        AssetDatabase.SaveAssets();
        if(!EditorSceneManager.SaveScene(scene,source))throw new InvalidOperationException("Cannot save "+label);
        var dir=Path.Combine(root,label);
        var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
            mode=PolySpecs.Editor.BuildMode.Standalone,gameView=true,packageId="dev.polyspecs.tests."+label,
            extension=Path.GetFullPath("Inputs/CellTrace.js"),apiUsageFrame=-1
        });
        File.WriteAllText(Path.Combine(dir,"analysis.json"),Newtonsoft.Json.JsonConvert.SerializeObject(report));
        if(!report.accepted||!report.signatureVerified||report.packageBytes>25000000)
            throw new InvalidOperationException(label+" failed export. See "+dir+"/analysis.json");
        receipts.Add(new{label,report.packageBytes,report.methods,report.sha256});
    }
    var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
        scenes=scenes,locationPathName=root+"/Cells.app",target=BuildTarget.StandaloneOSX,
        extraScriptingDefines=new[]{"POLYSPECS_CELL_PLAYER"},options=BuildOptions.StrictMode
    });
    if(result.summary.result!=BuildResult.Succeeded||result.summary.totalErrors!=0)
        throw new InvalidOperationException("Unity reference build failed "+result.summary.result);
    return new{dir=root,receipts};
}finally{
    if(string.IsNullOrEmpty(path))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    else EditorSceneManager.OpenScene(path,OpenSceneMode.Single);
    if(!AssetDatabase.DeleteAsset(assets))throw new InvalidOperationException("Failed to remove temporary board assets.");
}
