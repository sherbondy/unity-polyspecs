using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        readonly HashSet<Type> nativeLiterals=new HashSet<Type>();
        bool dynamicLayout;
        internal void MarshalLayouts(JObject data)
        {
            if(!dynamicLayout)return;
            var definitions=new JObject();
            foreach(var type in nativeLiterals.OrderBy(RuntimeKey,StringComparer.Ordinal)){
                if(!type.IsValueType||type.IsAutoLayout||type.ContainsGenericParameters||type.IsByRefLike)continue;
                try{definitions[RuntimeKey(type)]=imports.Layout(type);}
                catch(NotSupportedException){/* A dynamic lookup reports unsupported layouts when used. */}
                catch(ArgumentException){/* Some runtime handles have no externally visible storage. */}
            }
            data["layouts"]=definitions;
        }

        string NativeMemoryCall(MethodBase method,Type t,string name,string self,string[] args,bool ctor)
        {
            if(t!=typeof(Marshal)&&t!=typeof(IntPtr)&&t!=typeof(UIntPtr))return null;
            if(!bindings.TryGetValue(TypeKey(t),out var available)||!available.Split(' ').Contains(name))
                throw new NotSupportedException("Unsupported native operation "+t.FullName+"."+name);
            imports??=new NativeImportTable();
            UsesInt64=true;
            string literal=Quote(name);
            var parameters=method.GetParameters();
            string arguments="["+string.Join(",",args)+"]";
            if(t!=typeof(Marshal)){
                // The IL stack shares an i4 slot for signed and unsigned
                // operands. Widen a uint from its bits, even after not or xor.
                if(t==typeof(UIntPtr)&&parameters.Length==1&&parameters[0].ParameterType==typeof(uint))
                    arguments="[("+args[0]+")>>>0]";
                var type=method is MethodInfo m?m.ReturnType:t;
                var operation="R.plugins.pointer("+literal+","+(method.IsStatic||ctor?"0":"R.get("+self+")")+","+
                    arguments+","+Quote(type.Name)+","+(t==typeof(UIntPtr)?"true":"false")+")";
                return name==".ctor"&&!ctor?"R.write("+self+","+operation+")":operation;
            }
            if(name=="GetLastWin32Error")return "R.plugins.lastError";
            Type element=null;
            if(method.IsGenericMethod){
                element=method.GetGenericArguments()[0];
            }else if(name=="Copy"){
                element=parameters.Select(p=>p.ParameterType).Single(x=>x.IsArray).GetElementType();
            }else if(name=="ReadByte"||name=="WriteByte")element=typeof(byte);
            else if(name=="ReadInt16"||name=="WriteInt16")element=typeof(short);
            else if(name=="ReadInt32"||name=="WriteInt32")element=typeof(int);
            else if(name=="ReadInt64"||name=="WriteInt64")element=typeof(long);
            else if(name=="ReadIntPtr"||name=="WriteIntPtr")element=typeof(IntPtr);
            if(name=="SizeOf"||name=="OffsetOf"||name=="PtrToStructure"||name=="StructureToPtr"||name=="DestroyStructure"){
                if(element==null)dynamicLayout=true;
            }
            if(name!="SizeOf"&&name!="OffsetOf")imports.heap=true;
            if((name.StartsWith("Read",StringComparison.Ordinal)||name.StartsWith("Write",StringComparison.Ordinal))&&
                parameters[0].ParameterType!=typeof(IntPtr))
                throw new NotSupportedException("Use Marshal.Read and Marshal.Write with an allocated IntPtr.");
            string shape=element==null?"null":element==typeof(char)&&name=="Copy"?Quote("UInt16"):
                imports.Layout(element).ToString(Formatting.None);
            return "R.plugins.memory("+literal+","+arguments+","+shape+")";
        }
    }
}
