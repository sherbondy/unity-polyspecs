using System.IO;
using NUnit.Framework;
using PolySpecs.Editor;

namespace PolySpecs.Checks.Editor
{
    public sealed class SceneOrderChecks
    {
        [Test]
        public void PrefabInstancesRetainTheirOwnContactOrder()
        {
            const string scene="%YAML 1.1\n%TAG !u! tag:unity3d.com,2011:\n";
            static string Component(long id,long prefab,long part)=>$@"--- !u!61 &{id} stripped
BoxCollider2D:
  m_CorrespondingSourceObject: {{fileID: {part}, guid: 17ddf0fe63704a91a39b6cb7035c379c, type: 3}}
  m_PrefabInstance: {{fileID: {prefab}}}
  m_PrefabAsset: {{fileID: 0}}
";
            var source=scene+Component(117,21,19)+Component(84,26,19)+Component(123,26,-5)+
                Component(987,34,7)+Component(986,34,7)+Component(33,24,20).Replace(" stripped","")+
                Component(32,24,29).Replace("  m_PrefabInstance","    m_PrefabInstance");
            var map=SceneCompiler.SceneComponentIds(new StringReader(source));
            Assert.AreEqual(117UL,map[(21UL,19UL)]);
            Assert.AreEqual(84UL,map[(26UL,19UL)]);
            Assert.AreEqual(123UL,map[(26UL,unchecked((ulong)-5L))]);
            Assert.AreEqual(0UL,map[(34UL,7UL)]);
            Assert.AreEqual(4,map.Count);
        }

        [TestCase("", TestName=nameof(ScenesWithoutLocalOverridesUseTheEditorOrdering)+"(Empty)")]
        [TestCase("\u0010\0\0\0", TestName=nameof(ScenesWithoutLocalOverridesUseTheEditorOrdering)+"(Binary)")]
        [TestCase("%YAML 1.1\n--- !u!61 &0 stripped\n", TestName=nameof(ScenesWithoutLocalOverridesUseTheEditorOrdering)+"(ZeroId)")]
        [TestCase("%YAML 1.1\n--- !u!61 &123456789012345678901234567 stripped\n", TestName=nameof(ScenesWithoutLocalOverridesUseTheEditorOrdering)+"(OverflowId)")]
        public void ScenesWithoutLocalOverridesUseTheEditorOrdering(string source)
        {
            Assert.IsEmpty(SceneCompiler.SceneComponentIds(new StringReader(source)));
        }
    }
}
