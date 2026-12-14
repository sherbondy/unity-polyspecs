using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        // Build a small field table for reachable DTOs. The Lens never resolves
        // type names from a save file or writes keys supplied by a JSON document.
        internal JObject Storage {get;private set;}
        bool usesJson;

        void StorageCall(MethodBase m)
        {
            Storage??=new JObject();
            if(m.DeclaringType==typeof(JsonUtility)){
                usesJson=true;
                if(m.Name=="FromJson"){
                    if(!m.IsGenericMethod)throw new NotSupportedException("Use JsonUtility.FromJson<T> with a serializable data type.");
                    var t=m.GetGenericArguments()[0];
                    if(JsonField(t)==null||Storage[TypeKey(t)]==null)
                        throw new NotSupportedException("JSON root must be a serializable script class or struct.");
                    JsonConstructors(t,new HashSet<Type>());
                }
            }
            if(m.DeclaringType==typeof(System.IO.File)&&m.GetParameters().Any(p=>p.ParameterType!=typeof(string)))
                throw new NotSupportedException("Only UTF-8 text files in persistentDataPath are supported.");
        }
        void JsonConstructors(Type t,HashSet<Type> visited)
        {
            if(!visited.Add(t)||Storage[TypeKey(t)] is not JObject record)return;
            Serialized(t);
            if(!t.IsValueType){
                var ctor=t.GetConstructor(Instance,null,Type.EmptyTypes,null);
                if(ctor!=null)record["ctor"]=Id(ctor);
            }
            foreach(var f in JsonFields(t)){
                var child=f.FieldType;
                if(child.IsArray)child=child.GetElementType();
                else if(child.IsGenericType&&child.GetGenericTypeDefinition()==typeof(List<>))child=child.GetGenericArguments()[0];
                JsonConstructors(child,visited);
            }
        }
        // Listeners belong to the running script. Unity does not serialize
        // managed delegates even when the backing field is public.
        internal static bool DelegateField(Type type)
        {
            if(type.IsArray)type=type.GetElementType();
            else if(type.IsGenericType&&type.GetGenericTypeDefinition()==typeof(List<>))type=type.GetGenericArguments()[0];
            return typeof(Delegate).IsAssignableFrom(type);
        }
        static IEnumerable<FieldInfo> JsonFields(Type t)
        {
            var hierarchy=new Stack<Type>();
            for(;t!=null&&t!=typeof(object)&&t!=typeof(ValueType);t=t.BaseType)hierarchy.Push(t);
            return hierarchy.SelectMany(parent=>parent.GetFields(Instance|BindingFlags.DeclaredOnly).OrderBy(f=>f.MetadataToken))
                .Where(f=>!f.IsNotSerialized&&!f.IsInitOnly&&!DelegateField(f.FieldType)&&(f.IsPublic||f.IsDefined(typeof(SerializeField),false)));
        }
        string JsonField(Type t,bool collection=true)
        {
            if(t==typeof(string))return "str";
            if(t==typeof(bool))return "bool";
            if(t.IsEnum)t=Enum.GetUnderlyingType(t);
            if(t.IsPrimitive&&t!=typeof(IntPtr)&&t!=typeof(UIntPtr))return t.Name;
            if(t==typeof(Vector2)||t==typeof(Vector3)||t==typeof(Vector4)||t==typeof(Quaternion)||t==typeof(Color)||
                t==typeof(Vector2Int)||t==typeof(Vector3Int)||t==typeof(Rect)){
                TrackValue(t);
                return t.Name;
            }
            if(collection&&(t.IsArray&&t.GetArrayRank()==1||t.IsGenericType&&t.GetGenericTypeDefinition()==typeof(List<>))){
                var child=JsonField(t.IsArray?t.GetElementType():t.GetGenericArguments()[0],false);
                return child==null?null:"["+child;
            }
            if(t.IsGenericType||!t.IsSerializable||typeof(UnityEngine.Object).IsAssignableFrom(t)||!Observe(t))return null;
            var name=TypeKey(t);
            if(Storage[name]!=null)return name;
            var fields=new JArray();
            Storage[name]=new JObject{{"fields",fields},{"value",t.IsValueType}};
            foreach(var field in JsonFields(t)){
                var child=JsonField(field.FieldType);
                if(child!=null)fields.Add(new JArray(field.Name,child));
            }
            return name;
        }
        void FinishStorage()
        {
            if(!usesJson)return;
            // Object-valued ToJson and FromJsonOverwrite erase their argument
            // types. Restrict discovery to the concrete types already reached.
            foreach(var t in receivers.OrderBy(TypeKey,StringComparer.Ordinal).ToArray())JsonField(t);
        }
    }
}
