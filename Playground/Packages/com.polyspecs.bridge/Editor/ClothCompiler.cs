using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Newtonsoft.Json.Linq;
using Unity.Collections;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        internal static string FabricBytes(Action<BinaryWriter> store)
        {
            using var buffer=new MemoryStream();
            using(var writer=new BinaryWriter(buffer))store(writer);
            return Convert.ToBase64String(buffer.ToArray());
        }
        internal static void FabricPoint(BinaryWriter writer,Vector3 p)
        {
            if(!float.IsFinite(p.x)||!float.IsFinite(p.y)||!float.IsFinite(p.z))
                throw new InvalidDataException("Cloth positions and normals must be finite.");
            writer.Write(p.x);writer.Write(p.y);writer.Write(p.z);
        }
        internal static int[] FabricMap(IReadOnlyList<Vector3> vertices,int count,out int[] unique)
        {
            // A UV seam can have multiple render vertices but only one
            // simulated point. Keep the original order of first occurrence.
            if(count<3||count>16384)throw new InvalidDataException("Expected 3 to 16,384 simulated vertices per Cloth.");
            if(vertices.Count==count){
                unique=Enumerable.Range(0,count).ToArray();
                return unique;
            }
            var source=new List<int>();
            var map=new Dictionary<Vector3,int>();
            var index=new int[vertices.Count];
            for(int i=0;i<vertices.Count;i++){
                if(!map.TryGetValue(vertices[i],out int p)){
                    map.Add(vertices[i],p=source.Count);
                    source.Add(i);
                }
                index[i]=p;
            }
            if(source.Count!=count)throw new InvalidDataException("The seam mapping does not match Unity's physical vertex count. Weld coincident vertices and reapply constraints.");
            unique=source.ToArray();
            return index;
        }
        void FabricSettings()
        {
            if(!options.native)report.Error("PS357","Cloth","Enable Include native module for cloth simulation.");
            data["fabric"]??=new JObject{
                {"gravity",V(Physics.clothGravity)},{"interCollisionDistance",Physics.interCollisionDistance},
                {"interCollisionStiffness",Physics.interCollisionStiffness},{"interCollisionSettingsToggle",Physics.interCollisionSettingsToggle}};
        }
        void CaptureCloth(JObject node,SkinnedMeshRenderer skin,Cloth c,string path)
        {
            FabricSettings();
            try
            {
                var mesh=skin.sharedMesh;
                if(mesh.blendShapeCount!=0)throw new InvalidDataException("Cloth and blend shapes on one renderer require separate meshes.");
                var coefficients=c.coefficients;
                using var data=MeshUtility.AcquireReadOnlyMeshData(mesh);
                var buffer=data[0];
                using var points=new NativeArray<Vector3>(mesh.vertexCount,Allocator.Temp);
                using var normals=new NativeArray<Vector3>(mesh.vertexCount,Allocator.Temp);
                buffer.GetVertices(points);
                bool haveNormals=buffer.HasVertexAttribute(VertexAttribute.Normal);
                if(haveNormals)buffer.GetNormals(normals);
                var map=FabricMap(points.ToArray(),coefficients.Length,out var source);
                int count=source.Length;
                var triangles=new List<int>();
                var valence=new int[count];
                var accumulated=normals;
                void Add(int j,Vector3 face){
                    if(++valence[j]>256)throw new InvalidDataException("Too many triangles incident on a single vertex.");
                    triangles.Add(j);
                    if(!haveNormals)accumulated[source[j]]+=face.normalized;
                }
                for(int sub=0;sub<mesh.subMeshCount;sub++){
                    var desc=buffer.GetSubMesh(sub);
                    if(desc.topology!=MeshTopology.Triangles||desc.indexCount%3!=0)
                        throw new InvalidDataException("Cloth requires triangle submeshes.");
                    using var ix=new NativeArray<int>(desc.indexCount,Allocator.Temp);
                    buffer.GetIndices(ix,sub,true);
                    for(int i=0;i<ix.Length;i+=3){
                        int a=map[ix[i]],b=map[ix[i+1]],d=map[ix[i+2]];
                        Vector3 face=Vector3.Cross(points[source[b]]-points[source[a]],points[source[d]]-points[source[a]]);
                        if(a==b||a==d||b==d||face.sqrMagnitude<1e-22f)
                            throw new InvalidDataException("Remove collapsed triangles from the cloth mesh.");
                        Add(a,face);Add(b,face);Add(d,face);
                    }
                }
                if(triangles.Count==0||triangles.Count>12*count||valence.Contains(0))
                    throw new InvalidDataException("Remove unused cloth vertices and check the triangle count.");
                var marked=new List<uint>();c.GetSelfAndInterCollisionIndices(marked);
                var indices=new List<uint>();c.GetVirtualParticleIndices(indices);
                var weights=new List<Vector3>();c.GetVirtualParticleWeights(weights);
                if(marked.Any(j=>j>=count)||marked.Distinct().Count()!=marked.Count)
                    throw new InvalidDataException("Review self and inter collision particle selection.");
                if(indices.Count%4!=0||indices.Count>count*64||weights.Count>256)
                    throw new InvalidDataException("Unsupported virtual particle layout.");
                for(int i=0;i<indices.Count;i+=4){
                    if(indices[i]>=count||indices[i+1]>=count||indices[i+2]>=count||indices[i+3]>=weights.Count||
                        indices[i]==indices[i+1]||indices[i]==indices[i+2]||indices[i+1]==indices[i+2])
                        throw new InvalidDataException("Invalid virtual particle indices.");
                }
                if(weights.Any(w=>w.x<0||w.y<0||w.z<0||!(Mathf.Abs(w.x+w.y+w.z-1)<=.001f)))
                    throw new InvalidDataException("Expected barycentric virtual particle weights.");
                var spheres=c.sphereColliders;
                if(c.capsuleColliders.Count(x=>x)*2+spheres.Sum(p=>p.first?(p.second?2:1):0)>32)
                    throw new InvalidDataException("Cloth supports up to 32 collision spheres. Each capsule uses two.");
                var bind=skin.bones.Length==0?null:new SkinData(skin,this,path);
                var root=skin.rootBone?skin.rootBone:skin.transform;
                if(Id(root)==0)throw new InvalidDataException("The cloth root bone lies outside the scene.");
                var renderMap=new List<int[]>();
                node["meshInfo"]=new JObject{{"name",mesh.name},{"vertexCount",mesh.vertexCount}};
                node["skin"]=new JObject{{"bones",new JArray(bind?.boneIds??Array.Empty<int>())},{"root",Id(skin.rootBone)}};
                node["parts"]=assets.MeshParts(mesh,skin.sharedMaterials,path,true,null,null,renderMap);
                node["cloth"]=new JObject{
                    {"enabled",c.enabled},{"count",count},{"faces",triangles.Count/3},
                    {"geometry",FabricBytes(w=>{
                        foreach(int j in source){FabricPoint(w,points[j]);FabricPoint(w,normals[j].normalized);}
                        foreach(int j in triangles)w.Write((ushort)j);
                    })},
                    {"rig",bind?.Slice(source)},
                    {"mapping",new JArray(renderMap.Select(draw=>FabricBytes(w=>{foreach(int j in draw)w.Write((ushort)map[j]);})))},
                    {"coefficients",FabricBytes(w=>{
                        foreach(var limit in coefficients){
                            if(limit.maxDistance<0||!float.IsFinite(limit.maxDistance)||!float.IsFinite(limit.collisionSphereDistance))
                                throw new InvalidDataException("Review cloth motion limits.");
                            w.Write(limit.maxDistance);w.Write(limit.collisionSphereDistance);
                        }
                    })},
                    {"selected",new JArray(marked)},{"indices",new JArray(indices)},
                    {"weights",new JArray(weights.Select(w=>V(w)))},
                    {"capsules",new JArray(c.capsuleColliders.Select(a=>Reference(a,path)))},
                    {"spheres",new JArray(spheres.Select(p=>new JArray(Reference(p.first,path),Reference(p.second,path))))},
                    {"sleepThreshold",c.sleepThreshold},{"bendingStiffness",c.bendingStiffness},{"stretchingStiffness",c.stretchingStiffness},
                    {"damping",c.damping},{"externalAcceleration",V(c.externalAcceleration)},{"randomAcceleration",V(c.randomAcceleration)},
                    {"useGravity",c.useGravity},{"friction",c.friction},{"collisionMassScale",c.collisionMassScale},
                    {"enableContinuousCollision",c.enableContinuousCollision},{"useVirtualParticles",c.useVirtualParticles},
                    {"worldVelocityScale",c.worldVelocityScale},{"worldAccelerationScale",c.worldAccelerationScale},
                    {"clothSolverFrequency",c.clothSolverFrequency},{"stiffnessFrequency",c.stiffnessFrequency},{"useTethers",c.useTethers},
                    {"selfCollisionDistance",c.selfCollisionDistance},{"selfCollisionStiffness",c.selfCollisionStiffness}
                };
            }
            catch(Exception e)when(e is ArgumentException||e is InvalidOperationException||e is InvalidDataException||
                                    e is UnityException||e is NotSupportedException||e is IndexOutOfRangeException){
                report.Error("PS358",path,e.Message);
            }
        }
    }
}
