using UnityEngine;
using System.IO;
using UnityEngine.SceneManagement;
var scene=SceneManager.GetActiveScene();
var view=Camera.main;
var frame=RenderTexture.GetTemporary(1536,1536,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.sRGB,4);
var previous=RenderTexture.active;
var old=view.targetTexture;
var image=new Texture2D(frame.width,frame.height,TextureFormat.RGB24,false);
try
{
    view.targetTexture=frame;
    view.Render();
    RenderTexture.active=frame;
    image.ReadPixels(new Rect(0,0,frame.width,frame.height),0,0);
    image.Apply();
    var dir=Path.GetFullPath("Screenshots");
    Directory.CreateDirectory(dir);
    var file=Path.Combine(dir,scene.name.Replace(" ","-").ToLowerInvariant()+".png");
    File.WriteAllBytes(file,image.EncodeToPNG());
    return file;
}
finally
{
    view.targetTexture=old;
    RenderTexture.active=previous;
    RenderTexture.ReleaseTemporary(frame);
    Object.DestroyImmediate(image);
}
