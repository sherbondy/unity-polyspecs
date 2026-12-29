using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Reflection;
using System.Text;
using UnityEngine;
using UnityEngine.VFX;

namespace PolySpecs.Editor
{
    // Discover finite sets of exposed-property writes without running any
    // user code or reading fields. The baker can over-approximate the set of
    // emitters, but the linker only ships literals in reachable player IL.
    internal sealed partial class ScriptCompiler
    {
        internal readonly GraphLiterals GraphWrites=new GraphLiterals();

        internal sealed class GraphLiterals
        {
            readonly HashSet<Type> scanned=new HashSet<Type>();
            readonly HashSet<MethodBase> visited=new HashSet<MethodBase>();
            readonly HashSet<string> entries=new HashSet<string>(StringComparer.Ordinal);
            internal readonly List<GraphValue> values=new List<GraphValue>();
            internal bool truncated;
            internal bool uncertain;

            internal void Scan(IEnumerable<MonoBehaviour> scripts)
            {
                const BindingFlags flags=BindingFlags.DeclaredOnly|BindingFlags.Public|BindingFlags.NonPublic|
                    BindingFlags.Static|BindingFlags.Instance;
                var queue=new Queue<MethodBase>();
                bool MayWrite(Type t)
                {
                    if(t==null||t.Assembly.IsDynamic)return false;
                    if(candidates.TryGetValue(t.Assembly,out var match))return match;
                    var name=typeof(VisualEffect).Assembly.GetName().Name;
                    return candidates[t.Assembly]=t.Assembly!=typeof(VisualEffect).Assembly&&
                        t.Assembly.GetReferencedAssemblies().Any(a=>a.Name==name);
                }
                foreach(var behaviour in scripts){
                    if(!behaviour)continue;
                    for(var t=behaviour.GetType();t!=null&&t!=typeof(MonoBehaviour);t=t.BaseType){
                        if(!scanned.Add(t))break;
                        if(!MayWrite(t))continue;
                        foreach(var method in t.GetMethods(flags))queue.Enqueue(method);
                        foreach(var type in t.GetNestedTypes(BindingFlags.Public|BindingFlags.NonPublic))
                            foreach(var method in type.GetMethods(flags))queue.Enqueue(method);
                    }
                }
                while(queue.Count>0){
                    var method=queue.Dequeue();
                    if(!visited.Add(method)||method.IsAbstract)continue;
                    if(visited.Count>8192){truncated=true;break;}
                    try{
                        foreach(var called in ScanMethod(method))
                            if(MayWrite(called.DeclaringType)&&!visited.Contains(called))queue.Enqueue(called);
                    }catch(Exception e)when(e is NotSupportedException||e is ArgumentException||e is InvalidOperationException||
                        e is BadImageFormatException||e is MissingMemberException||e is TypeLoadException||
                        e is System.IO.IOException){uncertain=true;}
                }
            }

            internal IEnumerable<MethodBase> ScanMethod(MethodBase method)
            {
                var body=method.GetMethodBody();
                if(body==null)return Array.Empty<MethodBase>();
                var code=Read(method,body);
                Inspect(code,this);
                return code.Select(op=>op.operand).OfType<MethodBase>();
            }

            readonly Dictionary<Assembly,bool> candidates=new Dictionary<Assembly,bool>();
            // A static readonly ID is common in gameplay code. Inspect the
            // defining store without invoking the initializer or reading the field.
            readonly Dictionary<FieldInfo,string> keys=new Dictionary<FieldInfo,string>();
            internal string StoredKey(FieldInfo field,Type type)
            {
                if(!field.IsInitOnly||!field.IsStatic||field.FieldType!=type||field.DeclaringType==null)return null;
                if(keys.TryGetValue(field,out var cached))return cached;
                if(keys.Count>=512){truncated=true;return null;}
                keys.Add(field,null);
                try{
                    var ctor=field.DeclaringType.TypeInitializer;
                    var body=ctor?.GetMethodBody();
                    if(body==null)return null;
                    var code=Read(ctor,body);
                    int store=-1;
                    for(int i=0;i<code.Count;i++){
                        if(!field.Equals(code[i].operand))continue;
                        if(code[i].code=="ldsflda")return null;
                        if(code[i].code!="stsfld")continue;
                        if(store!=-1)return null;
                        store=i;
                    }
                    if(store<1)return null;
                    return keys[field]=LiteralKey(code,store-1,type);
                }catch(Exception e)when(e is NotSupportedException||e is InvalidOperationException||
                    e is ArgumentException||e is BadImageFormatException||e is MissingMemberException||
                    e is TypeLoadException||e is System.IO.IOException){
                    uncertain=true;
                    return null;
                }
            }
            internal void Add(GraphValue value){
                if(entries.Contains(value.Sort))return;
                if(values.Count>=512){truncated=true;return;}
                entries.Add(value.Sort);
                values.Add(value);
            }
        }

        static bool Integral(Instruction op,out int n)
        {
            n=0;
            if(op.code=="ldc.i4"){n=(int)op.operand;return true;}
            if(op.code=="ldc.i4.m1"){n=-1;return true;}
            if(op.code.Length!=8||!op.code.StartsWith("ldc.i4.",StringComparison.Ordinal)||
                op.code[7]<'0'||op.code[7]>'8')return false;
            n=op.code[7]-'0';
            return true;
        }

        static bool GraphLiteral(List<Instruction> il,ref int last,Type type,out object value)
        {
            value=null;
            if(last<0)return false;
            var op=il[last--];
            if(type==typeof(float)){
                if(op.code!="ldc.r4"||!float.IsFinite((float)op.operand))return false;
                value=op.operand;
                return true;
            }
            if(type==typeof(bool)||type==typeof(int)||type==typeof(uint)){
                if(!Integral(op,out int n))return false;
                if(type==typeof(uint))value=unchecked((uint)n);
                else if(type==typeof(bool))value=n!=0;
                else value=n;
                return true;
            }
            if(type!=typeof(Vector2)&&type!=typeof(Vector3)&&type!=typeof(Vector4))return false;
            bool color=type==typeof(Vector4)&&op.code=="call"&&op.operand is MethodInfo cast&&
                cast.DeclaringType==typeof(Color)&&cast.Name=="op_Implicit"&&cast.ReturnType==type;
            if(color){
                if(last<0)return false;
                op=il[last--];
            }
            if(op.code!="newobj"||op.operand is not ConstructorInfo ctor||
                ctor.DeclaringType!=(color?typeof(Color):type))return false;
            var args=ctor.GetParameters();
            int dimensions=type==typeof(Vector2)?2:type==typeof(Vector3)?3:4;
            if(args.Length<2||args.Length>dimensions)return false;
            var v=new Vector4(0,0,0,color?1:0);
            for(int i=args.Length-1;i>=0;i--){
                if(args[i].ParameterType!=typeof(float)||!GraphLiteral(il,ref last,typeof(float),out var f))return false;
                v[i]=(float)f;
            }
            if(dimensions==2)value=(Vector2)v;
            else if(dimensions==3)value=(Vector3)v;
            else value=v;
            return true;
        }

        static string LiteralKey(List<Instruction> il,int at,Type type)
        {
            if(type==typeof(int)){
                if(il[at].code!="call"||il[at].operand is not MethodInfo id||
                    id.DeclaringType!=typeof(Shader)||id.Name!=nameof(Shader.PropertyToID)||--at<0)return null;
            }
            return il[at].code=="ldstr"?il[at].operand as string:null;
        }
        static void Inspect(List<Instruction> il,GraphLiterals recorder)
        {
            for(int i=2;i<il.Count;i++){
                var op=il[i];
                if(op.operand is not MethodInfo m||m.DeclaringType!=typeof(VisualEffect)||
                    op.code!="call"&&op.code!="callvirt"||
                    m.Name is not ("SetFloat" or "SetBool" or "SetInt" or "SetUInt" or
                        "SetVector2" or "SetVector3" or "SetVector4"))continue;
                int at=i-1;
                var p=m.GetParameters();
                if(p.Length!=2||!GraphLiteral(il,ref at,p[1].ParameterType,out var value)||at<0)continue;
                var type=p[0].ParameterType;
                if(type!=typeof(int)&&type!=typeof(string))continue;
                string key=il[at].code=="ldsfld"&&il[at].operand is FieldInfo field?
                    recorder.StoredKey(field,type):LiteralKey(il,at,type);
                if(string.IsNullOrEmpty(key))continue;
                recorder.Add(new GraphValue(key,value));
            }
        }

        internal sealed class GraphValue
        {
            internal readonly string name;
            internal readonly object value;
            internal string Sort=>name.Length+":"+name+"="+value.GetType().Name+":"+Text;
            internal GraphValue(string name,object value){this.name=name;this.value=value;}
            internal string Text=>value is float f?f.ToString("R",CultureInfo.InvariantCulture):
                value is Vector2 a?a.ToString("R",CultureInfo.InvariantCulture):
                value is Vector3 b?b.ToString("R",CultureInfo.InvariantCulture):
                value is Vector4 c?c.ToString("R",CultureInfo.InvariantCulture):
                Convert.ToString(value,CultureInfo.InvariantCulture);
            internal void Apply(VisualEffect fx)
            {
                switch(value){
                    case bool b:fx.SetBool(name,b);break;
                    case int i:fx.SetInt(name,i);break;
                    case uint u:fx.SetUInt(name,u);break;
                    case float f:fx.SetFloat(name,f);break;
                    case Vector2 a:fx.SetVector2(name,a);break;
                    case Vector3 v:fx.SetVector3(name,v);break;
                    case Vector4 c:fx.SetVector4(name,c);break;
                    default:throw new NotSupportedException("Unsupported exposed graph constant.");
                }
            }
        }
    }

    // One immutable description survives even when the additive preview
    // scene containing the original VisualEffect has already closed.
    internal sealed class GraphSignature
    {
        internal const int Limit=12;
        readonly string prefix;
        readonly (string name,Type type,string value)[] properties;
        internal GraphSignature(string prefix,(string,Type,string)[] properties){
            this.prefix=prefix;this.properties=properties;
        }
        internal string Key(IReadOnlyList<ScriptCompiler.GraphValue> changes=null)
        {
            var text=new StringBuilder(prefix);
            foreach(var p in properties){
                var change=changes?.FirstOrDefault(c=>c.name==p.name);
                text.Append('|').Append(p.name).Append('=').Append(change?.Text??p.value);
            }
            return Hash128.Compute(text.ToString()).ToString();
        }

        // Try individual writes before combinations. A continuously changing
        // parameter is never expanded into an unbounded flipbook.
        internal List<ScriptCompiler.GraphValue[]> Cases(ScriptCompiler.GraphLiterals writes,out bool truncated)
        {
            truncated=writes.truncated;
            var list=new List<ScriptCompiler.GraphValue[]>();
            if(writes.values.Count==0)return list;
            foreach(var x in writes.values.OrderBy(v=>v.Sort,StringComparer.Ordinal)){
                if(!properties.Any(p=>p.name==x.name&&p.type==x.value.GetType()&&p.value!=x.Text))continue;
                if(list.Count==Limit){truncated=true;return list;}
                list.Add(new[]{x});
            }
            int singles=list.Count;
            for(int i=0;i<list.Count;i++){
                var row=list[i];
                for(int j=0;j<singles;j++){
                    var x=list[j][0];
                    if(string.CompareOrdinal(row[row.Length-1].name,x.name)>=0)continue;
                    if(list.Count==Limit){truncated=true;return list;}
                    list.Add(row.Concat(new[]{x}).ToArray());
                }
            }
            return list;
        }
    }
}
