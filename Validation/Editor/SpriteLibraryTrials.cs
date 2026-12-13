// Private Unity package validation. Exercise real library assets and read
// only sprite-key channels from the clips in the project. No audio is exported.
using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using Newtonsoft.Json;
using UnityEngine;
using UnityEngine.U2D.Animation;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using BuildOptions=PolySpecs.Editor.BuildOptions;

if(Application.isPlaying||SceneManager.GetActiveScene().isDirty||EditorApplication.isCompiling)
    throw new InvalidOperationException("Run in an isolated project in Edit Mode with a clean scene.");
var blank=string.IsNullOrEmpty(SceneManager.GetActiveScene().path);
var previous=blank?EditorSceneManager.OpenScene(EditorBuildSettings.scenes.First(s=>s.enabled).path):SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Libraries-"+Guid.NewGuid().ToString("N"));
var temp=new List<AnimationClip>();
try{
    var assets=AssetDatabase.FindAssets("t:SpriteLibraryAsset",new[]{"Assets"})
        .Select(g=>AssetDatabase.LoadAssetAtPath<SpriteLibraryAsset>(AssetDatabase.GUIDToAssetPath(g))).Where(a=>a).ToArray();
    var clips=AssetDatabase.FindAssets("t:AnimationClip",new[]{"Assets"})
        .Select(g=>AssetDatabase.LoadAssetAtPath<AnimationClip>(AssetDatabase.GUIDToAssetPath(g))).Where(a=>a);
    var tracks=clips.SelectMany(c=>AnimationUtility.GetCurveBindings(c)
        .Where(b=>b.type==typeof(SpriteResolver)&&b.propertyName=="m_SpriteHash")
        .Select(b=>AnimationUtility.GetEditorCurve(c,b))).Where(c=>c!=null&&c.length>0).ToArray();
    var camera=new GameObject("Camera").AddComponent<Camera>();
    camera.tag="MainCamera";camera.transform.position=Vector3.back*3;
    var list=new List<object>();
    int index=0;
    foreach(var a in assets){
        var node=new GameObject("Library "+index);
        var lib=node.AddComponent<SpriteLibrary>();
        lib.spriteLibraryAsset=a;
        var renderer=node.AddComponent<SpriteRenderer>();
        var resolver=node.AddComponent<SpriteResolver>();
        var rows=new List<object>();
        var hashes=new HashSet<int>();
        var extent=.1f;
        using var captured=new SerializedObject(resolver);
        foreach(string category in a.GetCategoryNames())
            foreach(string label in a.GetCategoryLabelNames(category)){
                if(!resolver.SetCategoryAndLabel(category,label)||renderer.sprite!=a.GetSprite(category,label))
                    throw new InvalidOperationException("Sprite Resolver did not select the library entry.");
                var image=renderer.sprite;
                if(image)extent=Mathf.Max(extent,image.bounds.size.magnitude);
                captured.Update();
                int key=captured.FindProperty("m_SpriteHash").intValue;
                hashes.Add(key);
                rows.Add(new{category,label,key,sprite=image?image.name:null});
            }
        if(rows.Count==0)throw new InvalidOperationException("Empty library.");
        int width=Mathf.CeilToInt(Mathf.Sqrt(assets.Length));
        node.transform.localScale=Vector3.one*2.4f/(width*extent);
        node.transform.position=new Vector3(index%width-(width-1)*.5f,(width-1)*.5f-index/width,0)*2.7f/width;
        var curves=tracks.Where(curve=>curve.keys.All(k=>hashes.Contains(BitConverter.SingleToInt32Bits(k.value)))).ToArray();
        if(curves.Length>0){
            var driver=node.AddComponent<Animation>();
            int seq=0;
            foreach(var curve in curves){
                var clip=new AnimationClip{legacy=true,name="Sequence "+seq++};
                temp.Add(clip);
                clip.SetCurve("",typeof(SpriteResolver),"m_SpriteHash",curve);
                driver.AddClip(clip,clip.name);
                if(driver.clip==null)driver.clip=clip;
            }
            driver.playAutomatically=true;
        }
        list.Add(new{node=node.name,rows,tracks=curves.Select(c=>c.keys.Select(k=>BitConverter.SingleToInt32Bits(k.value)).ToArray()).ToArray()});
        index++;
    }
    var report=LensBuild.Build(dir,new BuildOptions{packageId="dev.polyspecs.tests.libraries",includeAudio=false,textureLimit=512});
    if(report.Failed)return new{dir,report.issues};
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(new{list,tracks=tracks.Length}));
    File.WriteAllText("Builds/latest-libraries.txt",dir);
    return new{dir,report.methods,libraries=list.Count,tracks=tracks.Length,matched=temp.Count,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    if(blank)EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    foreach(var clip in temp)UnityEngine.Object.DestroyImmediate(clip);
}
