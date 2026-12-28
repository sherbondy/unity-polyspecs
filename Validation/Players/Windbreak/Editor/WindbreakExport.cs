using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/Windbreak/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Windbreak project.");
var lastPath = last.path;
const string source = "Assets/WindbreakClient.unity";
const string client="Windbreak";
var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
bool saved = false;
string materials="Assets/Dunes"+Guid.NewGuid().ToString("N");
if(string.IsNullOrEmpty(AssetDatabase.CreateFolder("Assets",materials.Substring(7))))
    throw new InvalidOperationException("Expected a scratch material folder.");
try
{
    var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";
    cam.orthographic=true;
    cam.orthographicSize=9f;
    cam.transform.position=new Vector3(0,12,-9);
    cam.transform.LookAt(Vector3.zero);
    cam.clearFlags=CameraClearFlags.SolidColor;
    cam.backgroundColor=new Color(.02f,.06f,.1f);
    var sun=new GameObject("Sun").AddComponent<Light>();
    sun.type=LightType.Directional;
    sun.transform.rotation=Quaternion.Euler(60,25,0);
    var game=new GameObject("Client").AddComponent<WindbreakTrial>();
    var layers=new TerrainLayer[4];
    var colors=new[]{new Color(.07f,.47f,.4f),new Color(.82f,.78f,.7f),new Color(.1f,.2f,.5f),new Color(.65f,.4f,.4f)};
    for(int i=0;i<4;i++)
    {
        var texture=new Texture2D(4,4,TextureFormat.RGBA32,false,false);
        texture.name="Pattern "+i;
        for(int y=0;y<4;y++)for(int x=0;x<4;x++)
            texture.SetPixel(x,y,Color.Lerp(colors[i],Color.white,.025f*((x+2*y+i)%4)));
        texture.Apply(false,true);
        AssetDatabase.CreateAsset(texture,materials+"/Color"+i+".asset");
        var layer=new TerrainLayer{tileSize=new Vector2(2+i,.5f+i),tileOffset=new Vector2(.5f,-.25f),
            diffuseTexture=texture,name="Stratum "+i};
        AssetDatabase.CreateAsset(layer,materials+"/Layer"+i+".terrainlayer");
        layers[i]=layer;
    }
    var grid=new TerrainData{heightmapResolution=33,alphamapResolution=64,
        baseMapResolution=128,size=new Vector3(16,2,16),terrainLayers=layers,name="Dunes"};
    var paints=new float[64,64,4];
    for(int y=0;y<64;y++)for(int x=0;x<64;x++)
    {
        int band=(x/16+3*(y/16))%4;
        paints[y,x,band]=.6f;
        paints[y,x,(band+1)%4]=.4f;
    }
    grid.SetAlphamaps(0,0,paints);
    AssetDatabase.CreateAsset(grid,materials+"/Dunes.asset");
    var trunk=GameObject.CreatePrimitive(PrimitiveType.Cube);
    trunk.name="Marker tree";
    trunk.transform.localScale=new Vector3(.35f,1.5f,.35f);
    var material=new Material(Shader.Find("Standard")){color=new Color(.12f,.42f,.23f)};
    AssetDatabase.CreateAsset(material,materials+"/Bark.mat");
    trunk.GetComponent<MeshRenderer>().sharedMaterial=material;
    var model=PrefabUtility.SaveAsPrefabAsset(trunk,materials+"/Marker.prefab");
    UnityEngine.Object.DestroyImmediate(trunk);
    if(!model)throw new InvalidOperationException("Tree prototype could not be saved.");
    grid.treePrototypes=new[]{new TreePrototype{prefab=model}};
    grid.RefreshPrototypes();
    TreeInstance Instance(float x,float z,float rotation) => new TreeInstance{
        prototypeIndex=0,position=new Vector3(x,0,z),widthScale=1,heightScale=1,
        color=new Color32(230,255,220,255),lightmapColor=new Color32(255,255,255,255),rotation=rotation
    };
    grid.SetTreeInstances(new[]{Instance(.1f,.85f,0),Instance(.92f,.2f,.47f)},true);
    grid.SetDetailResolution(32,8);
    grid.SetDetailScatterMode(DetailScatterMode.InstanceCountMode);
    var grass=new DetailPrototype{
        prototypeTexture=layers[0].diffuseTexture,renderMode=DetailRenderMode.Grass,
        noiseSeed=187,minWidth=.25f,maxWidth=.4f,minHeight=.15f,maxHeight=.3f,useDensityScaling=true
    };
    if(!grass.Validate(out var issue))throw new InvalidOperationException(issue);
    grid.detailPrototypes=new[]{grass};
    var rows=new int[4,4];
    rows[0,0]=2; rows[1,0]=1;rows[1,1]=3;rows[2,2]=2;
    grid.SetDetailLayer(1,2,0,rows);
    AssetDatabase.SaveAssets();
    var tile=Terrain.CreateTerrainGameObject(grid);
    tile.transform.position=new Vector3(-8,0,-8);
    game.source=grid; game.terrain=tile.GetComponent<Terrain>();
    game.ground=tile.GetComponent<TerrainCollider>();
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        textureLimit = 128, extension = Path.GetFullPath("Inputs/WindbreakTrace.js"), apiUsageFrame = -1
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_WINDBREAK_PLAYER" },
        options = UnityEditor.BuildOptions.StrictMode
    });
    if (result.summary.result != UnityEditor.Build.Reporting.BuildResult.Succeeded)
        throw new InvalidOperationException("Reference player failed.");
    File.WriteAllText("Builds/latest-" + client.ToLowerInvariant() + ".txt", dir);
    return new { dir, report.methods, report.packageBytes, report.accepted, report.signatureVerified,
        issues = report.issues.Select(i => i.code).ToArray() };
}
finally
{
    if (string.IsNullOrEmpty(lastPath)) EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if (!AssetDatabase.DeleteAsset(materials)) throw new InvalidOperationException("Could not release procedural materials.");
    if (saved && !AssetDatabase.DeleteAsset(source)) throw new InvalidOperationException("Could not remove the temporary scene.");
}
