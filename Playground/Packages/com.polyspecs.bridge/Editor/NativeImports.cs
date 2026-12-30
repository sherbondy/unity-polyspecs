using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using Newtonsoft.Json.Linq;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    // Derive every import from reachable player metadata. Only indices
    // and marshalling layouts are used at runtime. There is no dynamic
    // symbol resolution or library-specific logic on the glasses.
    internal sealed partial class NativeImportTable
    {
        public readonly JArray calls=new JArray();
        public readonly SortedDictionary<string,string> symbols=new SortedDictionary<string,string>(StringComparer.Ordinal);
        public bool heap;
        public bool required=>calls.Count>0||heap;
        readonly Dictionary<MethodInfo,int> indices=new Dictionary<MethodInfo,int>();
        readonly StringBuilder declarations=new StringBuilder();
        readonly StringBuilder cases=new StringBuilder();
        readonly Dictionary<string,string> prototypes=new Dictionary<string,string>();
        int callbacks;

        sealed class Part
        {
            public string type,expression,prototype;
            public readonly JObject metadata=new JObject();
            public Part(string native,string mode,string expression,JToken layout=null)
            {
                type=native;this.expression=expression;
                prototype=native.EndsWith("*",StringComparison.Ordinal)?"pointer":native;
                metadata["kind"]=mode;
                if(layout!=null)metadata["layout"]=layout;
            }
        }

        Part CallbackPart(Type type,int slot)
        {
            var method=type.GetMethod("Invoke");
            if(method==null||method.ContainsGenericParameters||type.IsGenericTypeDefinition)
                throw new NotSupportedException("Invalid unmanaged delegate "+type);
            var convention=type.GetCustomAttribute<UnmanagedFunctionPointerAttribute>();
            var charset=convention?.CharSet??CharSet.None;
            if(convention!=null)CheckConvention(convention.CallingConvention);
            string key="PSCallback"+callbacks++;
            Shape Cell(Type t,ParameterInfo parameter)=>Pointer(t)?new Shape("void*",8,"Handle"):
                ValueShape(t,parameter.GetCustomAttribute<MarshalAsAttribute>()?.Value??0,charset);
            var result=Cell(method.ReturnType,method.ReturnParameter);
            var args=new List<string>();
            var frame=new StringBuilder();
            var finish=new StringBuilder();
            var metadata=new JArray{result.layout};
            int size=(result.size+7)&~7;
            foreach(var p in method.GetParameters()){
                var t=p.ParameterType;
                var byref=t.IsByRef;
                if(byref)t=t.GetElementType();
                var part=Cell(t,p);
                string arg="a"+args.Count;
                args.Add(part.native+(byref?"* ":" ")+arg);
                string where="storage.data()+"+size,ptr=byref?arg:"&"+arg;
                if(byref)frame.AppendLine("if(!"+arg+")"+(result.size==0?"return;":"return {};"));
                if(!byref||p.IsIn||!p.IsOut)frame.AppendLine(Pointer(t)?
                    "Callback::store("+where+","+(byref?"*":"")+arg+");":
                    "std::memcpy("+where+","+ptr+","+part.size+");");
                if(byref&&(p.IsOut||!p.IsIn))finish.AppendLine(Pointer(t)?
                    "*"+arg+"=Callback::load("+where+");":
                    "std::memcpy("+ptr+","+where+","+part.size+");");
                metadata.Add(new JObject{{"ref",byref},{"layout",part.layout}});
                size=checked(size+((part.size+7)&~7));
            }
            if(size>65536)throw new NotSupportedException("Large callback arguments should use a smaller payload.");
            declarations.AppendLine("static "+result.native+" "+key+"("+string.Join(",",args)+") noexcept {");
            declarations.AppendLine("std::array<uint8_t,"+Math.Max(1,size)+"> storage{};");
            declarations.Append(frame).AppendLine("Callback::send("+slot+",storage);").Append(finish);
            if(Pointer(method.ReturnType))declarations.AppendLine("return Callback::load(storage.data());");
            else if(result.size>0)declarations.AppendLine(result.native+" value;std::memcpy(&value,storage.data(),"+result.size+");return value;");
            declarations.AppendLine("}").AppendLine("using "+key+"Fn=decltype(&"+key+");");
            var value=new Part(key+"Fn","callback","call.get<uint32_t>("+slot+")?&"+key+":nullptr");
            value.prototype=result.native+"(*)("+string.Join(",",args)+")";
            value.metadata["args"]=metadata;
            return value;
        }

        // Mono constructs the pseudo-attribute with SizeParamIndex=0
        // for both omitted and explicit zero. Read the FieldMarshal row
        // from the same player module in that case. The Editor already
        // ships Unity.Cecil, so player projects need no package reference.
        static int LengthIndex(ParameterInfo p,MarshalAsAttribute hints)
        {
            if(hints.SizeParamIndex!=0)return hints.SizeParamIndex;
            var module=Type.GetType("Mono.Cecil.ModuleDefinition, Unity.Cecil");
            if(module==null)throw new NotSupportedException("The Editor's Unity.Cecil assembly is required for LPArray lengths.");
            try{
                using var stream=ScriptCompiler.MetadataStream(p.Member.Module);
                using var source=(IDisposable)module.GetMethod("ReadModule",new[]{typeof(System.IO.Stream)})
                    .Invoke(null,new object[]{stream});
                var method=module.GetMethod("LookupToken",new[]{typeof(int)}).Invoke(source,new object[]{p.Member.MetadataToken});
                object Read(object x,string key)=>x.GetType().GetProperty(key).GetValue(x);
                var parameters=(System.Collections.IList)Read(method,"Parameters");
                object info=Read(parameters[p.Position],"MarshalInfo");
                return (int)Read(info,"SizeParameterMultiplier")==0?-1:(int)Read(info,"SizeParameterIndex");
            }catch(Exception ex){
                throw new NotSupportedException("Unable to verify the LPArray size metadata on "+p.Member.Name,ex);
            }
        }

        Part Argument(ParameterInfo p,int slot,CharSet charset)
        {
            bool result=slot==0;
            var type=p.ParameterType;
            var hints=p.GetCustomAttribute<MarshalAsAttribute>();
            var asType=hints?.Value??0;
            bool reference=type.IsByRef;
            if(reference)type=type.GetElementType();
            if(result&&(reference||type.IsArray))
                throw new NotSupportedException("Return a value, an IntPtr or an allocated string from a C ABI entry point.");
            if(type==typeof(void))return new Part("void","void","");
            Part part;
            if(type==typeof(string)||type==typeof(StringBuilder)){
                if(reference||result&&type!=typeof(string))
                    throw new NotSupportedException("Use StringBuilder by value for an output character buffer.");
                bool wide=WideText(charset,asType);
                string unit=wide?"char16_t":"char";
                part=new Part(unit+"*",type==typeof(string)?"string":"builder","call.text<"+unit+">("+slot+")");
                part.metadata["width"]=wide?2:1;
            }else if(typeof(Delegate).IsAssignableFrom(type)){
                if(result||reference||asType!=0&&asType!=UnmanagedType.FunctionPtr)
                    throw new NotSupportedException("Expected a synchronous unmanaged function pointer.");
                part=CallbackPart(type,slot);
            }else if(Pointer(type)){
                if(asType!=0&&asType!=UnmanagedType.SysInt&&asType!=UnmanagedType.SysUInt)
                    throw new NotSupportedException("Expected a native handle.");
                part=new Part(reference?"void**":"void*",reference?"handleRef":"handle",
                    reference?"handles.ptr("+slot+")":"call.pointer<uint8_t>("+slot+")",new JValue("Handle"));
            }else if(type.IsArray){
                if(reference||type.GetArrayRank()!=1||asType!=0&&asType!=UnmanagedType.LPArray)
                    throw new NotSupportedException("Use a one-dimensional array with the LPArray convention.");
                var element=ValueShape(type.GetElementType(),ArrayElement(hints),charset);
                part=new Part(element.native+"*","array","call.ptr<"+element.native+">("+slot+",true,0)",element.layout);
                if(hints!=null){
                    if(hints.SizeConst>0)part.metadata["min"]=hints.SizeConst;
                    int length=LengthIndex(p,hints);
                    if(length>=0){
                        var signature=((MethodBase)p.Member).GetParameters();
                        if(length>=signature.Length||length==p.Position)
                            throw new NotSupportedException("Invalid array size parameter on "+p.Name);
                        var size=signature[length].ParameterType;
                        if(size.IsByRef)size=size.GetElementType();
                        var code=StorageCode(size);
                        if(size!=typeof(UIntPtr)&&size!=typeof(IntPtr)&&(code<TypeCode.SByte||code>TypeCode.UInt64))
                            throw new NotSupportedException("Array size argument must be an integer on "+p.Name);
                        part.metadata["lengthArg"]=length;
                    }
                }
            }else if(type.IsPointer){
                if(result||reference||type.GetElementType().IsPointer)
                    throw new NotSupportedException("Use IntPtr for a stored plugin handle.");
                var pointee=type.GetElementType()==typeof(void)?typeof(byte):type.GetElementType();
                var element=pointee==typeof(char)?ValueShape(typeof(ushort)):
                    pointee==typeof(bool)?ValueShape(typeof(byte)):ValueShape(pointee);
                part=new Part(element.native+"*","pointer","call.pointer<"+element.native+">("+slot+")",element.layout);
            }else{
                var value=ValueShape(type,asType,charset);
                part=new Part(value.native+(reference?"*":""),reference?"ref":"value",
                    "call."+(reference?"ptr":"get")+"<"+value.native+">("+slot+")",value.layout);
            }
            if(p.IsOut&&!p.IsIn)part.metadata["outOnly"]=true;
            if(p.IsIn&&!p.IsOut)part.metadata["inOnly"]=true;
            return part;
        }
        static void CheckConvention(CallingConvention kind)
        {
            if(kind!=CallingConvention.Winapi&&kind!=CallingConvention.Cdecl&&kind!=CallingConvention.StdCall)
                throw new NotSupportedException("Unsupported C calling convention "+kind);
        }
        public int Register(MethodInfo method)
        {
            if(indices.TryGetValue(method,out int known))return known;
            var spec=method.GetCustomAttribute<DllImportAttribute>()??
                throw new NotSupportedException("Missing DllImport metadata on "+method);
            var entry=string.IsNullOrEmpty(spec.EntryPoint)?method.Name:spec.EntryPoint;
            var library=spec.Value;
            if(!Regex.IsMatch(entry,@"\A[A-Za-z_][A-Za-z_0-9]*\z")||
               !Regex.IsMatch(library??"",@"\A[A-Za-z_0-9][A-Za-z_0-9.+-]*\z"))
                throw new NotSupportedException("Use a portable C symbol and a library basename for DllImport.");
            if(!method.IsStatic||!spec.PreserveSig||method.IsGenericMethod||
               (method.CallingConvention&CallingConventions.VarArgs)!=0)
                throw new NotSupportedException("Native calls require static, fixed-arity declarations with PreserveSig.");
            CheckConvention(spec.CallingConvention);
            if(symbols.TryGetValue(entry,out var previous)&&previous!=library)
                throw new NotSupportedException("Ambiguous C symbol "+entry+" exported by both "+previous+" and "+library);
            var result=Argument(method.ReturnParameter,0,spec.CharSet);
            var args=method.GetParameters().Select((p,i)=>Argument(p,i+1,spec.CharSet)).ToArray();
            var index=calls.Count;
            // A library can legitimately offer multiple managed declarations
            // (IntPtr, fixed array or pointer) for the same C pointer parameter.
            var signature=result.prototype+"("+string.Join(",",args.Select(a=>a.prototype))+")";
            if(prototypes.TryGetValue(entry,out var contract)&&contract!=signature)
                throw new NotSupportedException("Conflicting C prototypes for "+entry+". Check the DllImport declarations.");
            prototypes[entry]=signature;
            symbols[entry]=library;
            var alias="ps_entry_"+index;
            declarations.AppendLine("extern \"C\" "+result.type+" "+alias+"("+string.Join(",",args.Select(a=>a.type))+
                ") __asm__(PS_SYMBOL(\""+entry+"\"));");
            var expression=alias+"("+string.Join(",",args.Select(a=>a.expression))+")";
            cases.AppendLine("case "+index+": {").AppendLine("call.expect("+args.Length+");");
            bool handles=args.Any(a=>a.type=="void**");
            if(handles)cases.AppendLine("Handles handles(call);");
            if(spec.SetLastError)cases.AppendLine("errno=0;");
            cases.AppendLine((result.type=="void"?"":"auto value=")+expression+";");
            if(spec.SetLastError)cases.AppendLine("call.saveError(errno);");
            if(handles)cases.AppendLine("handles.flush();");
            if(result.type=="void*")cases.AppendLine("call.result(value);");
            else if(result.type.EndsWith("*",StringComparison.Ordinal))cases.AppendLine("call.stringResult(value,text);");
            else if(result.type!="void")cases.AppendLine("call.put(value);");
            cases.AppendLine("return;}");
            calls.Add(new JObject{{"name",entry},{"args",new JArray(args.Select(a=>a.metadata))},
                {"result",result.metadata},{"error",spec.SetLastError}});
            return indices[method]=index;
        }

        public string Generate()
        {
            var src=new StringBuilder("#include \"bridge.hpp\"\nusing namespace poly::abi;\n");
            src.AppendLine("#ifdef __APPLE__").AppendLine("#define PS_SYMBOL(name) \"_\" name")
               .AppendLine("#else").AppendLine("#define PS_SYMBOL(name) name").AppendLine("#endif")
               .Append(structs).Append(declarations)
               .AppendLine("static void dispatch(Call& call,std::vector<uint8_t>& text){")
               .AppendLine("switch(call.id){").Append(cases)
               .AppendLine("default:throw std::invalid_argument(\"Unknown native call\");}}");
            return src.ToString();
        }
    }

    internal sealed partial class ScriptCompiler
    {
        internal NativeImportTable imports;
        static bool NativeImport(MethodInfo method)=>(method.Attributes&MethodAttributes.PinvokeImpl)!=0;
        string ImportForwarder(MethodInfo method)
        {
            if(HostPathImport(method)){
                hostImports.Add(method);
                return "function(R,a){R.step();throw R.exception(\"The host library cannot be loaded on this platform.\",\"System.DllNotFoundException\");}";
            }
            UsesInt64=true;
            imports??=new NativeImportTable();
            int id=imports.Register(method);
            return "function(R,a){R.step();return R.plugins.invoke("+id+",a);}";
        }
    }
}
