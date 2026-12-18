using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal readonly JObject NumericHashes=new JObject();

        // Unity.Mathematics hashes vary with the installed package. Probe the
        // public function on a basis of scalar fields. A hash of a vector or
        // matrix is affine modulo 2^32 in its packed integer components.
        // Include only the coefficients of overloads reached in this scene.
        internal static JArray NumericHashTable(Type type,bool wide)
        {
            if(ModuleName(type.Assembly) is not ("Unity.Mathematics" or "UnityEngine.MathematicsModule")||!NumericData(type)||type.Name=="Random")
                throw new NotSupportedException("Use a Unity.Mathematics numeric type for hashing.");
            var math=type.Assembly.GetType("Unity.Mathematics.math",true);
            var hash=math.GetMethod(wide?"hashwide":"hash",BindingFlags.Public|BindingFlags.Static,
                null,new[]{type},null);
            if(hash==null)throw new NotSupportedException("No public math hash for "+type.Name+".");
            var components=new List<Type>();
            object Fill(Type t,Func<Type,int,object> value,ref int index)
            {
                if(t.IsPrimitive)return value(t,index++);
                object result=Activator.CreateInstance(t);
                foreach(var f in t.GetFields(BindingFlags.Instance|BindingFlags.Public).OrderBy(f=>f.MetadataToken))
                    f.SetValue(result,Fill(f.FieldType,value,ref index));
                return result;
            }
            uint[] Sample(Func<Type,int,object> value)
            {
                int index=0;
                var input=Fill(type,value,ref index);
                object result=hash.Invoke(null,new[]{input});
                if(result is uint scalar)return new[]{scalar};
                return hash.ReturnType.GetFields(BindingFlags.Public|BindingFlags.Instance).OrderBy(f=>f.MetadataToken)
                    .Select(f=>(uint)f.GetValue(result)).ToArray();
            }
            object FromBits(Type t,uint bits)
            {
                if(t==typeof(uint))return bits;
                if(t==typeof(int))return unchecked((int)bits);
                if(t==typeof(bool))return bits!=0;
                if(t==typeof(float))return BitConverter.Int32BitsToSingle(unchecked((int)bits));
                if(t==typeof(double))return BitConverter.Int64BitsToDouble(bits);
                throw new NotSupportedException("Unsupported math hash lane "+t.Name+".");
            }
            var bias=Sample((t,i)=>{components.Add(t);return FromBits(t,0);});
            var rows=new List<uint[]>{bias};
            for(int j=0;j<components.Count;j++){
                var term=Sample((t,i)=>FromBits(t,i==j?1u:0u));
                rows.Add(term.Select((v,k)=>unchecked(v-bias[k])).ToArray());
            }
            // Do not silently accept an incompatible future package algorithm
            // or a host that flushes the one-bit floating-point probes to zero.
            for(int pass=0;pass<3;pass++){
                uint Bits(Type t,int i)=>t==typeof(bool)?(uint)((i+pass)&1):
                    unchecked(0x3f1400edu+(uint)(i+1)*3233413u+(uint)pass*1951u);
                var check=Sample((t,i)=>FromBits(t,Bits(t,i)));
                for(int lane=0;lane<bias.Length;lane++){
                    var n=bias[lane];
                    for(int i=0;i<components.Count;i++)n=unchecked(n+rows[i+1][lane]*Bits(components[i],i));
                    if(check[lane]!=n)
                        throw new NotSupportedException("Unsupported Mathematics hash implementation for "+type.Name+".");
                }
            }
            return JArray.FromObject(rows);
        }

        void RecordNumericHash(Type type,bool wide)
        {
            string key=type.Name+(wide?"Wide":"");
            if(NumericHashes[key]==null)NumericHashes[key]=NumericHashTable(type,wide);
        }
    }
}
