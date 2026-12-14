using System;
using System.Collections.Generic;
using System.Linq;
using System.IO;
using System.Reflection;
using System.Text.RegularExpressions;
using Newtonsoft.Json;
using Unity.Mathematics;

// Exercise the installed math package on fixed, finite inputs. Read metadata
// only from Unity.Mathematics. Raw argument/result cases stay in Builds.
var bindingFile=Path.GetFullPath("Packages/com.polyspecs.bridge/Runtime~/bindings.json");
var bindings=JsonConvert.DeserializeObject<Dictionary<string,string>>(File.ReadAllText(bindingFile));
var shape=new Regex(@"^(float|double|bool|int|uint)[234](x[234])?$");
Type Deref(Type t)=>t.IsByRef?t.GetElementType():t;
string Key(Type t)=>Deref(t).Name;
bool Supported(Type t){
    t=Deref(t);
    if(t==typeof(void))return true;
    if(t.IsEnum)return t.Name=="RotationOrder"||t.Name=="ShuffleComponent";
    if(t.IsPrimitive)return new[]{"Single","Boolean","Int32","UInt32","Double","Void"}.Contains(t.Name);
    if(t.Namespace=="UnityEngine")return new[]{"Vector2","Vector3","Vector4","Quaternion","Matrix4x4"}.Contains(t.Name);
    return t.Namespace=="Unity.Mathematics"&&(shape.IsMatch(t.Name)||new[]{"quaternion","RigidTransform","Random","AffineTransform"}.Contains(t.Name));
}
bool mixed=false;
object Input(Type t,int sample,string op){
    t=Deref(t);
    if(t.IsEnum)return Enum.ToObject(t,sample%4);
    if(t==typeof(bool))return (sample&1)!=0;
    int sign=mixed&&sample%3!=0?-1:1;
    if(t==typeof(int))return sign*(3+sample%13);
    if(t==typeof(uint))return (uint)(mixed?54001+sample*31:19+sample%11);
    double x=sign*(.08+(sample%13)*.057);
    if(t==typeof(float))return (float)x;
    if(t==typeof(double))return x;
    if(t==typeof(quaternion))return mixed?quaternion.Euler(-1.4f+sample*.11f,1.753f,2.41f):quaternion.Euler(.067f*sample,.45f,-.13f);
    if(t==typeof(AffineTransform))return new AffineTransform(new float3(.2f,-.48f,.17f),quaternion.Euler(-.31f,.068f*sample,.6f),new float3(1.24f,1.73f,2.17f));
    if(t==typeof(RigidTransform))return new RigidTransform(quaternion.Euler(-.293f,.013f*sample,.115f),new float3(-.21f,.034f*sample,.027f));
    if(t==typeof(Unity.Mathematics.Random))return new Unity.Mathematics.Random((uint)(sample+734932));
    if(t==typeof(UnityEngine.Quaternion))return UnityEngine.Quaternion.Euler(11,sample,32);
    if(t==typeof(UnityEngine.Matrix4x4))return UnityEngine.Matrix4x4.TRS(new UnityEngine.Vector3(sample,2,3),UnityEngine.Quaternion.Euler(10,sample*3,26),UnityEngine.Vector3.one);
    if(t==typeof(float3x3)&&new[]{"quaternion","rotation","Euler","EulerZXY","EulerYXZ","EulerXYZ","EulerYZX","EulerZYX","EulerXZY"}.Contains(op))return float3x3.Euler(.29f,-.3f,.24f);
    var value=Activator.CreateInstance(t);
    int k=0;
    foreach(var f in t.GetFields(BindingFlags.Public|BindingFlags.Instance)){
        object field=Input(f.FieldType,sample+ ++k,op);
        if(f.Name.StartsWith("c")&&f.Name.Length==2){
            var axis="xyzw"[k-1].ToString();
            var diag=f.FieldType.GetField(axis);
            if(diag!=null){
                if(diag.FieldType==typeof(float))diag.SetValue(field,1.91f);
                if(diag.FieldType==typeof(double))diag.SetValue(field,1.91);
            }
        }
        f.SetValue(value,field);
    }
    return value;
}
object Pack(object x){
    if(x==null)return null;
    var t=x.GetType();
    if(t.IsEnum)return Convert.ToInt32(x);
    if(t==typeof(bool))return (bool)x?1:0;
    if(t.IsPrimitive||t==typeof(string))return x;
    var obj=t.GetFields(BindingFlags.Public|BindingFlags.Instance).ToDictionary(f=>f.Name,f=>Pack(f.GetValue(x)));
    if(t.Name is "quaternion" or "Random" or "RigidTransform" or "AffineTransform"||t.Name.Contains("x")&&t.Namespace=="Unity.Mathematics"){
        obj["$type"]="Unity.Mathematics."+t.Name;
        obj["$struct"]=true;
    }
    if(t==typeof(UnityEngine.Matrix4x4))obj["$type"]="Matrix4x4";
    return obj;
}
var items=new List<object>();
var flags=BindingFlags.Public|BindingFlags.Instance|BindingFlags.Static|BindingFlags.DeclaredOnly;
var excluded=new List<string>();
var byType=new Dictionary<string,int>();
var hashes=new Dictionary<string,object>();
var method=typeof(PolySpecs.Editor.LensBuild).Assembly.GetType("PolySpecs.Editor.ScriptCompiler").GetMethod("NumericHashTable",BindingFlags.Static|BindingFlags.NonPublic);
foreach(var entry in bindings.Where(p=>p.Key.StartsWith("Unity.Mathematics."))){
    var t=typeof(math).Assembly.GetType(entry.Key,true);
    var names=entry.Value.Split(' ').ToHashSet();
    if(names.Contains("GetHashCode")){
        hashes[t.Name]=method.Invoke(null,new object[]{t,false});
        hashes[t.Name+"Wide"]=method.Invoke(null,new object[]{t,true});
    }
    int start=items.Count;
    for(int set=0;set<2;set++)
    foreach(var m in t.GetMembers(flags).OfType<MethodBase>().Where(m=>names.Contains(m.Name)).OrderBy(m=>m.MetadataToken)){
        if(m.IsGenericMethod||m.Name=="ToString"&&m.GetParameters().Length>0)continue;
        mixed=set!=0;
        if(mixed&&Regex.IsMatch(m.Name,@"^(get|set)_[xyzw]{2,4}$"))continue;
        var info=m as MethodInfo;
        if(info!=null&&info.ReturnType.IsByRef)continue;
        if(info!=null&&!Supported(info.ReturnType)&&info.ReturnType!=typeof(string))continue;
        var pars=m.GetParameters();
        if(pars.Any(p=>!Supported(p.ParameterType)))continue;
        // Indexers are checked separately on all valid axes and bounds.
        var resultName=info==null?t.Name:Key(info.ReturnType);
        var sourceName=pars.Length==0?"":Key(pars[0].ParameterType);
        var args=pars.Select((p,i)=>Input(p.ParameterType,i*3+1,m.Name)).ToArray();
        if(m.Name=="get_Item"||m.Name=="set_Item")args[0]=1;
        if(m.Name=="CreateFromIndex")args[0]=(uint)813123;
        if(t==typeof(Unity.Mathematics.Random)&&m.Name.StartsWith("Next")&&args.Length>0){
            // Choose valid positive limits even when testing other operations on signed inputs.
            mixed=false;
            for(int i=0;i<args.Length;i++)args[i]=Input(pars[i].ParameterType,i*3+1,m.Name);
        }
        var inst=(m.IsStatic||info==null)?null:Input(t,4,m.Name);
        var original=Pack(inst);
        var values=args.Select(Pack).ToArray();
        object output;
        try{
            output=info==null?((ConstructorInfo)m).Invoke(args):info.Invoke(inst,args);
        }catch(TargetInvocationException e){
            excluded.Add(t.Name+"."+m.Name+": "+e.InnerException.GetType().Name);
            continue;
        }
        var writes=pars.Select((p,i)=>new{p,i}).Where(e=>e.p.ParameterType.IsByRef).ToDictionary(e=>e.i,e=>Pack(args[e.i]));
        items.Add(new object[]{t.Name,m.Name,original,values,resultName,sourceName,Pack(output),Pack(inst),writes});
    }
    byType[t.Name]=items.Count-start;
}
Directory.CreateDirectory("Builds/Tests");
File.WriteAllText("Builds/Tests/numeric-hashes.json",JsonConvert.SerializeObject(hashes));
File.WriteAllText("Builds/Tests/numerics.json",JsonConvert.SerializeObject(items));
return new{count=items.Count,byType,excluded=excluded.GroupBy(x=>x).Select(g=>new{message=g.Key,count=g.Count()}).ToArray()};
