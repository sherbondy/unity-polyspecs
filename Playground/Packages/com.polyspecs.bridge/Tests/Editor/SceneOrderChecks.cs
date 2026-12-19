using System.IO;
using NUnit.Framework;
using PolySpecs.Editor;

namespace PolySpecs.Checks.Editor
{
    public sealed class SceneOrderChecks
    {
        [Test]
        public void ScriptRecordsResolveOldAndNewPrefabReferencesWithoutChangingContactOrder()
        {
            const string yaml=@"%YAML 1.1
--- !u!114 &125
MonoBehaviour:
  m_PrefabParentObject: {fileID: 11400008, guid: 0416a8919c464ddabd522040588b4213,
    type: 2}
  m_PrefabInternal: {fileID: 39}
--- !u!114 &26 stripped
MonoBehaviour:
  m_CorrespondingSourceObject: {fileID: 11400008, guid: 0416a8919c464ddabd522040588b4213, type: 3}
  m_PrefabInstance: {fileID: 844}
--- !u!114 &37
MonoBehaviour:
  m_PrefabParentObject: {fileID: 0}
  m_PrefabInternal: {fileID: 0}
--- !u!114 &105
MonoBehaviour:
  nested:
    m_PrefabParentObject: {fileID: 15}
    m_PrefabInternal: {fileID: 16}
--- !u!4 &36
Transform:
  m_PrefabParentObject: {fileID: 77}
  m_PrefabInternal: {fileID: 842}
";
            var ids=SceneCompiler.SceneComponentIds(new StringReader(yaml),true);
            Assert.AreEqual(5,ids.Count);
            foreach(var id in new[]{125UL,37UL,105UL})Assert.AreEqual(id,ids[(0UL,id)]);
            Assert.IsFalse(ids.ContainsKey((0UL,26UL)));
            Assert.IsFalse(ids.ContainsKey((0UL,36UL)));
            Assert.AreEqual(125UL,ids[(39UL,11400008UL)]);
            Assert.AreEqual(26UL,ids[(844UL,11400008UL)]);
            Assert.AreEqual(1,SceneCompiler.SceneComponentIds(new StringReader(yaml)).Count);
        }

        [Test]
        public void SavedPhysicsIncludesShapesAndJointsWithoutChangingPlanarRanks()
        {
            const string scene="%YAML 1.1\n";
            static string Record(int type,int local,int source)=>$@"--- !u!{type} &{local} stripped
Component:
  m_CorrespondingSourceObject: {{fileID: {source}}}
  m_PrefabInstance: {{fileID: 214}}
";
            var text=scene+Record(54,4,5)+Record(65,7,2)+Record(144,10,91)+Record(153,12,6)+
                Record(61,9,8)+Record(233,90,80)+Record(4,17,14)+Record(999,2,66);
            var registrations=SceneCompiler.SceneComponentIds(new StringReader(text),true);
            Assert.AreEqual(4,registrations.Count);
            Assert.AreEqual(4UL,registrations[(214UL,5UL)]);
            Assert.AreEqual(7UL,registrations[(214UL,2UL)]);
            Assert.AreEqual(10UL,registrations[(214UL,91UL)]);
            Assert.AreEqual(12UL,registrations[(214UL,6UL)]);
            var planar=SceneCompiler.SceneComponentIds(new StringReader(text));
            Assert.AreEqual(9UL,planar[(214UL,8UL)]);
            Assert.AreEqual(90UL,planar[(214UL,80UL)]);
        }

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
