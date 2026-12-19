using System;
using System.Collections.Generic;
using System.IO;
using NUnit.Framework;
using PolySpecs.Editor;
using Binding = PolySpecs.Editor.SceneScriptMigration.Binding;

namespace PolySpecs.Checks.Editor
{
    public class SceneScriptMigrationChecks
    {
        const string Header="%YAML 1.1\n%TAG !u! tag:unity3d.com,2011:\n";
        const string Guid="417d96358c17408f809f9af4538284df";
        const string Target="  m_Script: {fileID: 11500000, guid: "+Guid+", type: 3}";
        const string Local="  m_Script: {fileID: 9876}";
        const string State="  m_Value: 42\n  m_Owned:\n    m_Script: {fileID: 9876}\n";
        const string Old="--- !u!115 &9876\nMonoScript:\n  m_AssemblyName: Library.dll\n  m_Namespace: Library\n  m_ClassName: Device\n";
        const string Link="--- !u!114 &-23\nMonoBehaviour:\n"+Local+"\n"+State;
        const string Present="--- !u!114 &40\nMonoBehaviour:\n"+Target+"\n";
        static Binding Map(bool witness=false)=>new Binding("Library","Library","Device",Guid,11500000,"Library.V2.Device",witness);
        static string Run(string source,params Binding[] bindings)=>
            SceneScriptMigration.Rewrite(source,()=>bindings,new List<string>());

        [Test]
        public void KeepsDataAndLineEndingsRegardlessOfRecordOrder()
        {
            foreach(var source in new[]{Header+Old+Link,Header+Link+Old})
            foreach(var ending in new[]{"\n","\r\n"}){
                var input=source.Replace("\n",ending);
                var expected=source.Replace("\n"+Local,"\n"+Target).Replace("\n",ending);
                var changes=new List<string>();
                var actual=SceneScriptMigration.Rewrite(input,()=>new[]{Map()},changes);
                Assert.AreEqual(1,changes.Count);
                StringAssert.Contains("-23",changes[0]);
                Assert.AreEqual(expected,actual);
                Assert.AreEqual(actual,SceneScriptMigration.Rewrite(actual,()=>throw new Exception("Should not scan"),changes));
            }
        }

        [Test]
        public void NamespaceOnlyMoveAcrossAssembliesNeedsSameDestinationInScene()
        {
            var input=Header+Link+Old;
            Assert.AreEqual(input,Run(input,Map(true)));
            var decoy=input+Present.Replace(Guid,"12345678901234567890123456789012");
            Assert.AreEqual(decoy,Run(decoy,Map(true)));
            StringAssert.Contains("--- !u!114 &-23\nMonoBehaviour:\n"+Target,Run(input+Present,Map(true)));
        }

        [Test]
        public void RefusesAmbiguityAndUnrelatedObjects()
        {
            var input=Header+Old+Link;
            Assert.AreEqual(input,Run(input));
            Assert.AreEqual(input,Run(input,Map(),new Binding("Library","Library","Device",Guid,9,"Library.V3.Device")));
            foreach(var outside in new[]{input.Replace("Library.dll","Another.dll"),input.Replace("Library\n","Different\n"),
                input.Replace("Device","Different"),input.Replace("!u!115","!u!114"),input.Replace("&-23","&-23 stripped"),
                input.Replace("9876}","0}"),input.Replace(Local,"  m_Script: {fileID: 9876, guid: "+Guid+", type: 3}")})
                Assert.AreEqual(outside,Run(outside,Map()));
            Assert.Throws<InvalidDataException>(()=>Run(input+Link,Map()));
            Assert.Throws<InvalidDataException>(()=>Run(input+Local,Map()));
            Assert.Throws<InvalidDataException>(()=>Run(Header+Old+"  m_Namespace: Other\n"+Link,Map()));
        }

        [TestCase("../Scene.unity")]
        [TestCase("Assets/../Scene.unity")]
        [TestCase("Packages/example/Scene.unity")]
        [TestCase("Assets/folder\\Scene.unity",TestName="RejectsMixedSeparators")]
        [TestCase("Assets/Level.prefab")]
        public void RequiresScenePathInAssets(string path)
        {
            Assert.Throws<ArgumentException>(()=>SceneScriptMigration.Inspect(path));
        }
    }
}
