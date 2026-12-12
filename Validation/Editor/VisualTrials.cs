using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Checks;
using PolySpecs.Editor;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using Object=UnityEngine.Object;
var current=SceneManager.GetActiveScene();
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var folder=Path.GetFullPath("Builds/Images-"+System.Guid.NewGuid().ToString("N"));
var generated=new List<Object>();
T Remember<T>(T resource) where T:Object{generated.Add(resource);return resource;}
try
{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.fieldOfView=36;cam.transform.position=new Vector3(0,0,-3);
    cam.clearFlags=CameraClearFlags.SolidColor;cam.backgroundColor=new Color(.15f,.15f,.15f);
    var sun=new GameObject("Key").AddComponent<Light>();sun.type=LightType.Directional;sun.intensity=1;
    var driver=new GameObject("Reference").AddComponent<VisualProbe>();
    var texture=Remember(new Texture2D(64,64,TextureFormat.RGBA32,false){name="Quadrants",filterMode=FilterMode.Point});
    driver.original=texture;
    var palette=new[]{Color.blue,Color.yellow,Color.red,Color.green};
    for(int y=0;y<64;y++)for(int x=0;x<64;x++)texture.SetPixel(x,y,palette[x/32+y/32*2]);
    texture.Apply();
    var flat=Remember(new Material(Shader.Find("Universal Render Pipeline/Unlit")){mainTexture=texture});
    var lit=Remember(new Material(Shader.Find("Universal Render Pipeline/Lit")){mainTexture=texture});
    MeshRenderer Panel(string name,float x,float y,Material mat)
    {
        var go=GameObject.CreatePrimitive(PrimitiveType.Quad);
        Object.DestroyImmediate(go.GetComponent<Collider>());
        go.name=name;go.transform.position=new Vector3(x,y,0);go.transform.localScale=Vector3.one*.48f;
        var renderer=go.GetComponent<MeshRenderer>();renderer.sharedMaterial=mat;return renderer;
    }
    driver.sharedA=Panel("Top left",-.56f,.29f,flat);
    driver.sharedB=Panel("Top middle",0,.29f,flat);
    driver.tiled=Panel("Bottom left",-.56f,-.29f,flat);
    driver.pbr=Panel("Bottom middle",0,-.29f,lit);
    Sprite Make(Rect r)=>Remember(Sprite.Create(texture,r,Vector2.one*.5f,64,0,SpriteMeshType.FullRect));
    driver.frames=Enumerable.Range(0,4).Select(i=>Make(new Rect((i%2)*32,(i/2)*32,32,32))).ToArray();
    var still=new GameObject("Full sprite").AddComponent<SpriteRenderer>();
    still.sprite=Make(new Rect(0,0,64,64));still.transform.position=new Vector3(.56f,.29f,0);still.transform.localScale=Vector3.one*.48f;
    driver.animated=new GameObject("Empty sprite").AddComponent<SpriteRenderer>();
    driver.animated.transform.position=new Vector3(.56f,-.29f,0);driver.animated.transform.localScale=Vector3.one*.96f;
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.visual",extension="../Validation/Interop/VisualTrace.js"};
    var report=LensBuild.Build(folder,options);
    File.WriteAllText("Builds/latest-visual.txt",folder);
    return new {folder,report.accepted,report.meshes,report.textures,report.methods,report.issues,report.packageBytes};
}
finally
{
    SceneManager.SetActiveScene(current);
    EditorSceneManager.CloseScene(scene,true);
    for(int i=generated.Count-1;i>=0;i--)Object.DestroyImmediate(generated[i]);
}
