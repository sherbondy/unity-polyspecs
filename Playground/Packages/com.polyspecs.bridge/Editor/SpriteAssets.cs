using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.U2D;
using UnityEngine.Rendering;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal Action IncludeSpriteObjects;
        internal bool UsesSpriteApi, ReadsSpriteVertices, ReadsSpriteCoordinates, ReadsSpritePhysics, ReadsSpriteTextures;
        internal bool ReadsSpritePadding, ReadsSpritePacking, UsesSpriteBlend, UsesSpriteStreams, ReadsSpriteMasks;

        void SpriteOperation(string type,string name)
        {
            if(type=="U2D.SpriteAtlas")UsesSpriteApi=true;
            if(type=="U2D.SpriteDataAccessExtensions"||type=="U2D.SpriteRendererDataAccessExtensions"||
               type=="BoneWeight"||type=="U2D.SpriteBone"){
                UsesSpriteStreams=UsesSpriteApi=UsesBuffers=UsesValues=true;
                return;
            }
            if(type=="SpriteRenderer" && name.EndsWith("SpriteChangeCallback",StringComparison.Ordinal) ||
               type=="SecondarySpriteTexture") UsesSpriteApi=true;
            if((type=="Sprite"||type=="SpriteRenderer")&&name.Contains("BlendShape")||
               type=="Sprite"&&name=="get_blendShapeCount"){
                UsesSpriteApi=UsesSpriteBlend=true;
                if(name=="GetBlendShapeBuffer")UsesCompute=UsesValues=UsesBuffers=true;
                if(name=="AddBlendShapeFrame"||name=="UpdateBlendShapeFrame"||name=="GetBlendShapeFrame")
                    UsesValues=UsesBuffers=true;
            }
            if(type=="PolygonCollider2D"&&name=="CreateFromSprite")
                UsesSpriteApi=ReadsSpritePhysics=ReadsSpriteMasks=true;
            if(type!="Sprite")return;
            switch(name){
                // These properties are already in the compact material record.
                case "get_texture": case "get_bounds": case "get_pixelsPerUnit":
                case "get_rect": case "get_pivot": case "get_border":return;
                case "Create":UsesPixels=true;break;
                case "get_vertices":ReadsSpriteVertices=true;break;
                case "get_uv":ReadsSpriteCoordinates=true;break;
                case "GetPhysicsShape": case "GetPhysicsShapeCount":
                case "GetPhysicsShapePointCount":case "GetPhysicsOutline":case "GetPhysicsOutlineCount":
                case "GetPhysicsOutlinePointCount":ReadsSpritePhysics=true;break;
                case "GetSecondaryTextureCount": case "GetSecondaryTextures":
                case "get_associatedAlphaSplitTexture":ReadsSpriteTextures=true;break;
                case "GetInnerUVs": case "GetOuterUVs": case "GetPadding":ReadsSpritePadding=true;break;
                case "get_textureRect": case "get_textureRectOffset":
                case "get_packed": case "get_packingMode": case "get_packingRotation":
                case "get_spriteAtlasTextureScale":ReadsSpritePacking=true;break;
                case "GetScriptableObjects": case "GetScriptableObjectsCount":
                case "AddScriptableObject": case "RemoveScriptableObjectAt": case "SetScriptableObjectAt":
                    var include=IncludeSpriteObjects;
                    IncludeSpriteObjects=null;
                    include?.Invoke();
                    break;
            }
            UsesSpriteApi=true;
        }
    }
    internal sealed partial class AssetCompiler
    {
        Func<ScriptableObject,string,JToken> spriteObject;
        internal bool HasSpriteBlend {get;private set;}

        internal void SpriteBlendData(Sprite sprite,int index)
        {
#if UNITY_6000_7_OR_NEWER
            int size=sprite.blendShapeCount;
            if(size==0)return;
            var entries=new JArray();
            for(int i=0;i<size;i++){
                var frames=new JArray();
                for(int j=0;j<sprite.GetBlendShapeFrameCount(i);j++){
                    int count=sprite.GetBlendShapeFrameVertexCount(i,j);
                    using var points=new Unity.Collections.NativeArray<UnityEngine.U2D.SpriteBlendShapeVertex>(
                        count,Unity.Collections.Allocator.Temp);
                    sprite.GetBlendShapeFrame(i,j,points);
                    // Keep all three delta vectors for GetBlendShapeFrame.
                    // A sprite can be edited independently of other sprites
                    // with identical geometry and a shared packed mesh.
                    var values=new JArray();
                    for(int k=0;k<count;k++){
                        var delta=points[k];
                        values.Add(delta.index);
                        values.Add(delta.vertex.x);values.Add(delta.vertex.y);values.Add(delta.vertex.z);
                        values.Add(delta.normal.x);values.Add(delta.normal.y);values.Add(delta.normal.z);
                        values.Add(delta.tangent.x);values.Add(delta.tangent.y);values.Add(delta.tangent.z);
                    }
                    frames.Add(new JObject{{"weight",sprite.GetBlendShapeFrameWeight(i,j)},{"values",values}});
                }
                entries.Add(new JObject{{"name",sprite.GetBlendShapeName(i)},{"frames",frames}});
            }
            sprites[index]["blendChannels"]=entries;
            HasSpriteBlend=true;
#endif
        }
        internal void SpriteObjects(Func<ScriptableObject,string,JToken> reference)
        {
            spriteObject=reference;
            foreach(var pair in spriteCache.ToArray())SpriteObjects(pair.Key,pair.Value);
        }
        // Following an attached asset can in turn discover new sprites
        // or a prefab. Register the sprite index before following references.
        void SpriteObjects(Sprite sprite,int index)
        {
            if(spriteObject==null||!sprite)return;
            uint count=sprite.GetScriptableObjectsCount();
            if(count==0)return;
            var values=new ScriptableObject[count];
            sprite.GetScriptableObjects(values);
            var rows=new JArray();
            foreach(var obj in values)rows.Add(obj?spriteObject(obj,sprite.name):JValue.CreateNull());
            sprites[index]["objects"]=rows;
        }
        static JArray Coordinates(IEnumerable<Vector2> points)
        {
            var data=new JArray();
            foreach(var p in points){data.Add(p.x);data.Add(p.y);}
            return data;
        }
        // These records are only present when translated code reads or edits
        // a sprite's native streams. Quantized rendering data cannot recover
        // the original normals, vertex z, bind poses or unnormalized weights.
        static void SpriteStreams(Sprite sprite,JToken record)
        {
            var channels=new JObject();
            void Store<T>(VertexAttribute id,Func<T,JArray> components) where T:struct
            {
                if(!sprite.HasVertexAttribute(id))return;
                var values=sprite.GetVertexAttribute<T>(id);
                var data=new JArray();
                foreach(var item in values)data.Add(components(item));
                channels[((int)id).ToString()]=data;
            }
            Store<Vector3>(VertexAttribute.Position,p=>new JArray(p.x,p.y,p.z));
            Store<Vector3>(VertexAttribute.Normal,p=>new JArray(p.x,p.y,p.z));
            Store<Vector4>(VertexAttribute.Tangent,p=>new JArray(p.x,p.y,p.z,p.w));
            Store<Color32>(VertexAttribute.Color,p=>new JArray(p.r,p.g,p.b,p.a));
            for(int i=0;i<8;i++)Store<Vector2>(VertexAttribute.TexCoord0+i,p=>new JArray(p.x,p.y));
            Store<BoneWeight>(VertexAttribute.BlendWeight,p=>new JArray(p.weight0,p.weight1,p.weight2,p.weight3,
                p.boneIndex0,p.boneIndex1,p.boneIndex2,p.boneIndex3));
            var matrices=new JArray();
            foreach(var pose in sprite.GetBindPoses()){
                var row=new JArray();
                for(int j=0;j<16;j++)row.Add(pose[j]);
                matrices.Add(row);
            }
            var bones=new JArray();
            foreach(var bone in sprite.GetBones()){
                var p=bone.position;
                var q=bone.rotation;
                var c=bone.color;
                bones.Add(new JObject{{"name",bone.name},{"guid",bone.guid},{"length",bone.length},{"parentId",bone.parentId},
                    {"position",new JArray(p.x,p.y,p.z)},{"rotation",new JArray(q.x,q.y,q.z,q.w)},
                    {"color",new JArray(c.r,c.g,c.b,c.a)}});
            }
            record["streams"]=new JObject{{"channels",channels},{"poses",matrices},{"bones",bones},
                {"indices",new JArray(sprite.GetIndices().ToArray())}};
        }

        internal void SpriteDetails(ScriptCompiler code)
        {
            SpriteRects(true);
            foreach(var pair in spriteCache){
                var sprite=pair.Key;
                var record=sprites[pair.Value];
                if(!sprite)continue;
                // Script reads return exact singles, independently of any
                // quantization of the GPU mesh or texture downscaling.
                if(code.ReadsSpritePadding){
                    var outside=UnityEngine.Sprites.DataUtility.GetOuterUV(sprite);
                    var inside=UnityEngine.Sprites.DataUtility.GetInnerUV(sprite);
                    record["outer"]=new JArray(outside.x,outside.y,outside.z,outside.w);
                    record["inner"]=new JArray(inside.x,inside.y,inside.z,inside.w);
                }
                if(code.UsesSpriteStreams)SpriteStreams(sprite,record);
                if(code.ReadsSpriteVertices&&!code.UsesSpriteStreams)record["vertexPoints"]=Coordinates(sprite.vertices);
                if(code.ReadsSpriteCoordinates&&!code.UsesSpriteStreams)record["uvPoints"]=Coordinates(sprite.uv);
                if(code.ReadsSpritePacking){
                    record["packed"]=sprite.packed;
                    record["packingMode"]=(int)sprite.packingMode;
                    record["packingRotation"]=(int)sprite.packingRotation;
                    record["atlasScale"]=sprite.spriteAtlasTextureScale;
                    if(!sprite.packed||sprite.packingMode!=SpritePackingMode.Tight){
                        var r=sprite.textureRect;
                        record["textureRect"]=new JArray(r.x,r.y,r.width,r.height);
                        var offset=sprite.textureRectOffset;
                        record["textureOffset"]=new JArray(offset.x,offset.y);
                    }
                }
                if(code.ReadsSpritePhysics){
#if UNITY_6000_7_OR_NEWER
                    var outlines=sprite.GetPhysicsOutlineCount();
#else
                    var outlines=sprite.GetPhysicsShapeCount();
#endif
                    var shapes=new JArray();
                    var path=new List<Vector2>();
                    for(int i=0;i<outlines;i++){
                        path.Clear();
#if UNITY_6000_7_OR_NEWER
                        sprite.GetPhysicsOutline(i,path);
#else
                        sprite.GetPhysicsShape(i,path);
#endif
                        shapes.Add(Coordinates(path));
                    }
                    if(shapes.Count>0)record["outlines"]=shapes;
                }
                if(!code.ReadsSpriteTextures)continue;
                if(sprite.associatedAlphaSplitTexture)
                    record["alphaSplit"]=TextureId(sprite.associatedAlphaSplitTexture);
                int count=sprite.GetSecondaryTextureCount();
                if(count==0)continue;
                var layers=new SecondarySpriteTexture[count];
                sprite.GetSecondaryTextures(layers);
                var secondary=new JArray();
                foreach(var layer in layers)secondary.Add(new JArray(layer.name,TextureId(layer.texture)));
                record["secondary"]=secondary;
            }
        }
    }
}
