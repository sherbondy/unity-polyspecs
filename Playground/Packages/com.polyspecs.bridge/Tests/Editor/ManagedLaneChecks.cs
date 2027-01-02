#if UNITY_6000_7_OR_NEWER
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using NUnit.Framework;
using PolySpecs.Editor;
using Unity.Burst.Intrinsics;
using U = System.Runtime.CompilerServices.Unsafe;

namespace PolySpecs.Checks.Editor
{
    public sealed class ManagedLaneChecks
    {
        [StructLayout(LayoutKind.Explicit, Size = 8)]
        struct Pair
        {
            [FieldOffset(0)] public int bits;
            [FieldOffset(0)] public float first;
            [FieldOffset(4)] public int last;
        }

        static int Reinterpret(float value)
        {
            var a = new Pair { first = value, last = 9 };
            ref int bits = ref a.bits;
            var saved = a;
            a = default;
            bits = 29;
            return saved.bits ^ a.bits ^ saved.last;
        }

        static int AddAndShuffle(float input)
        {
            var a = new v128(input, 3f, -7.25f, 10.5f);
            var b = X86.Sse.add_ps(a, a);
            var c = b;
            c.Float0 = 3.25f;
            c.SInt3 = 17;
            return X86.Sse.shuffle_ps(a, c, 0xb1).SInt2 + b.SInt3 + (X86.Sse.IsSseSupported ? 1 : 0);
        }

        static int Retype(int[] items)
        {
            ref int x = ref U.Add(ref items[0], 1);
            ref byte alias = ref U.As<int, byte>(ref x);
            U.WriteUnaligned(ref alias, 2.5f);
            return U.IsNullRef(ref x) ? -1 : U.ReadUnaligned<int>(ref alias);
        }

        static string Translate(string name)
        {
            var report = new BuildReport();
            var compiler = new ScriptCompiler(report);
            compiler.Register(typeof(ManagedLaneChecks));
            compiler.Register(typeof(Pair));
            compiler.RegisterCallback(typeof(ManagedLaneChecks).GetMethod(name, BindingFlags.NonPublic | BindingFlags.Static));
            var code = compiler.Compile();
            Assert.IsFalse(report.issues.Any(issue => issue.severity == "error"),
                string.Join("\n", report.issues.Select(issue => issue.message)));
            Assert.IsTrue(compiler.UsesAddresses);
            return code;
        }

        [Test]
        public void ExplicitAliasesUseOneCheckedBackingRegion()
        {
            var code = Translate(nameof(Reinterpret));
            StringAssert.Contains("R.pointers.alias(", code);
            StringAssert.Contains("R.pointers.reference(", code);
            Assert.AreEqual(0x3f800000 ^ 29 ^ 9, Reinterpret(1f));
        }

        [Test]
        public void ManagedIntrinsicsKeepTheInstalledProbeAndCompactLanes()
        {
            var code = Translate(nameof(AddAndShuffle));
            StringAssert.Contains("R.pointers.alias(", code);
            // Reading a single lane must never emit a map of every alias.
            StringAssert.DoesNotContain("\"Byte15\"", code);
            Assert.Less(code.Length, 20000);
            Assert.AreEqual(0x41a80000 + 17, AddAndShuffle(1f));
        }

        [Test]
        public void RuntimeReferencesShareTheIlAddressModel()
        {
            var code = Translate(nameof(Retype));
            StringAssert.Contains("R.pointers.managed(", code);
            var words = new[] { 1, 2, 3 };
            Assert.AreEqual(0x40200000, Retype(words));
            CollectionAssert.AreEqual(new[] { 1, 0x40200000, 3 }, words);
        }
    }
}
#endif
