using System;
using System.Linq;
using NUnit.Framework;
using PolySpecs.Editor;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;
using BuildOptions=PolySpecs.Editor.BuildOptions;

namespace PolySpecs.Checks.Editor
{
    // Live analysis exercises the policy without scanning the user's scene,
    // opening sockets, reading a saved pairing key or producing a Lens.
    public sealed class ExportChecks
    {
        static BuildOptions Profile()=>new BuildOptions
        {
            mode=BuildMode.Live, pairingKey=Guid.NewGuid().ToString("N")
        };

        [Test]
        public void SeparatesDisplacementFromAForegroundOverlay()
        {
            var reference=new Color(.4f,.7f,.95f);
            var d=new Color(.2f,.4f,.1f);
            var transmission=new Color(.3f,.5f,.9f);
            var flat=VfxRefraction.Encode(d,d+transmission,d+transmission*reference,reference,out bool crosses);
            Assert.IsFalse(crosses);
            Assert.AreEqual(VfxRefraction.Neutral,flat);
            var displaced=VfxRefraction.Encode(d,d+transmission,d+transmission*new Color(.43f,.64f,.2f),reference,out crosses);
            Assert.IsTrue(crosses);
            Assert.AreEqual(159,displaced.r);
            Assert.AreEqual(67,displaced.g);
            Assert.AreEqual(255,displaced.b);
            Assert.AreEqual(VfxRefraction.Neutral,VfxRefraction.Encode(d,d,d,reference,out _));
        }

        [Test]
        public void BakesDelayedEmissionsWithoutAllocatingTheirBlankFrames()
        {
            var w=new VfxBaker.CaptureWindow();
            for(int i=0;i<147;i++)Assert.IsFalse(w.Sample(false));
            for(int i=0;i<38;i++)Assert.IsTrue(w.Sample(true));
            for(int i=0;i<4;i++)Assert.IsFalse(w.Sample(false));
            Assert.IsFalse(w.Sample(true));
            Assert.IsTrue(w.Complete&&w.Loop);
            Assert.AreEqual(147,w.Lead);
            Assert.AreEqual(38,w.Length);
            Assert.AreEqual(4,w.Gap);
        }

        [Test]
        public void CaptureTerminatesForEmptySingleAndContinuousEffects()
        {
            var w=new VfxBaker.CaptureWindow();
            for(int i=0;i<240;i++)Assert.IsFalse(w.Sample(false));
            Assert.IsTrue(w.Complete&&!w.Loop);
            Assert.AreEqual(0,w.Length);
            w=default;
            for(int i=0;i<36;i++)w.Sample(i<9);
            Assert.IsTrue(w.Complete&&!w.Loop);
            Assert.AreEqual(9,w.Length);
            w=default;
            for(int i=0;i<60;i++)Assert.IsTrue(w.Sample(true));
            Assert.IsTrue(w.Complete&&w.Loop);
            Assert.AreEqual(60,w.Length);
        }

        [TestCase(100000000L,25000000L)]
        [TestCase(0L,1L)]
        [TestCase(23000000L,23000000L)]
        public void ClampsTheFinalBudget(long requested,long expected)
        {
            var profile=Profile();
            profile.budgetBytes=requested;
            var report=LensBuild.Analyze(profile);
            Assert.IsFalse(report.Failed);
            Assert.IsFalse(report.accepted,"Analysis cannot certify an unsigned package.");
            Assert.AreEqual(expected,report.budgetBytes);
            StringAssert.DoesNotContain(profile.pairingKey,report.ToJson());
        }

        [TestCase("E Q F1 F12 9 Shift",1.75f,null)]
        [TestCase("E Q F1 F12 9 Shift Esc",0,"PS312")]
        [TestCase("E F13",0,"PS312")]
        [TestCase("",.01f,"PS311")]
        [TestCase("E Q",float.NaN,"PS311")]
        public void ChecksFlatPanelOptions(string keys,float aspect,string issue)
        {
            var profile=Profile();
            profile.screenKeys=keys;
            profile.displayAspect=aspect;
            var report=LensBuild.Analyze(profile);
            Assert.AreEqual(issue!=null,report.Failed,report.ToJson());
            if(issue!=null)Assert.IsTrue(report.issues.Any(i=>i.code==issue));
        }

        [TestCase("",false)]
        [TestCase("OnClick",true)]
        public void DistinguishesAnUnusedEventSlotFromABrokenReceiver(string name,bool broken)
        {
            var scene=EditorSceneManager.NewPreviewScene();
            try
            {
                var root=new GameObject("Press",typeof(RectTransform)){hideFlags=HideFlags.HideAndDontSave};
                SceneManager.MoveGameObjectToScene(root,scene);
                var button=root.AddComponent<Button>();
                using(var entry=new SerializedObject(button))
                {
                    var slots=entry.FindProperty("m_OnClick.m_PersistentCalls.m_Calls");
                    slots.arraySize=1;
                    var slot=slots.GetArrayElementAtIndex(0);
                    slot.FindPropertyRelative("m_MethodName").stringValue=name;
                    slot.FindPropertyRelative("m_CallState").intValue=2;
                    entry.ApplyModifiedPropertiesWithoutUndo();
                }
                var report=new BuildReport();
                var compiler=new SceneCompiler(new BuildOptions(),report);
                compiler.Callbacks("Press",button.onClick,button,"m_OnClick");
                Assert.AreEqual(broken,report.issues.Any(i=>i.code=="PS218"),report.ToJson());
            }
            finally
            {
                EditorSceneManager.ClosePreviewScene(scene);
            }
        }
    }
}
