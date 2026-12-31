using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;
using Unity.Collections;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using static PolySpecs.Editor.Format;
using PS=UnityEngine.ParticleSystem;

namespace PolySpecs.Editor
{
    internal sealed partial class AssetCompiler
    {
        // Keep original vertex indices. ParticleSystemRenderer selects a
        // mesh per particle, while the batch supplies the material and tint.
        internal JObject ParticleModel(Mesh mesh)
        {
            if(!mesh||mesh.vertexCount<3||mesh.vertexCount>65535||mesh.subMeshCount!=1||
                mesh.GetTopology(0)!=MeshTopology.Triangles||mesh.GetIndexCount(0)==0||
                mesh.GetIndexCount(0)>393216)return null;
            using var data=MeshUtility.AcquireReadOnlyMeshData(mesh);
            var model=data[0];
            int count=model.vertexCount;
            using var points=new NativeArray<Vector3>(count,Allocator.Temp);
            using var normals=new NativeArray<Vector3>(count,Allocator.Temp);
            using var uvs=new NativeArray<Vector2>(count,Allocator.Temp);
            using var indices=new NativeArray<int>(model.GetSubMesh(0).indexCount,Allocator.Temp);
            model.GetVertices(points);
            if(model.HasVertexAttribute(VertexAttribute.Normal))model.GetNormals(normals);
            if(model.HasVertexAttribute(VertexAttribute.TexCoord0))model.GetUVs(0,uvs);
            model.GetIndices(indices,0,true);
            var index=new ushort[indices.Length];
            for(int k=0;k<index.Length;k++)index[k]=checked((ushort)indices[k]);
            var id=Store(mesh.name,points.ToArray(),normals.ToArray(),uvs.ToArray(),index);
            var result=new JObject{{"id",id},{"radius",mesh.bounds.center.magnitude+mesh.bounds.extents.magnitude}};
            if(model.HasVertexAttribute(VertexAttribute.Color)){
                using var colors=new NativeArray<Color32>(count,Allocator.Temp);
                model.GetColors(colors);
                if(colors.Any(v=>v.r!=255||v.g!=255||v.b!=255||v.a!=255)){
                    var bytes=new byte[count*4];
                    for(int k=0;k<count;k++){
                        var c=colors[k];
                        bytes[4*k]=c.r;bytes[4*k+1]=c.g;bytes[4*k+2]=c.b;bytes[4*k+3]=c.a;
                    }
                    result["colors"]=Convert.ToBase64String(bytes);
                    report.assets["particle-colors/"+mesh.name+"/"+id.Substring(0,12)]=bytes.Length;
                }
            }
            return result;
        }
    }

    internal sealed partial class SceneCompiler
    {
        void ParticleModels(JObject em,ParticleSystemRenderer renderer,List<string> gaps)
        {
            var count=renderer.meshCount;
            if(count<1||count>16){
                gaps.Add("use between one and sixteen source meshes, showing billboards");
                return;
            }
            var shapes=new Mesh[count];
            var weights=new float[4];
            renderer.GetMeshes(shapes);
            bool weighted=renderer.meshDistribution==ParticleSystemMeshDistribution.NonUniformRandom;
            renderer.GetMeshWeightings(weights);
            em["meshWeights"]=new JArray(weights);
            var list=new JArray();
            foreach(var mesh in shapes){
                var model=assets.ParticleModel(mesh);
                if(model==null){
                    gaps.Add("use a single triangle submesh under 65,536 vertices and 131,073 triangles per source, showing billboards");
                    return;
                }
                if(weighted)model["weight"]=list.Count<weights.Length?Mathf.Max(0,weights[list.Count]):1f;
                list.Add(model);
            }
            data["particleModels"]=true;
            em["models"]=list;
            if((long)shapes.Max(x=>x.vertexCount)*(int)em["capacity"]>131072||
                (long)shapes.Max(x=>x.GetIndexCount(0))*(int)em["capacity"]>786432)
                gaps.Add("per-emitter mesh budget of 131,072 vertices and 262,144 triangles per frame");
            if(renderer.sharedMaterials.Length>1)gaps.Add("first material only");
        }

        void ParticleContacts(JObject em,PS system,List<string> gaps,bool readContacts=false,bool readTriggers=false)
        {
            var hit=system.collision;
            var trigger=system.trigger;
            if(Standalone&&em["overlap"]==null&&(readTriggers||trigger.enabled||trigger.colliderCount>0)){
                data["particleTriggers"]=true;
                var bounds=new JArray();
                for(int i=0;i<trigger.colliderCount;i++){
                    var component=trigger.GetCollider(i);
                    if(component&&!(component is Collider)&&!(component is Collider2D))gaps.Add("trigger slot without a Collider");
                    bounds.Add(Reference(component,system.name+".trigger["+i+"]"));
                }
                em["overlap"]=new JObject{
                    {"enabled",trigger.enabled},{"inside",(int)trigger.inside},{"outside",(int)trigger.outside},
                    {"enter",(int)trigger.enter},{"exit",(int)trigger.exit},{"radiusScale",trigger.radiusScale},
                    {"colliderQueryMode",(int)trigger.colliderQueryMode},{"colliders",bounds}
                };
            }
            if(live||em["contacts"]!=null||!hit.enabled&&!readContacts)return;
            bool world=hit.type==ParticleSystemCollisionType.World;
            if(world&&hit.mode==ParticleSystemCollisionMode.Collision2D)data["queries2D"]=true;
            var contacts=new JObject{
                {"enabled",hit.enabled},{"world",world},{"radiusScale",hit.radiusScale},
                {"mode",(int)hit.mode},
                {"maxCollisionShapes",hit.maxCollisionShapes},{"quality",(int)hit.quality},{"voxelSize",hit.voxelSize},
#pragma warning disable 0618
                {"enableInteriorCollisions",hit.enableInteriorCollisions},
#pragma warning restore 0618
                {"colliderForce",hit.colliderForce},
                {"multiplyColliderForceByCollisionAngle",hit.multiplyColliderForceByCollisionAngle},
                {"multiplyColliderForceByParticleSize",hit.multiplyColliderForceByParticleSize},
                {"multiplyColliderForceByParticleSpeed",hit.multiplyColliderForceByParticleSpeed},
                {"bounce",Range(hit.bounce)},{"dampen",Range(hit.dampen)},{"lifetimeLoss",Range(hit.lifetimeLoss)},
                {"mask",hit.collidesWith.value},{"dynamic",hit.enableDynamicColliders},
                {"minKillSpeed",hit.minKillSpeed},{"maxKillSpeed",hit.maxKillSpeed},
                {"messages",hit.sendCollisionMessages}
            };
            if(!world||hit.planeCount>0){
                var ids=new JArray();
                for(int i=0;i<hit.planeCount;i++){
                    var plane=hit.GetPlane(i);
                    int id=Id(plane);
                    if(plane&&id==0)gaps.Add("collision plane outside the export");
                    ids.Add(id);
                }
                contacts["planes"]=ids;
            }
            if(world&&hit.quality!=ParticleSystemCollisionQuality.High)gaps.Add("voxel contacts reuse static planes and may differ on moving geometry or under a shared query budget");
            em["contacts"]=contacts;
            data["particleContacts"]=true;
            if(world)data["sweeps"]=true;
        }
    }
}
