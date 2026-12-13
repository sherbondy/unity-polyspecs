using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace PolySpecs.Editor
{
    // Deltas follow the remapped indices of each part. Z is reflected once,
    // exactly like the base vertex buffer. Only affected vertices are stored.
    internal sealed class BlendShapes
    {
        readonly Mesh mesh;
        readonly Vector3[] positions,normals;
        internal readonly JObject metadata;
        internal BlendShapes(Mesh source)
        {
            mesh=source;
            positions=new Vector3[mesh.vertexCount];normals=new Vector3[mesh.vertexCount];
            var names=new JArray();var frames=new JArray();
            for(int i=0;i<mesh.blendShapeCount;i++){
                names.Add(mesh.GetBlendShapeName(i));
                var weights=new JArray();
                for(int j=0;j<mesh.GetBlendShapeFrameCount(i);j++){
                    var weight=mesh.GetBlendShapeFrameWeight(i,j);
                    if(!float.IsFinite(weight))throw new InvalidDataException("Non-finite blend shape weight on "+mesh.name);
                    weights.Add(weight);
                }
                frames.Add(weights);
            }
            metadata=new JObject{{"name",mesh.name},{"vertexCount",mesh.vertexCount},{"names",names},{"frames",frames}};
        }
        static float Peak(Vector3 value)=>Math.Max(Mathf.Abs(value.x),Math.Max(Mathf.Abs(value.y),Mathf.Abs(value.z)));
        static short Quantize(float x,float bound)=>bound==0?(short)0:(short)Mathf.RoundToInt(Mathf.Clamp(x/bound,-1,1)*32767);
        static void Pack(BinaryWriter writer,Vector3 value,float bound){
            writer.Write(Quantize(value.x,bound));writer.Write(Quantize(value.y,bound));writer.Write(Quantize(-value.z,bound));
        }
        internal JObject Slice(IReadOnlyList<int> source)
        {
            var sets=new JArray();
            for(int i=0;i<mesh.blendShapeCount;i++){
                var frames=new JArray();
                for(int j=0;j<mesh.GetBlendShapeFrameCount(i);j++){
                    mesh.GetBlendShapeFrameVertices(i,j,positions,normals,null);
                    float scale=0,normal=0;
                    foreach(int k in source){
                        scale=Math.Max(scale,Peak(positions[k]));normal=Math.Max(normal,Peak(normals[k]));
                    }
                    if(!float.IsFinite(scale)||!float.IsFinite(normal))throw new InvalidDataException("Non-finite blend shape vertex on "+mesh.name);
                    using var stream=new MemoryStream();
                    using var writer=new BinaryWriter(stream);
                    for(int k=0;k<source.Count;k++){
                        int id=source[k];
                        if(Peak(positions[id])==0&&Peak(normals[id])==0)continue;
                        writer.Write((ushort)k);
                        if(scale>0)Pack(writer,positions[id],scale);
                        if(normal>0)Pack(writer,normals[id],normal);
                    }
                    frames.Add(new JObject{{"weight",mesh.GetBlendShapeFrameWeight(i,j)},{"p",scale},{"n",normal},
                        {"delta",Convert.ToBase64String(stream.ToArray())}});
                }
                sets.Add(frames);
            }
            return new JObject{{"sets",sets}};
        }
    }
    internal sealed partial class SceneCompiler
    {
        readonly Dictionary<Mesh,BlendShapes> morphCache=new Dictionary<Mesh,BlendShapes>();
        BlendShapes Morphs(JObject node,SkinnedMeshRenderer renderer)
        {
            var mesh=renderer.sharedMesh;
            if(mesh.blendShapeCount==0)return null;
            if(!morphCache.TryGetValue(mesh,out var shapes)){
                shapes=new BlendShapes(mesh);
                shapes.metadata["id"]=morphCache.Count;
                morphCache.Add(mesh,shapes);
            }
            data["morphs"]=true;
            node["morph"]=new JObject{{"mesh",shapes.metadata},{"weights",new JArray(
                Enumerable.Range(0,mesh.blendShapeCount).Select(i=>renderer.GetBlendShapeWeight(i)))}};
            return shapes;
        }
    }
}
