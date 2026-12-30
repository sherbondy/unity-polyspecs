#if UNITY_6000_7_OR_NEWER
using System.Linq;
using System.Reflection;
using NUnit.Framework;
using PolySpecs.Editor;
using UnityEngine;

namespace PolySpecs.Checks.Editor
{
    public sealed class PlayerBranchChecks
    {
        static int Development() => 5;
        static int Release() => 13;
        static bool SideEffect(bool value) => !value;
        static void Change(ref bool value) => value = !value;

        static int Joined(bool input)
        {
            int id;
            if (input) id = Debug.isDebugBuild ? 1 : 7;
            else id = Application.isEditor ? 2 : 7;
            return id switch {
                1 => Development(), 2 => Development(), 3 => 4, 4 => 5, 5 => 6, 6 => 7,
                7 => Release(), _ => Development()
            };
        }

        static int Inverted()
        {
            bool skip = !Debug.isDebugBuild;
            if (skip) return Release();
            return Development();
        }

        static int Conflicting(bool input)
        {
            bool state = Debug.isDebugBuild;
            if (input) state = true;
            return state ? Development() : Release();
        }

        static int Escaped(bool input)
        {
            bool state = Debug.isDebugBuild;
            if (input) Change(ref state);
            return state ? Development() : Release();
        }

        static int Protected(bool input)
        {
            bool state = Debug.isDebugBuild;
            try { if (input) return 4; }
            finally { state = !state; }
            return state ? Development() : Release();
        }

        static int Observable(bool input)
        {
            bool active = SideEffect(input) & Debug.isDebugBuild;
            return active ? Development() : Release();
        }

        static string[] Compile(string method, bool development, bool fixedProfile)
        {
            var report = new BuildReport();
            var compiler = new ScriptCompiler(report) { DevelopmentPlayer = development };
            if (fixedProfile) compiler.FixedPlatform = (int)RuntimePlatform.EmbeddedLinuxArm64;
            compiler.CaptureTypes(() => {
                compiler.Register(typeof(PlayerBranchChecks));
                compiler.RegisterCallback(typeof(PlayerBranchChecks).GetMethod(method,
                    BindingFlags.NonPublic | BindingFlags.Static));
                compiler.Compile();
            });
            Assert.IsFalse(report.issues.Any(i => i.severity == "error"),
                string.Join("\n",report.issues.Select(i => i.message)));
            return compiler.symbols.Select(symbol => ((string)symbol).Split('.').Last()).ToArray();
        }

        [TestCase(nameof(Inverted), false, true, false, true)]
        [TestCase(nameof(Inverted), true, true, true, false)]
        [TestCase(nameof(Inverted), false, false, true, true)]
        [TestCase(nameof(Joined), false, true, false, true)]
        [TestCase(nameof(Joined), true, true, true, true)]
        [TestCase(nameof(Conflicting), false, true, true, true)]
        [TestCase(nameof(Escaped), false, true, true, true)]
        [TestCase(nameof(Protected), false, true, true, true)]
        public void RetainsOnlyProvablyReachableBranches(string root, bool development,
            bool fixedProfile, bool keepDevelopment, bool keepRelease)
        {
            var names = Compile(root, development, fixedProfile);
            Assert.AreEqual(keepDevelopment, names.Contains(nameof(Development)));
            Assert.AreEqual(keepRelease, names.Contains(nameof(Release)));
        }

        [Test]
        public void KeptEffectsAreEvaluatedEvenWhenTheResultIsKnown()
        {
            var names = Compile(nameof(Observable), false, true);
            CollectionAssert.Contains(names, nameof(SideEffect));
            CollectionAssert.Contains(names, nameof(Release));
            CollectionAssert.DoesNotContain(names, nameof(Development));
        }
    }
}
#endif
