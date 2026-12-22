using NUnit.Framework;
using PolySpecs.Editor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace PolySpecs.Checks.Editor
{
    public sealed class SceneObjectChecks
    {
#if UNITY_6000_7_OR_NEWER
        [Test]
        public void MetadataPreviewsDoNotExhaustTheEditorsSceneMasks()
        {
            var active=SceneManager.GetActiveScene();
            var opened=new System.Collections.Generic.List<Scene>();
            var path=UnityEditor.AssetDatabase.GenerateUniqueAssetPath("Assets/PolySpecsCatalogCheck.unity");
            try{
                // A test can run with an unsaved, untitled scene. Build a
                // separate asset without opening or saving the user's scene.
                System.IO.File.WriteAllText(path,@"%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!1 &1
GameObject:
  serializedVersion: 6
  m_Component:
  - component: {fileID: 2}
  m_Name: Preview marker
  m_TagString: Untagged
  m_IsActive: 1
--- !u!4 &2
Transform:
  m_GameObject: {fileID: 1}
  serializedVersion: 2
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 0, y: 0, z: 0}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 0}
--- !u!1660057539 &9223372036854775807
SceneRoots:
  m_Roots:
  - {fileID: 2}
");
                UnityEditor.AssetDatabase.ImportAsset(path,UnityEditor.ImportAssetOptions.ForceSynchronousImport);
                for(int i=0;i<66;i++){
                    var copy=SceneCompiler.ReadCatalogScene(path);
                    opened.Add(copy);
                    Assert.IsTrue(copy.isLoaded&&EditorSceneManager.IsPreviewScene(copy));
                    var roots=copy.GetRootGameObjects();
                    Assert.AreEqual(1,roots.Length);
                    Assert.AreEqual("Preview marker",roots[0].name);
                    roots[0].name="Copy "+i;
                }
                Assert.AreEqual("Copy 0",opened[0].GetRootGameObjects()[0].name);
                Assert.AreEqual(active,SceneManager.GetActiveScene());
            }finally{
                for(int i=opened.Count-1;i>=0;i--)
                    if(opened[i].IsValid())EditorSceneManager.ClosePreviewScene(opened[i]);
                if(active.IsValid()&&active.isLoaded)SceneManager.SetActiveScene(active);
                UnityEditor.AssetDatabase.DeleteAsset(path);
            }
        }
#endif
        [Test]
        public void VolumeLookupFollowsTheSelectedScene()
        {
            Scene first=default,second=default;
            try{
                first=EditorSceneManager.NewPreviewScene();
                var a=new GameObject("First").AddComponent<PolyVolume>();
                SceneManager.MoveGameObjectToScene(a.gameObject,first);
                Assert.AreSame(a,SceneObjects.InScene<PolyVolume>(first));

                second=EditorSceneManager.NewPreviewScene();
                Assert.IsNull(SceneObjects.InScene<PolyVolume>(second));
                var b=new GameObject("Second").AddComponent<PolyVolume>();
                SceneManager.MoveGameObjectToScene(b.gameObject,second);
                Assert.AreSame(b,SceneObjects.InScene<PolyVolume>(second));

                b.gameObject.SetActive(false);
                Assert.IsNull(SceneObjects.InScene<PolyVolume>(second));
                b.gameObject.SetActive(true);
                b.hideFlags=HideFlags.DontSave;
                Assert.IsNull(SceneObjects.InScene<PolyVolume>(second));
                b.hideFlags=HideFlags.None;
                Assert.AreSame(b,SceneObjects.InScene<PolyVolume>(second));
                Assert.AreSame(a,SceneObjects.InScene<PolyVolume>(first));
            }finally{
                if(second.IsValid())EditorSceneManager.ClosePreviewScene(second);
                if(first.IsValid())EditorSceneManager.ClosePreviewScene(first);
            }
        }
    }
}
