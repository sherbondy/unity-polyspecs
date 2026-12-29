using System;
using System.Collections.Generic;
using System.IO;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        bool readsSkinAsset,meshChannels,skinValues;
        internal bool SkinBuffers {get;private set;}
        internal bool ChangesSkinBudget {get;private set;}
        internal void RetainSkinBudgets()=>skinValues=UsesMeshes=true;
        internal bool NeedsSkinSource=>skinValues||readsSkinAsset&&meshChannels;

        void SkinOperation(string type,string name)
        {
            if(type=="QualitySettings" && name is ("set_skinWeights" or "set_blendWeights" or "SetQualityLevel" or "IncreaseLevel" or "DecreaseLevel"))
                ChangesSkinBudget=true;
            if(type=="SkinnedMeshRenderer"){
                if(name is "BakeMesh" or "set_sharedMesh" or "set_bones" or "set_quality")skinValues=UsesMeshes=true;
                if(name=="get_sharedMesh")readsSkinAsset=true;
                if(name is "GetVertexBuffer" or "GetPreviousVertexBuffer")
                    SkinBuffers=skinValues=UsesMeshes=UsesBuffers=UsesCompute=UsesValues=true;
            }
            if(type=="BoneWeight1")skinValues=UsesMeshes=UsesBuffers=UsesValues=true;
            if(type!="Mesh")return;
            if(name is "GetBindposes" or "GetAllBoneWeights" or "GetBonesPerVertex" or "SetBindposes" or "SetBoneWeights")
                UsesBuffers=UsesValues=true;
            if(name is "GetBoneWeightBuffer" or "GetBlendShapeBuffer")UsesCompute=UsesBuffers=UsesValues=true;
            switch(name){
                case "get_vertexCount":case "get_blendShapeCount":
                case "GetBlendShapeIndex":case "GetBlendShapeName":
                case "GetBlendShapeFrameWeight":case "GetBlendShapeFrameCount":return;
                case "set_bindposes":case "set_boneWeights":case "AddBlendShapeFrame":case "ClearBlendShapes":
                case "get_bindposes":case "get_bindposeCount":case "GetBindposes":
                case "GetBoneWeightBuffer":case "GetBlendShapeBuffer":case "GetBlendShapeBufferRange":case "get_skinWeightBufferLayout":
                case "GetAllBoneWeights":case "GetBonesPerVertex":case "SetBoneWeights":case "SetBindposes":
                case "get_boneWeights":case "GetBoneWeights":case "GetBlendShapeFrameVertices":
                    skinValues=UsesMeshes=true;
                    break;
            }
            meshChannels=true;
        }
    }

    internal sealed partial class SceneCompiler
    {
        // Draw batches have independent numbering, quantized weights, and
        // only the vertices referenced by their material. A Mesh API read
        // must instead see the complete source and all original submeshes.
        // Retain a single lazy CPU source only for programs that need it.
        void SkinSources(JArray nodes)
        {
            if(!scripts.NeedsSkinSource)return;
            data["skinSources"]=true;
            data["skinLimit"]=(int)QualitySettings.skinWeights;
            if(scripts.SkinBuffers)data["skinBuffers"]=true;
            for(int i=0;i<nodes.Count;i++){
                if((string)nodes[i]["kind"]!="SkinnedMeshRenderer"||
                    !objects[i].TryGetComponent<SkinnedMeshRenderer>(out var renderer)||!renderer.sharedMesh)continue;
                var mesh=renderer.sharedMesh;
                nodes[i]["skinSource"]=EditableId(mesh,renderer.name);
                if(renderer.quality!=SkinQuality.Auto)nodes[i]["skinQuality"]=(int)renderer.quality;
            }
            // Mesh constants can be discovered before later methods request
            // bake data. Add the channels after script reachability settles.
            foreach(var entry in editableIds){
                if(editableMeshes[entry.Value] is not JObject row)continue;
                try{WriteDeformation(entry.Key,row);}
                catch(Exception ex){report.Error("PS174",entry.Key.name,ex.Message);}
            }
        }

        static void WriteDeformation(Mesh mesh,JObject row)
        {
            int layout=(int)mesh.skinWeightBufferLayout;
            if(mesh.bindposeCount==0&&mesh.blendShapeCount==0&&layout==0)return;
            var record=new JObject();
            row["deformation"]=record;
            if(mesh.bindposeCount>0||layout!=0){
                record["layout"]=layout;
                var matrices=new List<Matrix4x4>();
                mesh.GetBindposes(matrices);
                var poses=new JArray();
                foreach(var m in matrices){
                    var rowValues=new JArray();
                    for(int j=0;j<16;j++){
                        if(!float.IsFinite(m[j]))throw new InvalidDataException("Non-finite bind pose.");
                        rowValues.Add(m[j]);
                    }
                    poses.Add(rowValues);
                }
                record["poses"]=poses;
                var counts=mesh.GetBonesPerVertex();
                var weights=mesh.GetAllBoneWeights();
                if(counts.Length==mesh.vertexCount){
                    using var bytes=new MemoryStream();
                    using var writer=new BinaryWriter(bytes);
                    int cursor=0;
                    foreach(byte count in counts){
                        writer.Write(count);
                        for(int j=0;j<count;j++){
                            var weight=weights[cursor++];
                            if(weight.boneIndex<0||weight.boneIndex>65535||
                                !float.IsFinite(weight.weight)||weight.weight<0)
                                throw new InvalidDataException("Invalid bone influence.");
                            writer.Write((ushort)weight.boneIndex);
                            writer.Write(weight.weight);
                        }
                    }
                    if(cursor!=weights.Length)throw new InvalidDataException("Incomplete bone weight table.");
                    record["influences"]=Convert.ToBase64String(bytes.ToArray());
                    // The four-slot API preserves indices even in zero-weight
                    // slots. The packed variable-width view omits these.
                    var legacy=new List<BoneWeight>();
                    mesh.GetBoneWeights(legacy);
                    var padding=new JArray();
                    for(int i=0;i<legacy.Count;i++){
                        var w=legacy[i];
                        if(w.weight0==0&&w.boneIndex0!=0)padding.Add(new JArray(4*i,w.boneIndex0));
                        if(w.weight1==0&&w.boneIndex1!=0)padding.Add(new JArray(4*i+1,w.boneIndex1));
                        if(w.weight2==0&&w.boneIndex2!=0)padding.Add(new JArray(4*i+2,w.boneIndex2));
                        if(w.weight3==0&&w.boneIndex3!=0)padding.Add(new JArray(4*i+3,w.boneIndex3));
                    }
                    if(padding.Count>0)record["padding"]=padding;
                }
            }
            if(mesh.blendShapeCount==0)return;
            // Signed sparse deltas stay in Unity coordinates. In particular,
            // normal and tangent deltas must not be normalized before baking.
            var shapes=new JArray();
            var p=new Vector3[mesh.vertexCount];
            var n=new Vector3[p.Length];
            var t=new Vector3[p.Length];
            for(int i=0;i<mesh.blendShapeCount;i++){
                var frames=new JArray();
                for(int j=0;j<mesh.GetBlendShapeFrameCount(i);j++){
                    mesh.GetBlendShapeFrameVertices(i,j,p,n,t);
                    using var bytes=new MemoryStream();
                    using var writer=new BinaryWriter(bytes);
                    for(int k=0;k<p.Length;k++){
                        if(p[k].Equals(Vector3.zero)&&n[k].Equals(Vector3.zero)&&t[k].Equals(Vector3.zero))continue;
                        writer.Write(k);
                        WriteVector(writer,p[k]);WriteVector(writer,n[k]);WriteVector(writer,t[k]);
                    }
                    frames.Add(new JArray(mesh.GetBlendShapeFrameWeight(i,j),Convert.ToBase64String(bytes.ToArray())));
                }
                shapes.Add(new JObject{{"name",mesh.GetBlendShapeName(i)},{"frames",frames}});
            }
            record["shapes"]=shapes;
        }

        static void WriteVector(BinaryWriter writer,Vector3 p)
        {
            if(!float.IsFinite(p.x)||!float.IsFinite(p.y)||!float.IsFinite(p.z))
                throw new InvalidDataException("Invalid blend shape delta.");
            writer.Write(p.x);writer.Write(p.y);writer.Write(p.z);
        }
    }
}
