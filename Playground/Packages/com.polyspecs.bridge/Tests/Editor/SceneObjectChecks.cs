using NUnit.Framework;
using PolySpecs.Editor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace PolySpecs.Checks.Editor
{
    public sealed class SceneObjectChecks
    {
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
