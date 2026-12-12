using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using UnityEngine;
using static PolySpecs.Editor.Format;
using Object=UnityEngine.Object;

namespace PolySpecs.Editor
{
    // The root already converts Unity units to centimeters. Only change
    // handedness here, by conjugating each inverse bind matrix with diag(1,1,-1,1).
    internal sealed class SkinData
    {
        readonly byte[] weights;
        readonly JArray inverse=new JArray();
        internal readonly int[] boneIds;
        internal SkinData(SkinnedMeshRenderer renderer,SceneCompiler scene,string path)
        {
            var mesh=renderer.sharedMesh;
            var bones=renderer.bones;
            var matrices=new List<Matrix4x4>();
            mesh.GetBindposes(matrices);
            if(bones.Length==0||bones.Length!=matrices.Count||bones.Length>255)
                throw new InvalidDataException("Expected 1–255 bones and one bind pose per bone.");
            boneIds=bones.Select(scene.Id).ToArray();
            if(boneIds.Any(id=>id==0))throw new InvalidDataException("A bone is missing or outside the exported scene.");
            foreach(var matrix in matrices)
            {
                var values=new JArray();
                for(int i=0;i<16;i++)
                {
                    float value=matrix[i];
                    if(!float.IsFinite(value))throw new InvalidDataException("Invalid inverse bind matrix.");
                    values.Add((i/4==2)^(i%4==2)?-value:value);
                }
                inverse.Add(values);
            }
            var counts=mesh.GetBonesPerVertex();
            var all=mesh.GetAllBoneWeights();
            if(counts.Length!=mesh.vertexCount)throw new InvalidDataException("The mesh has no skin weights.");
            weights=new byte[mesh.vertexCount*12];
            int offset=0;
            bool reduced=false;
            for(int i=0;i<counts.Length;i++)
            {
                int count=counts[i];
                if(count>4)reduced=true;
                int used=Math.Min(count,4);
                float sum=0;
                for(int j=0;j<used;j++)sum+=all[offset+j].weight;
                if(sum<=0||!float.IsFinite(sum))throw new InvalidDataException("The mesh has an unweighted vertex.");
                for(int j=0;j<used;j++)
                {
                    var weight=all[offset+j];
                    if((uint)weight.boneIndex>=(uint)bones.Length)throw new InvalidDataException("Bone index out of bounds.");
                    int p=i*12+j*3;
                    int code=Mathf.Clamp(Mathf.RoundToInt(65535*weight.weight/sum),0,65535);
                    weights[p]=(byte)weight.boneIndex;weights[p+1]=(byte)code;weights[p+2]=(byte)(code>>8);
                }
                offset+=count;
            }
            if(reduced)scene.Report.Warn("PS132",path,"Kept the four largest skin weights per vertex and normalized them.");
        }
        internal JObject Slice(IReadOnlyList<int> source)
        {
            var bytes=new byte[source.Count*12];
            for(int i=0;i<source.Count;i++)Buffer.BlockCopy(weights,source[i]*12,bytes,i*12,12);
            return new JObject{{"inverse",inverse},{"weights",Convert.ToBase64String(bytes)}};
        }
        internal static string Digest(JObject record)=>Hash(Encoding.UTF8.GetBytes(record.ToString(Formatting.None))).Substring(0,16);
    }

    internal sealed partial class SceneCompiler
    {
        readonly HashSet<Transform> requiredBones=new HashSet<Transform>();
        internal bool RequiredBone(Transform t)=>requiredBones.Contains(t);
        void CollectBones()
        {
            if(!live)return;
            foreach(var renderer in Object.FindObjectsByType<SkinnedMeshRenderer>(FindObjectsInactive.Include,FindObjectsSortMode.None))
            {
                if(!renderer.gameObject.scene.isLoaded)continue;
                foreach(var bone in renderer.bones)if(bone)requiredBones.Add(bone);
            }
        }
        void Skin(JObject node,SkinnedMeshRenderer renderer,string path)
        {
            var mesh=renderer.sharedMesh;
            node["kind"]="SkinnedMeshRenderer";
            if(mesh.blendShapeCount>0)
                report.Warn("PS133",path,"Morph targets are not included in bone deformation.");
            if(mesh.bindposeCount>0)
            {
                try
                {
                    var skin=new SkinData(renderer,this,path);
                    node["parts"]=assets.MeshParts(mesh,renderer.sharedMaterials,path,true,skin);
                    node["skin"]=new JObject{{"bones",new JArray(skin.boneIds)},{"root",Id(renderer.rootBone)}};
                    return;
                }
                catch(Exception ex)when(ex is InvalidDataException||ex is UnityException||ex is InvalidOperationException)
                {
                    report.Warn("PS131",path,ex.Message);
                }
            }
            var baked=new Mesh{name=mesh.name};
            try{renderer.BakeMesh(baked);node["parts"]=assets.MeshParts(baked,renderer.sharedMaterials,path,true);}
            finally{Object.DestroyImmediate(baked);}
            report.Warn("PS112",path,"Skinned mesh baked at the captured pose. Check bones, weights and hierarchy.");
        }
    }
}
