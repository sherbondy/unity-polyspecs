// Unity Pipeline smoke test. Creates a temporary additive scene and discards it on completion.
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using System.IO;
var active=SceneManager.GetActiveScene();
var probe=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(probe);
var texture=new Texture2D(512,512,TextureFormat.RGBA32,false){name="Budget probe"};
var material=new Material(Shader.Find("Universal Render Pipeline/Unlit"));
var folder=Path.GetFullPath("Builds/Tests/Texture-"+System.Guid.NewGuid().ToString("N"));
try
{
    var rng=new System.Random(12345);
    var pixels=new Color32[512*512];
    for(int i=0;i<pixels.Length;i++)pixels[i]=new Color32((byte)rng.Next(256),(byte)rng.Next(256),(byte)rng.Next(256),255);
    texture.SetPixels32(pixels);texture.Apply();
    material.mainTexture=texture;
    var shape=GameObject.CreatePrimitive(PrimitiveType.Cube);
    shape.GetComponent<MeshRenderer>().sharedMaterial=material;
    var opts=new PolySpecs.Editor.BuildOptions{mode=BuildMode.GeometryOnly,budgetBytes=360000,textureLimit=512,native=false};
    var report=LensBuild.Build(folder,opts);
    if(!report.accepted||!report.signatureVerified||report.packageBytes>opts.budgetBytes||report.attempts<2||
       report.textureLimit>=512||opts.textureLimit!=512||report.nativeBytes!=0||texture.width!=512)
        throw new System.InvalidOperationException(report.ToJson());
    return new {folder,report.attempts,report.textureLimit,report.packageBytes,report.signatureVerified,report.nativeBytes,authoredWidth=texture.width};
}
finally
{
    SceneManager.SetActiveScene(active);
    EditorSceneManager.CloseScene(probe,true);
    UnityEngine.Object.DestroyImmediate(material);
    UnityEngine.Object.DestroyImmediate(texture);
}
