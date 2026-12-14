using System;
using System.Linq;
using System.Reflection;
using System.Text.RegularExpressions;
using Newtonsoft.Json.Linq;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal bool UsesNumerics {get;private set;}
        internal bool UsesMathRandom {get;private set;}
        internal bool UsesNumericText {get;private set;}
        internal bool UsesAffine {get;private set;}
        internal bool UsesRotations {get;private set;}
        static readonly Regex NumericShape=new Regex(@"^(float|int|uint|bool|double)[234](x[234])?$");

        internal static bool NumericData(Type type)
        {
            return type.Namespace=="Unity.Mathematics"&&
                (NumericShape.IsMatch(type.Name)||type.Name is "RigidTransform" or "quaternion" or "Random" or "AffineTransform");
        }

        static bool NumericParameter(Type type)
        {
            if(type.IsByRef)type=type.GetElementType();
            if(type.IsEnum)return type.Name=="RotationOrder";
            return type==typeof(void)||type==typeof(int)||type==typeof(uint)||type==typeof(bool)||type==typeof(float)||
                type==typeof(double)||type==typeof(Vector2)||type==typeof(Vector3)||type==typeof(Vector4)||
                type==typeof(Quaternion)||type==typeof(Matrix4x4)||NumericData(type);
        }

        string NumericCall(MethodBase m,string target,string args)
        {
            var t=m.DeclaringType;
            var pars=m.GetParameters();
            Type result=m is MethodInfo info?info.ReturnType:t;
            if(result.IsByRef)result=result.GetElementType();
            if(m.Name=="ToString"&&NumericData(t)&&t.Name!="Random"){
                if(pars.Length!=0)
                    throw new NotSupportedException("Only parameterless Mathematics.ToString uses the portable invariant number format.");
                UsesNumerics=true;
                UsesNumericText=true;
                return "R.numerics.call("+Quote(t.Name)+",\"ToString\","+target+",[],\"String\",\"\")";
            }
            if(!NumericParameter(result)||pars.Any(p=>!NumericParameter(p.ParameterType)&&
                    !(m.Name=="Equals"&&p.ParameterType==typeof(object))))
                throw new NotSupportedException("Unsupported Mathematics overload "+m+". Use int, uint, float, double, bool or supported vectors, matrices and rotations.");
            string name=m.Name;
            var source=pars.Length>0?pars[0].ParameterType.Name:"";
            UsesNumerics=true;
            if(t.Name=="Random")UsesMathRandom=true;
            if(name=="hash"||name=="hashwide")RecordNumericHash(pars[0].ParameterType,name=="hashwide");
            if(name=="GetHashCode")RecordNumericHash(t,false);
            if(t.Name=="AffineTransform"||result.Name=="AffineTransform"||
                name is "rotation" or "decompose" or "pseudoinverse"||
                pars.Any(p=>p.ParameterType.Name=="AffineTransform"))UsesAffine=UsesRotations=true;
            if(result==typeof(Matrix4x4)||pars.Any(p=>p.ParameterType==typeof(Matrix4x4)))UsesValues=true;
            if(t.Name is "quaternion" or "RigidTransform"||source is "quaternion" or "RigidTransform"||
                result.Name is "quaternion" or "RigidTransform"||
                name is "inverse" or "fastinverse" or "determinant" or "transform" or "rotate" or "orthonormalize"||
                result.Name is "float2x2" or "float3x3" or "float4x4")UsesRotations=true;
            return "R.numerics.call("+Quote(t.Name)+","+Quote(name)+","+target+","+args+","+
                Quote(result.Name)+","+Quote(source)+")";
        }
    }

    internal sealed partial class SceneCompiler
    {
        // Serialize the public value fields. Do not traverse property getters,
        // where each swizzle would produce another vector.
        JToken NumericValue(object value,string path,int depth)
        {
            var type=value.GetType();
            if(type.Name.Last() is '2' or '3' or '4'&&!type.Name.Contains("x")){
                var coords=new JArray();
                foreach(char axis in "xyzw".Take(type.Name.Last()-'0')){
                    var item=type.GetField(axis.ToString()).GetValue(value);
                    coords.Add(item is bool b?new JValue(b?1:0):new JValue(item));
                }
                return new JObject{{"$v",coords}};
            }
            var result=new JObject{{"$struct",true},{"$type",TypeKey(type)}};
            foreach(var field in type.GetFields(BindingFlags.Public|BindingFlags.Instance))
                result[field.Name]=Value(field.GetValue(value),path+"."+field.Name,depth+1);
            return result;
        }
    }
}
