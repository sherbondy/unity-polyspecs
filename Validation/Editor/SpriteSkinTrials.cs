// Run with 2D Animation 12 in a private sample copy. All geometry stays local.
// Only the aggregate comparison in tools/sprite-skin.mjs is suitable to share.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json;
using Unity.Collections;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.U2D;
using UnityEngine.U2D.Animation;
using PolySpecs.Editor;
using BuildOptions=PolySpecs.Editor.BuildOptions;

if(Application.isPlaying||SceneManager.sceneCount!=1||SceneManager.GetActiveScene().isDirty||
   EditorApplication.isCompiling||EditorUtility.scriptCompilationFailed)
    throw new InvalidOperationException("Run with one clean scene in Edit Mode.");
var original=SceneManager.GetActiveScene().path;
var utility=typeof(SpriteSkin).Assembly.GetType("UnityEngine.U2D.Animation.SpriteSkinUtility",true);
var flags=BindingFlags.Static|BindingFlags.NonPublic|BindingFlags.Public;
var strideOf=utility.GetMethod("GetVertexStreamSize",flags);
var deform=utility.GetMethod("Deform",flags,null,
    new[]{typeof(Sprite),typeof(Matrix4x4),typeof(Transform[]),typeof(NativeArray<byte>)},null);
if(deform==null||strideOf==null)throw new InvalidOperationException("Review 2D Animation version before running this reference.");
var dir=Path.GetFullPath("Builds/SpriteTrials-"+Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(dir);
var summaries=new List<object>();
try{
    foreach(var entry in EditorBuildSettings.scenes.Where(x=>x.enabled)){
        var source=EditorSceneManager.OpenScene(entry.path);
        var rigs=source.GetRootGameObjects().SelectMany(root=>root.GetComponentsInChildren<SpriteSkin>(true)).ToArray();
        if(rigs.Length==0)continue;
        var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
        SceneManager.SetActiveScene(trial);
        try{
            var references=new List<object>();
            int width=Mathf.CeilToInt(Mathf.Sqrt(rigs.Length));
            var camera=new GameObject("Camera").AddComponent<Camera>();
            camera.tag="MainCamera";
            camera.fieldOfView=36;camera.transform.position=new Vector3(0,0,-3.2f);
            for(int k=0;k<rigs.Length;k++){
                // Isolate just the SpriteRenderer and its armature. The full
                // scene has a separate compilation audit. No scripts or audio.
                var src=rigs[k];
                var renderer=src.GetComponent<SpriteRenderer>();
                var sprite=renderer.sprite;
                var holder=new GameObject("Rig "+k).transform;
                float step=1.5f/width;
                holder.position=new Vector3(((k%width)-(width-1)*.5f)*step,((width-1)*.5f-k/width)*step,0);
                holder.localScale=Vector3.one*step*.85f/Mathf.Max(sprite.bounds.size.x,sprite.bounds.size.y,.01f);
                var draw=new GameObject("Sprite "+k).AddComponent<SpriteRenderer>();
                draw.transform.SetParent(holder,false);
                draw.transform.localPosition=-sprite.bounds.center;
                draw.sprite=sprite;draw.color=renderer.color;
                var clones=new Dictionary<Transform,Transform>();
                var parents=new HashSet<Transform>(src.boneTransforms){src.rootBone};
                foreach(var t in src.boneTransforms)if(t.IsChildOf(src.rootBone))
                    for(var a=t;a&&a!=src.rootBone;a=a.parent)parents.Add(a);
                Transform Bone(Transform t){
                    if(clones.TryGetValue(t,out var found))return found;
                    var c=new GameObject(t.name).transform;
                    var parent=t.parent&&parents.Contains(t.parent)?Bone(t.parent):draw.transform;
                    c.SetParent(parent,false);
                    if(parent==draw.transform){
                        c.localPosition=src.transform.InverseTransformPoint(t.position);
                        c.localRotation=Quaternion.Inverse(src.transform.rotation)*t.rotation;
                        c.localScale=(src.transform.worldToLocalMatrix*t.localToWorldMatrix).lossyScale;
                    }else{
                        c.localPosition=t.localPosition;c.localRotation=t.localRotation;c.localScale=t.localScale;
                    }
                    clones[t]=c;
                    return c;
                }
                var joints=src.boneTransforms.Select(Bone).ToArray();
                var rest=joints.Select(t=>t.localRotation).ToArray();
                var driver=draw.gameObject.AddComponent<SpriteSkin>();
                driver.autoRebind=false;
                driver.SetRootBone(Bone(src.rootBone));
                driver.autoRebind=src.autoRebind;
                driver.SetBoneTransforms(joints);
                if(!driver.boneTransforms.SequenceEqual(joints))throw new Exception("Failed to reproduce source bone order");
                int stride=(int)strideOf.Invoke(null,new object[]{sprite});
                int count=sprite.GetVertexCount();
                var samples=new List<object>();
                using(var buffer=new NativeArray<byte>(count*stride,Allocator.Temp)){
                    for(int frame=0;frame<9;frame++){
                        var rotations=new float[joints.Length][];
                        for(int j=0;j<joints.Length;j++){
                            var q=rest[j]*Quaternion.Euler(0,0,frame==0?0:Mathf.Sin(j*1.72f+frame*.7f)*34);
                            joints[j].localRotation=q;
                            rotations[j]=new[]{q.x,q.y,q.z,q.w};
                        }
                        deform.Invoke(null,new object[]{sprite,draw.transform.worldToLocalMatrix,joints,buffer});
                        var bytes=buffer.ToArray();
                        var xyz=new float[count*3];
                        for(int i=0;i<count;i++)Buffer.BlockCopy(bytes,i*stride,xyz,i*12,12);
                        samples.Add(new{rotations,xyz});
                    }
                }
                for(int j=0;j<joints.Length;j++)joints[j].localRotation=rest[j];
                references.Add(new{node=draw.name,samples});
            }
            var folder=Path.Combine(dir,source.name);
            var opts=new BuildOptions{packageId="dev.polyspecs.tests.sprites",includeAudio=false,textureLimit=512};
            var report=LensBuild.Build(folder,opts);
            if(!report.accepted||report.issues.Any(i=>i.code=="PS141"))
                throw new Exception(folder+" "+string.Join(" | ",report.issues.Select(i=>i.code+" "+i.message).Take(5)));
            File.WriteAllText(Path.Combine(folder,"reference.json"),JsonConvert.SerializeObject(references));
            summaries.Add(new{source.name,rigs=rigs.Length,report.packageBytes,report.meshes,report.triangles});
        }finally{
            SceneManager.SetActiveScene(source);
            EditorSceneManager.CloseScene(trial,true);
        }
    }
    if(summaries.Count==0)throw new Exception("No SpriteSkin components in enabled scenes.");
    File.WriteAllText("Builds/latest-sprites.txt",dir);
    return new{dir,summaries};
}finally{
    if(!string.IsNullOrEmpty(original))EditorSceneManager.OpenScene(original);
    else EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
}
