using System;
using System.Collections.Generic;
using System.Linq;
using System.IO;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        // These are raw player data. File names are relative to the Unity
        // streaming root. Never resolve a linked directory outside the project.
        void CaptureStreamingAssets()
        {
            var names=new JArray();
            var blocks=new JArray();
            data["streamFiles"]=names;
            data["streamBlocks"]=blocks;
            var root=Path.Combine(Application.dataPath,"StreamingAssets");
            if(!Directory.Exists(root))return;
            var unique=new Dictionary<string,int>(StringComparer.Ordinal);
            using var sha=System.Security.Cryptography.SHA256.Create();
            void VisitTree(string folder,string prefix)
            {
                if((File.GetAttributes(folder)&FileAttributes.ReparsePoint)!=0){
                    report.Error("PS330","StreamingAssets/"+prefix,"Replace the directory link with game data inside StreamingAssets.");
                    return;
                }
                foreach(var entry in Directory.EnumerateFileSystemEntries(folder).OrderBy(s=>s,StringComparer.Ordinal)){
                    var name=Path.GetFileName(entry);
                    if(name.StartsWith(".",StringComparison.Ordinal)||name.EndsWith("~",StringComparison.Ordinal)||
                        name.EndsWith(".meta",StringComparison.OrdinalIgnoreCase)||name.Equals("Thumbs.db",StringComparison.OrdinalIgnoreCase))continue;
                    var key=prefix+name;
                    var attr=File.GetAttributes(entry);
                    if((attr&FileAttributes.ReparsePoint)!=0||name.Any(c=>c<' '||c==':'||c=='\\')){
                        report.Error("PS330","StreamingAssets/"+key,"Use a regular file or directory with a portable name.");
                        continue;
                    }
                    if((attr&FileAttributes.Directory)!=0){VisitTree(entry,key+"/");continue;}
                    var bytes=File.ReadAllBytes(entry);
                    string hash=Convert.ToBase64String(sha.ComputeHash(bytes));
                    if(!unique.TryGetValue(hash,out int index)){
                        index=blocks.Count;unique[hash]=index;
                        blocks.Add(Convert.ToBase64String(bytes));
                        report.assets["StreamingAssets/"+key]=bytes.Length;
                    }
                    names.Add(new JArray(key,index));
                }
            }
            VisitTree(root,"");
        }
    }

    internal sealed partial class ScriptCompiler
    {
        // Build a small field table for reachable DTOs. The Lens never resolves
        // type names from a save file or writes keys supplied by a JSON document.
        internal JObject Storage {get;private set;}
        internal bool UsesJson {get;private set;}
        bool jsonByType;
        readonly HashSet<Type> jsonSeen=new HashSet<Type>();
        readonly HashSet<Type> jsonReferences=new HashSet<Type>();
        readonly HashSet<Type> jsonLinked=new HashSet<Type>();

        void StorageCall(MethodBase m)
        {
            Storage??=new JObject();
            if(m.DeclaringType==typeof(JsonUtility)){
                UsesJson=true;
                if(m.Name=="FromJson"){
                    if(!m.IsGenericMethod){jsonByType=true;return;}
                    var t=m.GetGenericArguments()[0];
                    if(JsonField(t,root:true)==null||typeof(UnityEngine.Object).IsAssignableFrom(t))
                        throw new NotSupportedException("JSON root must be a concrete managed class or struct.");
                    JsonConstructors(t,new HashSet<Type>());
                }
            }
            if(m.DeclaringType==typeof(System.IO.File)&&m.GetParameters().Any(p=>p.ParameterType!=typeof(string)&&
                !(m.Name=="WriteAllBytes"&&p.ParameterType==typeof(byte[]))&&
                !((m.Name=="Copy"||m.Name=="Move")&&p.ParameterType==typeof(bool))))
                throw new NotSupportedException("Use UTF-8 text or byte arrays under persistentDataPath or temporaryCachePath.");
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
                .Where(f=>!f.IsNotSerialized&&!f.IsInitOnly&&!DelegateField(f.FieldType)&&(f.IsPublic||f.IsDefined(typeof(SerializeField),false)||f.IsDefined(typeof(SerializeReference),false)));
        }
        string JsonField(Type t,bool collection=true,bool root=false,bool reference=false)
        {
            // SerializeReference on a container applies to each element.
            if(collection&&(t.IsArray&&t.GetArrayRank()==1||t.IsGenericType&&t.GetGenericTypeDefinition()==typeof(List<>))){
                var child=JsonField(t.IsArray?t.GetElementType():t.GetGenericArguments()[0],false,reference:reference);
                return child==null?null:(t.IsArray?"[":"+")+child;
            }
            if(!root&&typeof(UnityEngine.Object).IsAssignableFrom(t)){
                UsesResourceIndex=UsesFiles=true;
                return "&"+TypeKey(t);
            }
            if(reference&&!t.IsValueType&&t!=typeof(string)&&!t.IsArray&&!t.IsGenericType){
                jsonReferences.Add(t);
                return "@"+TypeKey(t);
            }
            if(t==typeof(string))return "str";
            if(t==typeof(bool))return "bool";
            if(t.IsEnum)t=Enum.GetUnderlyingType(t);
            if(t==typeof(long)||t==typeof(ulong))UsesInt64=true;
            if(t.IsPrimitive&&t!=typeof(IntPtr)&&t!=typeof(UIntPtr))return t.Name;
            if(t==typeof(Vector2)||t==typeof(Vector3)||t==typeof(Vector4)||t==typeof(Quaternion)||t==typeof(Color)||
                t==typeof(Vector2Int)||t==typeof(Vector3Int)||t==typeof(Rect)||t==typeof(Color32)||
                t==typeof(RectInt)||t==typeof(Bounds)||t==typeof(BoundsInt)||t==typeof(Matrix4x4)||t==typeof(LayerMask)){
                TrackValue(t);
                return t.Name;
            }
            if(t==typeof(Pose)||t==typeof(RectOffset))return t.Name;
            if(t==typeof(Hash128)){UsesHashes=UsesInt64=true;return t.Name;}
            if(t==typeof(Gradient)||t==typeof(AnimationCurve)){UsesCurves=true;return t.Name;}
            // Gradient key pairs have public data as roots. Unity skips
            // them as members, along with Keyframe, Ray and Plane.
            if(root&&(t==typeof(GradientColorKey)||t==typeof(GradientAlphaKey)))return t.Name;
            // JsonUtility takes a managed root regardless of the Serializable
            // marker. A field of that same type still needs the marker.
            if(t.ContainsGenericParameters||t.IsGenericType&&!scripts.Contains(t.Assembly)||
               !t.IsSerializable&&!root||typeof(UnityEngine.Object).IsAssignableFrom(t)&&
                (!root||!typeof(MonoBehaviour).IsAssignableFrom(t)&&!typeof(ScriptableObject).IsAssignableFrom(t))||
               !Observe(t))return null;
            var name=TypeKey(t);
            if(Storage[name]!=null)return name;
            var fields=new JArray();
            var record=new JObject{{"fields",fields},{"value",t.IsValueType}};
            Storage[name]=record;
            if(typeof(UnityEngine.Object).IsAssignableFrom(t))record["component"]=true;
            if(typeof(ISerializationCallbackReceiver).IsAssignableFrom(t)){
                var methods=t.GetInterfaceMap(typeof(ISerializationCallbackReceiver));
                for(int i=0;i<methods.InterfaceMethods.Length;i++){
                    var target=methods.TargetMethods[i];
                    if(Compiles(target.DeclaringType))
                        record[methods.InterfaceMethods[i].Name=="OnBeforeSerialize"?"before":"after"]=Id(target);
                }
            }
            foreach(var field in JsonFields(t)){
                var child=JsonField(field.FieldType,reference:field.IsDefined(typeof(SerializeReference),false));
                if(child!=null)fields.Add(new JArray(field.Name,child));
            }
            return name;
        }
        void FinishStorage()
        {
            if(!UsesJson)return;
            // Object-valued ToJson and FromJsonOverwrite erase their argument
            // types. Restrict discovery to the concrete types already reached.
            foreach(var t in receivers.OrderBy(TypeKey,StringComparer.Ordinal).ToArray()){
                if(!jsonSeen.Add(t))continue;
                bool root=scripts.Contains(t.Assembly)&&!t.IsDefined(typeof(System.Runtime.CompilerServices.CompilerGeneratedAttribute),false);
                JsonField(t,root:root);
            }
            if(jsonByType){
                // A Type can only name a record reachable from this program.
                // Never turn an arbitrary name from a file into a constructor.
                foreach(var t in typeLiterals.OrderBy(TypeKey,StringComparer.Ordinal).ToArray()){
                    if(!scripts.Contains(t.Assembly)||t.ContainsGenericParameters||typeof(UnityEngine.Object).IsAssignableFrom(t))continue;
                    if(JsonField(t,root:true)!=null)JsonConstructors(t,new HashSet<Type>());
                }
            }
            // A reference can only select a serializable concrete class
            // compiled for this program. Do not scan assemblies or resolve
            // arbitrary type names at run time. Limit each reference to the
            // declared contract, including for interface-typed fields.
            if(jsonReferences.Count==0)return;
            int linked;
            do{
                linked=jsonLinked.Count;
                var targets=receivers.Concat(typeLiterals).Concat(jsonReferences).Distinct()
                    .Where(t=>t.IsClass&&!t.IsGenericType&&!t.IsAbstract&&t.IsSerializable&&
                        scripts.Contains(t.Assembly)&&!typeof(UnityEngine.Object).IsAssignableFrom(t)&&
                        !typeof(Delegate).IsAssignableFrom(t)&&!jsonLinked.Contains(t)&&jsonReferences.Any(c=>c.IsAssignableFrom(t)))
                    .OrderBy(TypeKey,StringComparer.Ordinal).ToArray();
                foreach(var target in targets){
                    jsonLinked.Add(target);
                    var key=JsonField(target);
                    if(key==null||Storage[key] is not JObject record)continue;
                    var ns=target.Namespace??"";
                    var relative=target.FullName.Substring(ns.Length>0?ns.Length+1:0);
                    record["managed"]=new JArray(relative.Replace('+','/'),ns,target.Assembly.GetName().Name);
                    JsonConstructors(target,new HashSet<Type>());
                }
            }while(linked!=jsonLinked.Count);
        }
    }
}
