using System;
using System.Linq;
using System.Linq.Expressions;
using NUnit.Framework;
using PolySpecs.Editor;

namespace PolySpecs.Checks.Editor
{
    public sealed class ExpressionLinkChecks
    {
        public delegate void Restore(string key, int value);

        public static Type RuntimeSignature(bool preferDefault)
            => preferDefault ? typeof(Action<string, int>) : typeof(Restore);

        public static Type DelayedSignature() => typeof(Action<object, object>);

        public static LambdaExpression RestoreSetter(bool preferDefault)
        {
            var key = Expression.Parameter(typeof(string), "key");
            var value = Expression.Parameter(typeof(int), "value");
            // This fixture lives in an Editor-only test assembly. Keep the
            // two player-reachable type tokens inside the root callback.
            var signature = preferDefault ? typeof(Action<string, int>) : typeof(Restore);
            return Expression.Lambda(signature, Expression.Empty(), key, value);
        }

        public static Expression<Func<int, int>> Identity()
        {
            var value = Expression.Parameter(typeof(int));
            return Expression.Lambda<Func<int, int>>(value, value);
        }

        static void Check(ScriptCompiler compiler, string key)
        {
            var id = compiler.types["$expressions"]?[key];
            Assert.IsNotNull(id, key);
            StringAssert.Contains("Expression", (string)compiler.symbols[(int)id]);
            StringAssert.EndsWith(".Create", (string)compiler.symbols[(int)id]);
        }

        // Match LensBuild's capture scope. Each closed generic delegate
        // has a distinct dispatch table throughout discovery and emission.
        static ScriptCompiler Link(string root, string delayed = null)
        {
            var report = new BuildReport();
            var compiler = new ScriptCompiler(report);
            compiler.CaptureTypes(() => {
                compiler.RegisterCallback(typeof(ExpressionLinkChecks).GetMethod(root));
                compiler.Compile(() => {
                    if (delayed == null) return;
                    compiler.RegisterCallback(typeof(ExpressionLinkChecks).GetMethod(delayed));
                    delayed = null;
                });
            });
            Assert.IsFalse(report.Failed, string.Join("\n", report.issues.Select(i => i.message)));
            return compiler;
        }

        [Test]
        public void RetainsClosedAndLateBoundSignaturesWhenLambdaUsesATypeArgument()
        {
            var compiler = Link(nameof(RestoreSetter), nameof(DelayedSignature));
            Check(compiler, "System.Action`2<System.String,System.Int32>");
            Check(compiler, Format.TypeKey(typeof(Restore)));
            Check(compiler, "System.Action`2<System.Object,System.Object>");
        }

        [Test]
        public void ATypeLiteralAloneDoesNotPullInTheExpressionRuntime()
        {
            var compiler = Link(nameof(RuntimeSignature));
            Assert.IsNull(compiler.types["$expressions"]);
        }

        [Test]
        public void AClosedLambdaKeepsItsOwnCreator()
        {
            var compiler = Link(nameof(Identity));
            Check(compiler, "System.Func`2<System.Int32,System.Int32>");
        }
    }
}
