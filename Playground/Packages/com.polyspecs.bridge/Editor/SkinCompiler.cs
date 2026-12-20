using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.U2D;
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
        void SetInverse(IEnumerable<Matrix4x4> matrices)
        {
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
        }
        void StoreWeight(int vertex,int slot,int index,float weight,float sum)
        {
            if(!float.IsFinite(weight)||weight<0||sum<=0||!float.IsFinite(sum))
                throw new InvalidDataException("Invalid skin weight.");
            if(weight==0)return; // A zero-weight lane may have an unused index.
            if((uint)index>=(uint)inverse.Count)throw new InvalidDataException("Bone index out of bounds.");
            int p=vertex*12+slot*3;
            int code=Mathf.Clamp(Mathf.RoundToInt(65535*weight/sum),0,65535);
            weights[p]=(byte)index;weights[p+1]=(byte)code;weights[p+2]=(byte)(code>>8);
        }
        // Sprite geometry, weights and inverse bind poses are shared asset data.
        // The bone transforms belong to each instance of SpriteSkin instead.
        readonly List<int> collapsed=new List<int>();
        internal SkinData(Sprite sprite,int vertexCount)
        {
            var poses=sprite.GetBindPoses();
            if(poses.Length==0||poses.Length>255)throw new InvalidDataException("Expected 1–255 sprite bind poses.");
            SetInverse(poses);
            var all=sprite.GetVertexAttribute<BoneWeight>(VertexAttribute.BlendWeight);
            if(all.Length!=vertexCount)throw new InvalidDataException("Sprite weight count does not match the vertex buffer.");
            weights=new byte[vertexCount*12];
            for(int i=0;i<vertexCount;i++)
            {
                var w=all[i];
                float sum=w.weight0+w.weight1+w.weight2+w.weight3;
                // Unity's CPU SpriteSkin sums the weighted positions in the
                // renderer's local space. A completely unweighted vertex is
                // therefore the local origin. Use a renderer-space joint and
                // a zero skinned position, preserving the original static mesh.
                if(sum==0&&w.weight0==0&&w.weight1==0&&w.weight2==0&&w.weight3==0&&poses.Length<255)
                {
                    if(collapsed.Count==0)SetInverse(new[]{Matrix4x4.identity});
                    collapsed.Add(i);
                    StoreWeight(i,0,poses.Length,1,1);
                    continue;
                }
                StoreWeight(i,0,w.boneIndex0,w.weight0,sum);
                StoreWeight(i,1,w.boneIndex1,w.weight1,sum);
                StoreWeight(i,2,w.boneIndex2,w.weight2,sum);
                StoreWeight(i,3,w.boneIndex3,w.weight3,sum);
            }
        }
        internal JObject All()
        {
            var data=new JObject{{"inverse",inverse},{"weights",Convert.ToBase64String(weights)}};
            if(collapsed.Count>0)data["collapsed"]=new JArray(collapsed);
            return data;
        }
        internal SkinData(SkinnedMeshRenderer renderer,SceneCompiler scene,string path,Func<Transform,int> resolve=null)
        {
            var mesh=renderer.sharedMesh;
            var bones=renderer.bones;
            var matrices=new List<Matrix4x4>();
            mesh.GetBindposes(matrices);
            if(bones.Length==0||bones.Length!=matrices.Count||bones.Length>255)
                throw new InvalidDataException("Expected 1–255 bones and one bind pose per bone.");
            boneIds=bones.Select(resolve??scene.Id).ToArray();
            if(boneIds.Any(id=>id==0))throw new InvalidDataException("A bone is missing or outside the exported scene.");
            SetInverse(matrices);
            var counts=mesh.GetBonesPerVertex();
            var all=mesh.GetAllBoneWeights();
            if(counts.Length!=mesh.vertexCount)throw new InvalidDataException("The mesh has no skin weights.");
            weights=new byte[mesh.vertexCount*12];
            int offset=0;
            int cap=renderer.quality==SkinQuality.Auto?(int)QualitySettings.skinWeights:(int)renderer.quality;
            if(cap<1)cap=4;
            bool reduced=false;
            for(int i=0;i<counts.Length;i++)
            {
                int count=counts[i];
                if(count>4&&cap>4)reduced=true;
                int used=Math.Min(count,Math.Min(4,cap));
                float sum=0;
                for(int j=0;j<used;j++)sum+=all[offset+j].weight;
                if(sum<=0||!float.IsFinite(sum))throw new InvalidDataException("The mesh has an unweighted vertex.");
                for(int j=0;j<used;j++)
                {
                    var weight=all[offset+j];
                    StoreWeight(i,j,weight.boneIndex,weight.weight,sum);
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
            foreach(var renderer in SceneObjects.Loaded<SpriteRenderer>(FindObjectsInactive.Include))
            {
                if(!renderer.gameObject.scene.isLoaded)continue;
                var component=SpriteDriver(renderer);
                if(component)foreach(var bone in SpriteBones(component))if(bone)requiredBones.Add(bone);
            }
            foreach(var renderer in SceneObjects.Loaded<SkinnedMeshRenderer>(FindObjectsInactive.Include))
            {
                if(!renderer.gameObject.scene.isLoaded)continue;
                foreach(var bone in renderer.bones)if(bone)requiredBones.Add(bone);
            }
        }
        // Keep 2D Animation optional. Only read its public SpriteSkin properties.
        internal const string SpriteDriverType="UnityEngine.U2D.Animation.SpriteSkin";
        internal static Behaviour SpriteDriver(SpriteRenderer renderer)=>
            renderer.GetComponents<MonoBehaviour>().FirstOrDefault(c=>c&&c.GetType().FullName==SpriteDriverType);
        internal static Transform[] SpriteBones(Behaviour c)=>
            c.GetType().GetProperty("boneTransforms")?.GetValue(c) as Transform[]??Array.Empty<Transform>();
        void SpriteRig(JObject node,SpriteRenderer renderer,string path)
        {
            var driver=SpriteDriver(renderer);
            if(!driver)return;
            var type=driver.GetType();
            var bones=SpriteBones(driver);
            var ids=bones.Select(Id).ToArray();
            var sprite=renderer.sprite;
            var root=type.GetProperty("rootBone")?.GetValue(driver) as Transform;
            var count=sprite?sprite.GetBindPoses().Length:0;
            if(ids.Length==0||ids.Length>255||ids.Any(id=>id==0)||!root||Id(root)==0)
            {
                report.Warn("PS141",path,"SpriteSkin has missing or excluded bones. Using the undeformed sprite.");
                return;
            }
            if(sprite&&(count!=ids.Length||assets.sprites[assets.SpriteId(sprite)]["joints"]==null))
                report.Warn("PS141",path,"SpriteSkin and sprite weights do not match. Using the undeformed sprite for this frame.");
            node["spriteRig"]=new JObject{{"initial",assets.SpriteId(sprite)},{"bones",new JArray(ids)},{"root",Id(root)},{"enabled",driver.enabled},
                {"auto",type.GetProperty("autoRebind")?.GetValue(driver) is true},
                {"names",new JArray(bones.Select(b=>b.name))}};
        }
        void Skin(JObject node,SkinnedMeshRenderer renderer,string path)
        {
            var mesh=renderer.sharedMesh;
            node["kind"]="SkinnedMeshRenderer";
            if(renderer.updateWhenOffscreen)node["updateOffscreen"]=true;
            if(renderer.quality!=SkinQuality.Auto)node["skinQuality"]=(int)renderer.quality;
            if(Standalone&&renderer.TryGetComponent(out Cloth cloth)){
                CaptureCloth(node,renderer,cloth,path);
                return;
            }
            var morphs=Morphs(node,renderer);
            if(morphs==null)node["meshInfo"]=new JObject{{"name",mesh.name},{"vertexCount",mesh.vertexCount}};
            // A renderer can refer to a rigged Mesh without assigning
            // joints. Unity then uses the source vertices and any active
            // blend shapes. Optimized Animators keep their own hidden
            // palette and must be recovered before drawing.
            if(mesh.bindposeCount<=1&&renderer.bones.Length==0&&!packedSkins.ContainsKey(renderer))
            {
                var animator=renderer.GetComponentInParent<Animator>(true);
                if(!animator||animator.hasTransformHierarchy){
                    node["parts"]=assets.MeshParts(mesh,renderer.sharedMaterials,path,true,null,morphs);
                    if(renderer.rootBone)node["skin"]=new JObject{{"root",Id(renderer.rootBone)},{"bones",new JArray()}};
                    return;
                }
            }
            if(mesh.bindposeCount>0)
            {
                try
                {
                    var packed=packedSkins.TryGetValue(renderer,out var binding);
                    var skin=packed?new SkinData(binding.copy,this,path,binding.rig.Index):new SkinData(renderer,this,path);
                    node["parts"]=assets.MeshParts(mesh,renderer.sharedMaterials,path,true,skin,morphs);
                    var table=new JObject{{"bones",new JArray(skin.boneIds)},{"root",Id(renderer.rootBone)}};
                    if(packed){
                        table["skeleton"]=Id(binding.rig.source.transform);
                        table["joint"]=binding.rig.Index(binding.copy.rootBone);
                    }
                    node["skin"]=table;
                    return;
                }
                catch(Exception ex)when(ex is InvalidDataException||ex is UnityException||ex is InvalidOperationException)
                {
                    report.Warn("PS131",path,ex.Message);
                }
            }
            else if(morphs!=null){
                node["parts"]=assets.MeshParts(mesh,renderer.sharedMaterials,path,true,null,morphs);
                return;
            }
            if(morphs!=null){
                node.Remove("morph");
                report.Warn("PS133",path,"Invalid bone mapping prevented live blend shapes. This renderer uses the baked pose.");
            }
            var baked=new Mesh{name=mesh.name};
            try{renderer.BakeMesh(baked);node["parts"]=assets.MeshParts(baked,renderer.sharedMaterials,path,true);}
            finally{Object.DestroyImmediate(baked);}
            report.Warn("PS112",path,"Skinned mesh baked at the captured pose. Check bones, weights and hierarchy.");
        }
    }
}
