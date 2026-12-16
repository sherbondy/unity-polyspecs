using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using Newtonsoft.Json.Linq;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    // Target compilers classify aggregates differently from scalars,
    // including homogeneous float aggregates and large return values.
    // Emit a concrete prototype and verify the C layout on both targets.
    internal sealed partial class NativeImportTable
    {
        sealed class Shape
        {
            public readonly string native;
            public readonly int size;
            public readonly JToken layout;
            public Shape(string native,int size,JToken layout){
                this.native=native;this.size=size;this.layout=layout;
            }
            public Shape(string native,int size,string layout):this(native,size,new JValue(layout)){}
        }
        readonly Dictionary<Type,Shape> shapes=new Dictionary<Type,Shape>();
        readonly HashSet<Type> pending=new HashSet<Type>();
        readonly StringBuilder structs=new StringBuilder();

        static bool Wide(CharSet charset)=>charset==CharSet.Unicode;
        static bool WideText(CharSet charset,UnmanagedType encoding)=>encoding switch{
            0=>Wide(charset),UnmanagedType.LPWStr=>true,
            UnmanagedType.LPStr or UnmanagedType.LPUTF8Str or UnmanagedType.LPTStr=>false,
            _=>throw new NotSupportedException("Unsupported native string encoding "+encoding)
        };
        // Mono encodes an LPArray with no declared element override
        // using NATIVE_TYPE_MAX (0x50). The element's normal ABI applies.
        static UnmanagedType ArrayElement(MarshalAsAttribute hints)=>
            hints==null||(int)hints.ArraySubType==0x50?0:hints.ArraySubType;
        static bool Pointer(Type type)=>type==typeof(IntPtr);
        static bool Numeric(Type type)=>type.IsPrimitive||type.IsEnum;
        static Shape Scalar(Type type,UnmanagedType asType,CharSet charset)
        {
            if(type.IsEnum)type=Enum.GetUnderlyingType(type);
            if(type==typeof(bool)){
                switch(asType){
                    case UnmanagedType.U1:case UnmanagedType.I1:return new Shape("uint8_t",1,"Bool1");
                    case 0:case UnmanagedType.Bool:return new Shape("int32_t",4,"Bool4");
                    default:throw new NotSupportedException("Unsupported Boolean representation "+asType);
                }
            }
            if(type==typeof(char)){
                switch(asType){
                    case UnmanagedType.U1:case UnmanagedType.I1:return new Shape("uint8_t",1,"Byte");
                    case UnmanagedType.U2:case UnmanagedType.I2:return new Shape("uint16_t",2,"UInt16");
                    case 0:return Wide(charset)?new Shape("uint16_t",2,"UInt16"):new Shape("uint8_t",1,"Byte");
                    default:throw new NotSupportedException("Unsupported character representation "+asType);
                }
            }
            var (cpp,kind,size)=Type.GetTypeCode(type) switch{
                TypeCode.Byte=>("uint8_t",UnmanagedType.U1,1),TypeCode.SByte=>("int8_t",UnmanagedType.I1,1),
                TypeCode.Int16=>("int16_t",UnmanagedType.I2,2),TypeCode.UInt16=>("uint16_t",UnmanagedType.U2,2),
                TypeCode.Int32=>("int32_t",UnmanagedType.I4,4),TypeCode.UInt32=>("uint32_t",UnmanagedType.U4,4),
                TypeCode.Int64=>("int64_t",UnmanagedType.I8,8),TypeCode.UInt64=>("uint64_t",UnmanagedType.U8,8),
                TypeCode.Single=>("float",UnmanagedType.R4,4),TypeCode.Double=>("double",UnmanagedType.R8,8),
                _=>throw new NotSupportedException("No native scalar for "+type)
            };
            if(asType!=0&&asType!=kind)throw new NotSupportedException("Incompatible native representation "+asType+" for "+type);
            return new Shape(cpp,size,type.Name);
        }

        Shape ValueShape(Type type,UnmanagedType asType=0,CharSet charset=CharSet.None)
        {
            if(type==typeof(void))return new Shape("void",0,"Void");
            // UIntPtr is the managed counterpart of uintptr_t and size_t.
            // The call frame stores its exact unsigned bits on both LP64 targets.
            if(type==typeof(UIntPtr)){
                if(asType!=0&&asType!=UnmanagedType.SysUInt&&asType!=UnmanagedType.U8)
                    throw new NotSupportedException("Expected a pointer-sized unsigned integer.");
                return new Shape("uintptr_t",8,"UInt64");
            }
            if(Pointer(type)||type.IsPointer)
                throw new NotSupportedException("An embedded native address cannot be copied as value data. "+type);
            if(Numeric(type))return Scalar(type,asType,charset);
            if(asType!=0&&asType!=UnmanagedType.Struct||!type.IsValueType||type.IsByRefLike||type.ContainsGenericParameters||
                type.IsAutoLayout||type==typeof(decimal)||type==typeof(DateTime))
                throw new NotSupportedException("Expected a sequential or non-overlapping explicit native struct. Found "+type);
            if(shapes.TryGetValue(type,out var item))return item;
            if(!pending.Add(type))throw new NotSupportedException("Recursive native layout for "+type);
            try{
                var schema=type.StructLayoutAttribute;
                int pack=schema.Pack==0?8:schema.Pack;
                if(pack<=0||(pack&(pack-1))!=0||pack>128)
                    throw new NotSupportedException("Invalid native alignment for "+type);
                var fields=type.GetFields(BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance)
                    .Where(f=>type!=typeof(Color32)||f.IsPublic).OrderBy(f=>f.MetadataToken).ToArray();
                var metadata=new JArray();
                var entries=new List<(FieldInfo field,Shape element,int count,JToken layout)>();
                foreach(var field in fields){
                    var hints=field.GetCustomAttribute<MarshalAsAttribute>();
                    var kind=hints?.Value??0;
                    var t=field.FieldType;
                    if(t.IsArray&&t.GetArrayRank()==1&&kind==UnmanagedType.ByValArray&&hints.SizeConst>0){
                        var nested=ValueShape(t.GetElementType(),ArrayElement(hints),schema.CharSet);
                        entries.Add((field,nested,hints.SizeConst,new JObject{{"element",nested.layout},{"count",hints.SizeConst}}));
                    }else if(t==typeof(string)&&kind==UnmanagedType.ByValTStr&&hints.SizeConst>0){
                        var nested=Scalar(typeof(char),0,schema.CharSet);
                        entries.Add((field,nested,hints.SizeConst,new JObject{{"width",nested.size},{"count",hints.SizeConst}}));
                    }else{
                        var nested=ValueShape(t,kind,schema.CharSet);
                        entries.Add((field,nested,0,nested.layout));
                    }
                }
                var name="PSRecord"+shapes.Count;
                int size=Marshal.SizeOf(type);
                if(size<1||size>1048576)throw new NotSupportedException("Invalid native struct size for "+type);
                var lines=new StringBuilder();var checks=new StringBuilder();
                lines.AppendLine("#pragma pack(push,"+pack+")").AppendLine("struct "+name+" {");
                var ordered=entries.Select(e=>(e,pos:checked((int)Marshal.OffsetOf(type,e.field.Name)))).OrderBy(p=>p.pos);
                int end=0,k=0;
                foreach(var (e,pos) in ordered){
                    int bytes=checked(e.element.size*Math.Max(1,e.count));
                    if(pos<end||pos>size-bytes)
                        throw new NotSupportedException("Overlapping or out-of-range native field "+type+"."+e.field.Name);
                    if(type.IsExplicitLayout&&pos>end)lines.AppendLine("uint8_t pad"+k+"["+(pos-end)+"];");
                    var id="f"+k++;
                    lines.AppendLine(e.element.native+" "+id+(e.count==0?"":"["+e.count+"]")+";");
                    checks.AppendLine("static_assert(offsetof("+name+","+id+")=="+pos+", \"Native field offset mismatch\");");
                    metadata.Add(new JArray(e.field.Name,pos,e.layout));
                    end=pos+bytes;
                }
                if(schema.Size>0&&schema.Size>end)lines.AppendLine("uint8_t tail["+(schema.Size-end)+"];");
                lines.AppendLine("};").AppendLine("#pragma pack(pop)");
                checks.AppendLine("static_assert(sizeof("+name+")=="+size+", \"Native struct size mismatch\");");
                structs.Append(lines).Append(checks);
                return shapes[type]=new Shape(name,size,new JArray(size,TypeKey(type),metadata));
            }finally{pending.Remove(type);}
        }
        public JToken Layout(Type type)
        {
            if(Pointer(type))return new JValue("Handle");
            return ValueShape(type).layout;
        }
    }
}
