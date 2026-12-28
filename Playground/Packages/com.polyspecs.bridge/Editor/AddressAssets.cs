using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEditor.U2D;
using UnityEngine;
using UnityEngine.U2D;
using static PolySpecs.Editor.Format;
using Object = UnityEngine.Object;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        readonly Dictionary<SpriteAtlas,JObject> sheets = new Dictionary<SpriteAtlas,JObject>();

        // Read the artist's packable inputs directly. Packing mutates the
        // project's atlas caches and can require a particular active target.
        // The renderer uses the same sprite IDs as SpriteRenderer and UI.
        static IEnumerable<Sprite> Members(SpriteAtlas atlas)
        {
            var seen = new HashSet<Sprite>();
            var bases = new HashSet<SpriteAtlas>();
            while(atlas.isVariant){
                if(!bases.Add(atlas)||!(atlas=atlas.GetMasterAtlas()))
                    throw new NotSupportedException("Set a master atlas for every sprite variant.");
            }
            foreach(var packable in atlas.GetPackables()){
                if(!packable)continue;
                if(packable is Sprite single){
                    if(seen.Add(single))yield return single;
                    continue;
                }
                var path=AssetDatabase.GetAssetPath(packable);
                if(string.IsNullOrEmpty(path))continue;
                var paths=AssetDatabase.IsValidFolder(path)?
                    AssetDatabase.FindAssets("t:Texture2D",new[]{path}).Select(g=>AssetDatabase.GUIDToAssetPath(g))
                        .Distinct().OrderBy(p=>p,StringComparer.Ordinal).AsEnumerable():new[]{path};
                foreach(var file in paths)
                    foreach(var sprite in AssetDatabase.LoadAllAssetRepresentationsAtPath(file).OfType<Sprite>())
                        if(sprite&&seen.Add(sprite))yield return sprite;
            }
        }

        // GetSprites enumerates packed keys. These need not be in import
        // order, even for equal-sized images. Bind by GUID and local ID so
        // two artists can use the same sprite name in different textures.
        static Sprite[] AtlasMembers(SpriteAtlas atlas)
        {
            var items=Members(atlas).ToArray();
            if(items.Length<2)return items;
            using var description=new SerializedObject(atlas);
            var keys=description.FindProperty("m_EditorData.packedSpriteRenderDataKeys");
            if(keys==null||!keys.isArray||keys.arraySize!=items.Length)return items;
            var lookup=new Dictionary<(string,long),Sprite>();
            foreach(var sprite in items){
                if(!AssetDatabase.TryGetGUIDAndLocalFileIdentifier(sprite,out string id,out long local))return items;
                lookup[(id,local)]=sprite;
            }
            var packed=new Sprite[items.Length];
            for(int i=0;i<items.Length;i++){
                var pair=keys.GetArrayElementAtIndex(i);
                var guid=pair.FindPropertyRelative("first");
                var file=pair.FindPropertyRelative("second");
                if(guid==null||file==null||file.propertyType!=SerializedPropertyType.Integer)return items;
#if UNITY_6000_7_OR_NEWER
                if(guid.propertyType!=SerializedPropertyType.GUID)return items;
                var key=(guid.guidValue.ToString(),file.longValue);
#else
                if(guid.type!="GUID")return items;
                using var part=guid.Copy();
                var words=new uint[4];
                for(int j=0;j<4;j++){
                    if(!part.Next(j==0)||part.depth!=guid.depth+1||part.propertyType!=SerializedPropertyType.Integer)return items;
                    words[j]=unchecked((uint)part.longValue);
                }
                var key=(new UnityEditor.GUID(words[0],words[1],words[2],words[3]).ToString(),file.longValue);
#endif
                if(!lookup.TryGetValue(key,out packed[i]))return items;
                lookup.Remove(key);
            }
            return packed;
        }

        JObject Sheet(SpriteAtlas atlas)
        {
            if(sheets.TryGetValue(atlas,out var cached))return cached;
            scripts.UsesSpriteApi=true;
            var entries=data["spriteAtlases"] as JArray;
            if(entries==null)data["spriteAtlases"]=entries=new JArray();
            int index=entries.Count;
            var record=new JObject{{"name",atlas.name},{"tag",atlas.tag},{"variant",atlas.isVariant},
                {"sprites",new JArray(AtlasMembers(atlas).Select(assets.SpriteId))}};
            entries.Add(record);
            return sheets[atlas]=new JObject{{"$spriteAtlas",index}};
        }

        static JArray ResourceTypes(Object asset)
        {
            var types=new JArray();
            if(asset is SceneAsset)types.Add("ResourceManagement.ResourceProviders.SceneInstance");
            else for(Type t=asset.GetType();t!=null&&typeof(Object).IsAssignableFrom(t);t=t.BaseType)types.Add(TypeKey(t));
            return types;
        }

        // Representations share the entry's catalog keys and dependency set.
        // The player's bundled sub-assets follow signed local file IDs,
        // while AssetDatabase can enumerate a sheet in slice order. A single
        // sprite and a sliced sheet both have a Texture2D main asset.
        static long SubAssetOrder(Object asset) =>
            asset && AssetDatabase.TryGetGUIDAndLocalFileIdentifier(asset,out string _,out long id)?id:long.MaxValue;

        void CaptureRepresentations(SupplyEntry item,Object main)
        {
            if(main is SceneAsset||main is SpriteAtlas||main is AudioClip||main is TextAsset)return;
            var parts=new JArray();
            foreach(var part in AssetDatabase.LoadAllAssetRepresentationsAtPath(item.path).OrderBy(SubAssetOrder)){
                if(!part||part==main||part is Component||part is GameObject||
                    (part.hideFlags&HideFlags.HideInHierarchy)!=0)continue;
                if(!AddressableObject(part))continue;
                parts.Add(new JObject{{"name",part.name},{"types",ResourceTypes(part)},
                    {"asset",Reference(part,"Addressables/"+item.primary+"["+part.name+"]")}});
            }
            if(parts.Count!=0)item.row["parts"]=parts;
        }

        static bool AddressableObject(Object value)=>
            value is SceneAsset or GameObject or Texture2D or Material or Sprite or SpriteAtlas or
                ScriptableObject or AudioClip or Mesh or AnimationClip or Font or RuntimeAnimatorController or
                Cubemap or AvatarMask or Avatar or RenderTexture or Texture3D or Texture2DArray or UnityEngine.Video.VideoClip ||
                value?.GetType()==typeof(TextAsset);
    }
}
