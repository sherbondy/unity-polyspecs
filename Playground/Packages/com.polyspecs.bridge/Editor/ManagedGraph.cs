using System;
using System.Collections.Generic;
using System.Runtime.CompilerServices;
using Newtonsoft.Json.Linq;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        // SerializeReference IDs belong to one UnityEngine.Object. Two hosts
        // can point to the same editor instance but deserialize separate copies.
        // Never use a game's Equals/GetHashCode to identify a managed instance.
        sealed class ManagedGraph : IEqualityComparer<object>
        {
            internal readonly List<(object item,int parent,string field,string path)> entries=new List<(object,int,string,string)>();
            internal int current=-1;
            readonly UnityEditor.SerializedObject host;
            internal ManagedGraph(UnityEditor.SerializedObject host)=>this.host=host;

            // A newly created component may still expose null in the Editor.
            // Unity's player deserializes serialized strings and collection
            // storage as empty. Ask the field schema, including for list items
            // and managed records. Preserve null object and graph references.
            internal JToken NullField(string path)
            {
                if(host!=null&&!string.IsNullOrEmpty(path)){
                    using var value=host.FindProperty(Property(path));
                    if(value!=null){
                        if(value.propertyType==UnityEditor.SerializedPropertyType.String)return new JValue(string.Empty);
                        if(value.isArray&&value.arraySize==0)return new JArray();
                    }
                }
                return JValue.CreateNull();
            }

            // Keep one path segment per link. A chain of N nodes must not
            // retain N full property paths. Only persistent events actually
            // need to look up a SerializedProperty on the original host.
            internal string Property(string suffix)
            {
                if(current<0)return suffix;
                var segments=new Stack<string>();
                for(int i=current;i>=0;i=entries[i].parent)segments.Push(entries[i].field);
                return string.Concat(segments)+suffix;
            }

            Dictionary<object,int> ids;
            bool IEqualityComparer<object>.Equals(object a,object b)=>ReferenceEquals(a,b);
            int IEqualityComparer<object>.GetHashCode(object value)=>RuntimeHelpers.GetHashCode(value);

            internal JObject Reference(object item,string property,string path)
            {
                if(item is UnityEngine.Object||item is Delegate||item.GetType().IsValueType||item is string)
                    throw new NotSupportedException("SerializeReference needs a managed class instance.");
                ids??=new Dictionary<object,int>(this);
                if(!ids.TryGetValue(item,out int id)){
                    if(entries.Count>=65536)throw new NotSupportedException("Over 65,536 managed references on one host.");
                    ids.Add(item,id=entries.Count);
                    if(path.Length>384)path=path.Substring(0,192)+"…[managed "+id+"]";
                    entries.Add((item,current,property,path));
                }
                return new JObject{{"$local",id}};
            }
        }

        // Iterate instead of recursing through links. Inline values keep their
        // nesting limit. A cyclic list, graph or deep tree uses a flat table.
        void WriteReferences(ManagedGraph graph,JObject fields,UnityEngine.Object owner)
        {
            if(graph.entries.Count==0)return;
            var table=new JArray();
            fields["$references"]=table;
            for(int i=0;i<graph.entries.Count;i++){
                graph.current=i;
                var (instance,_,_,path)=graph.entries[i];
                var type=instance.GetType();
#if UNITY_6000_7_OR_NEWER
                if(Standalone&&instance is Unity.Localization.ResourceAssetEntry resource)scripts.LocaleStore(resource.Default);
                if(Standalone&&instance is Unity.Localization.LocalizedReference&&
                   (instance is Unity.Localization.LocalizedString||ScriptCompiler.AssetReference(type))){
                    table.Add(Value(instance,path,0));
                    continue;
                }
#endif
                if(!scripts.Serialized(type)){
                    report.Error("PS202",path,"SerializeReference type is unavailable in the player: "+type.FullName);
                    table.Add(JValue.CreateNull());
                    continue;
                }
                var record=new JObject{{"$type",TypeKey(type)}};
                table.Add(record);
                foreach(var field in SerializedInstanceFields(type)){
                    var at=path+"."+field.Name;
                    if(record.ContainsKey(field.Name)){report.Error("PS203",at,"Duplicate field on a base type.");continue;}
                    try{
                        record[field.Name]=Value(field.GetValue(instance),at,0,owner,"."+field.Name,graph,
                            field.IsDefined(typeof(SerializeReference),false));
                    }catch(Exception ex){report.Error("PS202",at,ex.Message);}
                }
            }
        }
    }
}
