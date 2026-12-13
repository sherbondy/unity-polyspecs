// Run in an isolated project with Unity's local XR Hands HandVisualizer sample open.
// Pose temporary clones only. The vertex clouds in Library are local test inputs.
// Only aggregate error statistics may be added to the PolySpecs repository.
using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using UnityEngine.XR.Hands;
using UnityEngine.XR.Hands.Samples.VisualizerSample;
using Unity.Collections;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Object=UnityEngine.Object;
var source=Object.FindFirstObjectByType<HandVisualizer>();
if(!source||Application.isPlaying)throw new Exception("Open HandVisualizer in Edit Mode.");
var config=new SerializedObject(source);
var original=SceneManager.GetActiveScene();
var temporary=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(temporary);
var baked=new Mesh();
var rows=new JArray();
var file=Path.GetFullPath("Library/PolySpecs-HandSkin.json");
try{
    foreach(int slot in new[]{1,2}){
        var name=slot==1?"Left":"Right";
        int direction=slot==1?1:-1;
        var prefab=(GameObject)config.FindProperty("m_MetaQuest"+name+"HandMesh").objectReferenceValue;
        var instance=Object.Instantiate(prefab);
        var skin=instance.GetComponentInChildren<SkinnedMeshRenderer>(true);
        var mesh=skin.sharedMesh;
        if(mesh.subMeshCount!=1)throw new Exception("Expected one sample submesh");
        var bones=skin.bones;
        var joints=Enumerable.Range(0,26).Select(i=>bones.Single(b=>b.name.EndsWith("_"+XRHandJointIDUtility.FromIndex(i),StringComparison.Ordinal))).ToArray();
        var rest=joints.Select(t=>t.localRotation).ToArray();
        using var data=MeshUtility.AcquireReadOnlyMeshData(mesh);
        using var indices=new NativeArray<int>(data[0].GetSubMesh(0).indexCount,Allocator.Temp);
        data[0].GetIndices(indices,0,true);
        // The bridge assigns vertices in first triangle appearance order.
        var order=indices.ToArray().Distinct().ToArray();
        for(int sample=0;sample<20;sample++){
            float flex=sample%5*.25f;
            for(int i=0;i<26;i++)joints[i].localRotation=rest[i];
            joints[0].SetLocalPositionAndRotation(new Vector3(-.10f*direction,-.075f+.004f*sample,.46f+.013f*Mathf.Sin(sample)),
                Quaternion.Euler(-90+32*Mathf.Sin(sample*.26f),direction*(sample-6)*7,12*sample));
            for(int finger=1;finger<=4;finger++){
                int j=2+5*finger;
                float curl=(sample/5==1&&finger==1)||(sample/5==2&&finger<=2)?0:flex;
                float spread=direction*(2.35f-finger)*(1-curl)*(sample/5==2?13:6);
                joints[j].localRotation=Quaternion.Euler(0,spread,0)*rest[j]*Quaternion.AngleAxis(curl*58,Vector3.right);
                joints[j+1].localRotation=rest[j+1]*Quaternion.AngleAxis(curl*77,Vector3.right);
                joints[j+2].localRotation=rest[j+2]*Quaternion.AngleAxis(curl*52,Vector3.right);
            }
            joints[2].localRotation=Quaternion.Euler(18*flex,direction*(14-33*flex),0)*rest[2];
            joints[3].localRotation=rest[3]*Quaternion.AngleAxis(flex*16,Vector3.right);
            joints[4].localRotation=rest[4]*Quaternion.AngleAxis(flex*34,Vector3.right);
            skin.BakeMesh(baked);
            var vertices=baked.vertices;
            var poses=new JArray();var target=new JArray();
            foreach(var joint in joints){
                Vector3 p=skin.transform.InverseTransformPoint(joint.position);
                Quaternion r=Quaternion.Inverse(skin.transform.rotation)*joint.rotation;
                poses.Add(new JArray(p.x,p.y,p.z,r.x,r.y,r.z,r.w));
            }
            foreach(int i in order){
                var p=vertices[i];target.Add(new JArray(p.x,p.y,p.z));
            }
            rows.Add(new JObject{{"slot",slot},{"sample",sample},{"joints",poses},{"vertices",target}});
        }
    }
    File.WriteAllText(file,rows.ToString(Formatting.None));
    return new{file,poses=rows.Count,vertices=rows.Sum(r=>((JArray)r["vertices"]).Count)};
}finally{
    Object.DestroyImmediate(baked);
    SceneManager.SetActiveScene(original);
    EditorSceneManager.CloseScene(temporary,true);
}
