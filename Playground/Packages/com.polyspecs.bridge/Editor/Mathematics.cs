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

        // Use the installed Mathematics implementation for scalar overloads
        // with 64-bit arguments or results. They must keep both words through
        // shifts, bit casts and masks, even when the result fits in an int.
        static bool WideMath(MethodBase method)
        {
            if(!method.IsStatic||method is not MethodInfo info||
                info.DeclaringType.FullName!="Unity.Mathematics.math")return false;
            static bool wide(Type t)=>t==typeof(long)||t==typeof(ulong);
            var args=info.GetParameters();
            return (wide(info.ReturnType)||args.Any(p=>wide(p.ParameterType)))&&
                info.ReturnType.IsPrimitive&&args.All(p=>p.ParameterType.IsPrimitive)&&ManagedBody(info)!=null;
        }

        static bool NumericParameter(Type type)
        {
            if(type.IsByRef)type=type.GetElementType();
            if(type.IsEnum)return type.Name=="RotationOrder";
            return type==typeof(void)||type==typeof(int)||type==typeof(uint)||type==typeof(bool)||type==typeof(float)||
                type==typeof(double)||type==typeof(Vector2)||type==typeof(Vector3)||type==typeof(Vector4)||
                type==typeof(Vector2Int)||type==typeof(Vector3Int)||type==typeof(Quaternion)||type==typeof(Matrix4x4)||NumericData(type);
        }

        // In Unity 6.7 the operator lives on the engine type. The package
        // versions declare it on the Mathematics type. In both directions
        // preserve the source and result types, including quaternion.value
        // and the column layout of float4x4.
        static bool EngineNumericConversion(MethodBase method,ParameterInfo[] parameters)
        {
            return method.Name=="op_Implicit"&&method is MethodInfo op&&op.IsStatic&&
                method.DeclaringType.Namespace=="UnityEngine"&&parameters.Length==1&&
                (NumericData(op.ReturnType)||NumericData(parameters[0].ParameterType));
        }

        // The evaluation stack already owns the operands. Specialize pure
        // float vector calls with known lanes without allocating an argument
        // array or going through the general type and overload dispatcher.
        // Keep the ordinary allow list and dependency checks above this pass.
        static int FloatWidth(Type t)
        {
            if(t==typeof(Vector2))return 2;
            if(t==typeof(Vector3))return 3;
            if(t==typeof(Vector4))return 4;
            if(t.Namespace=="Unity.Mathematics"&&t.Name is "float2" or "float3" or "float4")return t.Name[5]-'0';
            return 0;
        }
        static string FloatBuilder(int width)=>width==3?"R.fv":width==2?"R.fv2":"R.fq";

        static string FlatFloatCall(MethodBase method,string[] args)
        {
            if(method is not MethodInfo info||!method.IsStatic)return null;
            var t=info.DeclaringType;
            string name=method.Name;
            var pars=method.GetParameters();
            if(pars.Length!=args.Length)return null;
            if(info.ReturnType==typeof(float)&&t.FullName=="Unity.Mathematics.math"&&
                pars.All(p=>p.ParameterType==typeof(float))){
                if(args.Length==1&&name is "sqrt" or "abs" or "sin" or "cos" or "floor" or "ceil")
                    return "Math."+name+"("+args[0]+")";
                // Share Unity's scalar NaN, signed-zero and rounding rules
                // with vector lanes. The call site rounds Single results.
                if((args.Length==1&&name is "acos" or "asin" or "atan" or "cosh" or "exp" or "exp2" or
                    "exp10" or "frac" or "log" or "log10" or "log2" or "rcp" or "round" or "rsqrt" or
                    "sign" or "sinh" or "tan" or "tanh" or "trunc" or "degrees" or "radians" or "saturate")||
                   (args.Length==2&&name is "atan2" or "fmod" or "min" or "max" or "pow" or "step")||
                   (args.Length==3&&name is "clamp" or "smoothstep"))
                    return "R.numerics.scalar."+name+"("+string.Join(",",args)+")";
            }

            int width=FloatWidth(info.ReturnType);
            if(width==0)return null;
            string build=FloatBuilder(width);
            if(args.Length==0&&name is "get_zero" or "get_one")
                return build+"("+string.Join(",",Enumerable.Repeat(name=="get_one"?"1":"0",width))+")";
            if(args.Length<1||args.Length>2||FloatWidth(t)==0)return null;
            // Vector operands must be stack locals. A value fetched through
            // an arbitrary expression cannot be evaluated once per lane.
            for(int i=0;i<args.Length;i++){
                var parameter=pars[i].ParameterType;
                if(parameter==typeof(float))continue;
                if(FloatWidth(parameter)==0||!Regex.IsMatch(args[i],@"^r[0-9]+$"))return null;
            }
            string Lane(int index,int lane){
                int length=FloatWidth(pars[index].ParameterType);
                if(length==0)return args[index];
                return lane<length?args[index]+"."+"xyzw"[lane]:"0";
            }
            string operation=name switch {
                "op_Addition"=>"+","op_Subtraction"=>"-","op_Multiply"=>"*","op_Division"=>"/",
                "op_UnaryNegation"=>"-","op_Implicit"=>"",_=>null
            };
            if(operation==null||args.Length!=(name is "op_Implicit" or "op_UnaryNegation"?1:2))return null;
            var values=Enumerable.Range(0,width).Select(i=>args.Length==1?
                operation+Lane(0,i):Lane(0,i)+operation+Lane(1,i));
            return build+"("+string.Join(",",values)+")";
        }

        string NumericCall(MethodBase m,string target,string args,string[] operands)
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
            static bool EngineValue(Type v)=>v==typeof(Matrix4x4)||v==typeof(Vector2Int)||v==typeof(Vector3Int);
            if(EngineValue(result)||pars.Any(p=>EngineValue(p.ParameterType)))UsesValues=true;
            if(t.Name is "quaternion" or "RigidTransform"||source is "quaternion" or "RigidTransform"||
                result.Name is "quaternion" or "RigidTransform"||
                name is "inverse" or "fastinverse" or "determinant" or "transform" or "rotate" or "orthonormalize"||
                result.Name is "float2x2" or "float3x3" or "float4x4")UsesRotations=true;
            if(FlatFloatCall(m,operands) is string direct)return direct;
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
