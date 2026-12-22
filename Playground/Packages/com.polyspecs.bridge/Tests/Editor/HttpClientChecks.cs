#if UNITY_6000_7_OR_NEWER
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Threading.Tasks;
using NUnit.Framework;
using PolySpecs.Editor;

namespace PolySpecs.Checks.Editor
{
    public sealed class HttpClientChecks
    {
        static Task<string> Get(string uri)
        {
            return new HttpClient().GetStringAsync(uri);
        }

        static Task<string> Decode(string uri)
        {
            var handler=new HttpClientHandler { AutomaticDecompression=DecompressionMethods.GZip|DecompressionMethods.Deflate };
            return new HttpClient(handler).GetStringAsync(uri);
        }

        [TestCase(nameof(Get),false)]
        [TestCase(nameof(Decode),true)]
        public void LinksTheManagedClientAndTransportWithAnOptionalInflater(string name,bool inflate)
        {
            var report=new BuildReport();
            var compiler=new ScriptCompiler(report);
            // Use the export naming scope. HttpHeaders closes its internal
            // collections over several different value types in one request.
            compiler.CaptureTypes(()=>{
                compiler.RegisterCallback(typeof(HttpClientChecks).GetMethod(name,BindingFlags.NonPublic|BindingFlags.Static));
                compiler.Compile();
            });
            Assert.IsFalse(report.issues.Any(i=>i.severity=="error"),string.Join("\n",report.issues.Select(i=>i.message)));
            Assert.IsTrue(compiler.UsesHttpClient);
            Assert.IsTrue(compiler.SendsRequests);
            Assert.AreEqual(inflate,compiler.UsesHttpInflate);
            Assert.IsTrue(report.emittedDeclarations.Keys.Any(k=>k.StartsWith("System.Net.Http.HttpClient::GetStringAsync(")));
            Assert.IsTrue(report.managedMethods.ContainsKey("UnityEngine.UnityWebRequestModule"));
        }
    }
}
#endif
