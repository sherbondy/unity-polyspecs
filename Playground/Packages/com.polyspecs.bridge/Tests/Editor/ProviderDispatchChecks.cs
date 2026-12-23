using System.Linq;
using NUnit.Framework;
using PolySpecs.Editor;
using UnityEngine;

namespace PolySpecs.Checks.Editor
{
    public sealed class ProviderDispatchChecks
    {
        public abstract class MissingProvider : ScriptableObject
        {
            public abstract int Sample();
        }

        public abstract class Source : MonoBehaviour
        {
            public abstract int Sample();
        }

        public sealed class Motion : Source
        {
            public override int Sample() => 73;
        }

        public static int Optional(MissingProvider service) => service ? service.Sample() : 5;
        public static int Assigned(Source service) => service != null ? service.Sample() : 7;
        public static int Attach(GameObject host)
        {
            Source source = host.AddComponent<Motion>();
            return source.Sample();
        }

        [Test]
        public void AbsentObjectProviderRetainsCheckedDispatch()
        {
            var report = new BuildReport();
            var compiler = new ScriptCompiler(report);
            compiler.Register(typeof(MissingProvider));
            compiler.RegisterCallback(typeof(ProviderDispatchChecks).GetMethod(nameof(Optional)));
            var body = compiler.Compile();
            Assert.IsFalse(report.Failed, string.Join("\n", report.issues.Select(i => i.message)));
            Assert.IsTrue(report.issues.Any(i => i.code == "PS324" && i.path.Contains("MissingProvider.Sample")));
            StringAssert.Contains("R.nullCall()", body);
        }

        [TestCase(nameof(Assigned), true)]
        [TestCase(nameof(Assigned), false)]
        [TestCase(nameof(Attach), false)]
        public void AuthoredAndCreatedProvidersKeepTheirActualOverride(string entry, bool authored)
        {
            var report = new BuildReport();
            var compiler = new ScriptCompiler(report);
            compiler.Register(typeof(Source));
            compiler.RegisterCallback(typeof(ProviderDispatchChecks).GetMethod(entry));
            if (authored) compiler.Register(typeof(Motion));
            bool loaded = false;
            compiler.Compile(() => {
                if (loaded || authored || entry == nameof(Attach)) return;
                loaded = true;
                compiler.Register(typeof(Motion));
            });
            Assert.IsFalse(report.Failed, string.Join("\n", report.issues.Select(i => i.message)));
            Assert.AreEqual(entry == nameof(Assigned) && !authored, loaded);
            Assert.IsFalse(report.issues.Any(i => i.code == "PS324" && i.path.Contains("Source.Sample")));
            var type = Format.TypeKey(typeof(Motion));
            var slot = compiler.types["$dispatch"].Children().Select(v => v[type]).Where(v => v != null);
            Assert.IsTrue(slot.Any(id => (string)compiler.symbols[(int)id] == type + ".Sample"));
        }
    }
}
