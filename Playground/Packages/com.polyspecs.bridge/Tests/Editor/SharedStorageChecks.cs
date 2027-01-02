#if UNITY_6000_7_OR_NEWER
using System;
using System.IO;
using System.Linq;
using Newtonsoft.Json;
using NUnit.Framework;
using PolySpecs.Editor;
using Unity.Burst;

namespace PolySpecs.Checks.Editor
{
    public sealed class SharedStorageChecks
    {
        sealed class World {}
        sealed class Score {}
        sealed class Streak {}
        sealed class SignedHandle {}
        sealed class UnsignedHandle {}
        struct Pair
        {
            public int x;
            public int y;
        }
        static void Adjust(ref int n,int increment){n=unchecked(n+increment);}

        static int Initialize(int seed)
        {
            var main=SharedStatic<int>.GetOrCreate<World>();
            main.Data=seed;
            var points=SharedStatic<int>.GetOrCreate<World,Score>(16);
            points.Data=~seed;
            var pair=SharedStatic<Pair>.GetOrCreate<World,Streak>();
            pair.Data=new Pair{x=seed,y=seed^15};
            return main.Data^points.Data^pair.Data.y;
        }
        static unsafe int ScoreStep(int delta)
        {
            long world=BurstRuntime.GetHashCode64<World>();
            long score=BurstRuntime.GetHashCode64(typeof(Score));
            var handle=SharedStatic<int>.GetOrCreateUnsafe(16,world,score);
            var first=SharedStatic<int>.GetOrCreatePartiallyUnsafeWithHashCode<Score>(16,world);
            var second=SharedStatic<int>.GetOrCreatePartiallyUnsafeWithSubHashCode<World>(16,score);
            var direct=SharedStatic<int>.GetOrCreate(typeof(World),typeof(Score),16);
            var ordinary=SharedStatic<int>.GetOrCreate(typeof(World));
            var alias=first;
            Adjust(ref handle.Data,delta);
            int value=alias.Data;
            second.Data^=ordinary.Data;
            var p=(int*)direct.UnsafeDataPointer;
            *p=unchecked(*p+11);
            if(p!=handle.UnsafeDataPointer||p==ordinary.UnsafeDataPointer)throw new InvalidOperationException();
            return unchecked(31*value+second.Data+17*first.Data+handle.Data);
        }
        static unsafe int PairStep(int delta)
        {
            var a=SharedStatic<Pair>.GetOrCreate<World,Streak>();
            var b=SharedStatic<Pair>.GetOrCreate(typeof(World),typeof(Streak));
            var p=(int*)b.UnsafeDataPointer;
            ref Pair alias=ref a.Data;
            p[1]=unchecked(p[1]+delta);
            Adjust(ref alias.x,alias.y);
            var snapshot=b.Data;
            alias.y^=42;
            return unchecked(p[0]*13+alias.y+snapshot.y*23);
        }
        static unsafe int HandleStep(int value)
        {
            // Force address-aware IL and use both the original and an aliased
            // reference. The same ldind.i would read a pointer in a T** loop.
            int* scratch=stackalloc int[2];
            var left=SharedStatic<IntPtr>.GetOrCreate<World,SignedHandle>();
            var right=SharedStatic<UIntPtr>.GetOrCreate<World,UnsignedHandle>();
            ref IntPtr alias=ref left.Data;
            alias=new IntPtr(value);
            right.Data=new UIntPtr(unchecked((uint)~value));
            IntPtr signed=left.Data;
            UIntPtr unsigned=right.Data;
            if(alias.ToInt64()!=value||unsigned.ToUInt64()!=unchecked((uint)~value))
                throw new InvalidOperationException();
            scratch[0]=signed.ToInt32();
            scratch[1]=unchecked((int)unsigned.ToUInt32());
            if(scratch[0]!=value||scratch[1]!=~value)throw new InvalidOperationException();
            left.Data=IntPtr.Zero;
            return alias==IntPtr.Zero?scratch[1]:scratch[0];
        }

        static int HashStep(int value)
        {
            var t=(value&1)==0?typeof(Score):typeof(World);
            long bits=BurstRuntime.GetHashCode64(t);
            int small=BurstRuntime.GetHashCode32(t);
            if((value&1)!=0&&bits!=BurstRuntime.GetHashCode64<World>())throw new InvalidOperationException();
            if((value&1)==0&&small!=BurstRuntime.GetHashCode32<Score>())throw new InvalidOperationException();
            return unchecked((int)(bits>>32)^(int)bits^small);
        }

        [Test]
        public void CaptureSharedStorage()
        {
            var compilerReport=new BuildReport();
            var compiler=new ScriptCompiler(compilerReport);
            compiler.Register(typeof(SharedStorageChecks));
            var list=new Func<int,int>[] {Initialize,ScoreStep,PairStep,HashStep,HandleStep};
            var callbacks=list.Select(f=>new{id=compiler.RegisterCallback(f.Method),name=f.Method.Name}).ToArray();
            var random=new Random(73);
            var inputs=Enumerable.Range(0,128).Select(i=>i switch{
                0=>7,1=>0,2=>int.MinValue,3=>int.MaxValue,_=>random.Next(int.MinValue,int.MaxValue)
            }).ToArray();
            var results=inputs.Select((x,i)=>list.Select((f,j)=>j==0&&i>0?(int?)null:f(x)).ToArray()).ToArray();
            var program=compiler.Compile();
            Assert.IsFalse(compilerReport.issues.Any(i=>i.severity=="error"),string.Join("\n",compilerReport.issues.Select(i=>i.message)));
            Assert.IsTrue(compiler.UsesAddresses);
            var dir="Builds/Captures/shared-storage";
            Directory.CreateDirectory(dir);
            File.WriteAllText(dir+"/methods.js",program);
            File.WriteAllText(dir+"/scene.json",JsonConvert.SerializeObject(new{
                v=1,types=compiler.types,symbols=compiler.symbols,nodes=Array.Empty<int>(),i64=true,
                pointers=compiler.AddressLayouts(),valueContracts=true,
                plugins=new{calls=compiler.imports.calls,native=compiler.imports.required}
            }));
            File.WriteAllText(dir+"/expected.json",JsonConvert.SerializeObject(new{callbacks,inputs,results}));
        }
    }
}
#endif
