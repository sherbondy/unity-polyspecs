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
