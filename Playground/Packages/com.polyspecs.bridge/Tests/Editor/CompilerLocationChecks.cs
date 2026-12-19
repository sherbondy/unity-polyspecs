using System.IO;
using NUnit.Framework;
using PolySpecs.Editor;

namespace PolySpecs.Checks.Editor
{
    public sealed class CompilerLocationChecks
    {
        [Test] public void SelectCompilerFromRunningEditor()
        {
            var root=Path.Combine(Path.GetTempPath(),"PolySpecs-compiler-"+System.Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(Path.Combine(root,"Frameworks"));
            try{
                var old=Path.Combine(root,"Tools","libdxcompiler.dylib");
                var current=Path.Combine(root,"Frameworks","libdxcompiler.dylib");
                Assert.AreEqual(old,KernelCompiler.DxcPath(root));
                File.WriteAllBytes(current,new byte[0]);
                Assert.AreEqual(current,KernelCompiler.DxcPath(root));
            }
            finally{Directory.Delete(root,true);}
        }
#if UNITY_6000_7_OR_NEWER
        const string Component="%YAML 1.1\n--- !u!114 &303\nMonoBehaviour:\n  m_GameObject: {fileID: 29}\n"+
            "  m_Script: {fileID: 1997211142, guid: f5f67c52d1564df4a8936ccd202a3bd8, type: 3}\n  m_ForceModuleActive: 0\n";

        static bool Match(string text)=>RetiredModule.Match(new StringReader(text),303,29);
        [Test] public void RecognizeDefaultAssemblyAndSourceReferences(){
            Assert.IsTrue(Match(Component));
            Assert.IsTrue(Match(Component.Replace("1997211142","11500000").Replace("f5f67c52d1564df4a8936ccd202a3bd8","2d49b7c1bcd2e07499844da127be038d")));
        }
        [TestCase("29}","30}",TestName=nameof(UncertainIdentityOrConfigurationRemainsAnError)+"(OtherObject)")]
        [TestCase("&303","&3030",TestName=nameof(UncertainIdentityOrConfigurationRemainsAnError)+"(LongerIdentifier)")]
        [TestCase("1997211142","1077351063",TestName=nameof(UncertainIdentityOrConfigurationRemainsAnError)+"(OtherFile)")]
        [TestCase("f5f67c52","f5f67c53",TestName=nameof(UncertainIdentityOrConfigurationRemainsAnError)+"(OtherAssembly)")]
        [TestCase("Active: 0","Active: 1",TestName=nameof(UncertainIdentityOrConfigurationRemainsAnError)+"(Forced)")]
        [TestCase("m_ForceModuleActive: 0","",TestName=nameof(UncertainIdentityOrConfigurationRemainsAnError)+"(MissingSetting)")]
        [TestCase("m_Script:","m_Script: {fileID: 0}\n  m_Script:",TestName=nameof(UncertainIdentityOrConfigurationRemainsAnError)+"(RepeatedScript)")]
        [TestCase("%YAML","X",TestName=nameof(UncertainIdentityOrConfigurationRemainsAnError)+"(ForeignHeader)")]
        [TestCase("  m_Script","--- !u!114 &304\nMonoBehaviour:\n  m_Script",TestName=nameof(UncertainIdentityOrConfigurationRemainsAnError)+"(OtherComponent)")]
        public void UncertainIdentityOrConfigurationRemainsAnError(string from,string to)
            =>Assert.IsFalse(Match(Component.Replace(from,to)));
#endif
    }
}
