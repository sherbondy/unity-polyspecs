using System;
using System.Collections.Generic;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        // Keep 2D Animation optional. Export the installed package's identifier
        // for each entry so a clip's bit-encoded key never passes through a
        // float serializer or gets interpolated during a state transition.
        const string SpriteNS="UnityEngine.U2D.Animation.";
        const string LibraryType=SpriteNS+"SpriteLibrary";
        const string ResolverType=SpriteNS+"SpriteResolver";
        static int EntryHash(Type library,string category,string label)
        {
            var hash=library?.GetMethod("GetHashForCategoryAndEntry",BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Static,
                null,new[]{typeof(string),typeof(string)},null);
            if(hash==null)throw new NotSupportedException("This 2D Animation package does not expose the Sprite Library hash mapping.");
            return (int)hash.Invoke(null,new object[]{category,label});
        }

        bool LibraryAsset(ScriptableObject asset,JObject fields)
        {
            var type=asset.GetType();
            if(type.FullName!=SpriteNS+"SpriteLibraryAsset")return false;
            data["libraries"]=true;
            var categories=type.GetMethod("GetCategoryNames");
            var labels=type.GetMethod("GetCategoryLabelNames")??type.GetMethod("GetCategorylabelNames");
            var get=type.GetMethod("GetSprite",new[]{typeof(string),typeof(string)});
            if(categories==null||labels==null||get==null)throw new NotSupportedException("Unknown SpriteLibraryAsset API.");
            var library=type.Assembly.GetType(LibraryType);
            var entries=new JArray();
            foreach(var category in (IEnumerable<string>)categories.Invoke(asset,null))
                foreach(var label in (IEnumerable<string>)labels.Invoke(asset,new object[]{category})){
                    var sprite=(Sprite)get.Invoke(asset,new object[]{category,label});
                    entries.Add(new JArray(category,label,assets.SpriteId(sprite),EntryHash(library,category,label)));
                }
            fields["entries"]=entries;
            return true;
        }

        bool CaptureLibrary(Behaviour driver,JObject n,string path)
        {
            var type=driver.GetType();
            if(type.FullName!=LibraryType&&type.FullName!=ResolverType)return false;
            if(!Standalone)return true;
            data["libraries"]=true;
            using var serialized=new SerializedObject(driver);
            if(type.FullName==ResolverType){
                var key=serialized.FindProperty("m_SpriteHash")?.intValue??0;
                var category=type.GetMethod("GetCategory")?.Invoke(driver,null) as string;
                var label=type.GetMethod("GetLabel")?.Invoke(driver,null) as string;
                if(key==0&&category!=null&&label!=null)
                    key=EntryHash(type.Assembly.GetType(LibraryType),category,label);
                n["resolver"]=new JObject{{"hash",key},{"category",category},{"label",label},{"enabled",driver.enabled}};
                return true;
            }
            var source=type.GetProperty("spriteLibraryAsset")?.GetValue(driver) as ScriptableObject;
            var overrides=new JArray();
            var categories=serialized.FindProperty("m_Library");
            if(categories!=null)for(int i=0;i<categories.arraySize;i++){
                var item=categories.GetArrayElementAtIndex(i);
                string category=item.FindPropertyRelative("m_Name").stringValue;
                var labels=item.FindPropertyRelative("m_CategoryList");
                if(labels==null)throw new NotSupportedException("Unable to read Sprite Library overrides.");
                for(int j=0;j<labels.arraySize;j++){
                    var entry=labels.GetArrayElementAtIndex(j);
                    string label=entry.FindPropertyRelative("m_Name").stringValue;
                    var sprite=entry.FindPropertyRelative("m_Sprite").objectReferenceValue as Sprite;
                    overrides.Add(new JArray(category,label,assets.SpriteId(sprite),EntryHash(type,category,label)));
                }
            }
            n["library"]=new JObject{{"asset",Reference(source,path)},{"overrides",overrides},{"enabled",driver.enabled}};
            return true;
        }
    }
}
