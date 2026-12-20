#if UNITY_EDITOR
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using NUnit.Framework;
using Unity.Cinemachine;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    // UnityTest runs before LateUpdate. Count actual completed camera updates
    // on a separate observer object, including the first loaded frame.
    [DefaultExecutionOrder(32000)]
    public sealed class CourseObserver : MonoBehaviour
    {
        public Action afterCameras;
        void LateUpdate()=>afterCameras?.Invoke();
    }

    // Observe the imported scenes without attaching a script to their objects.
    // Start with neutral devices, then compare the same three frame numbers on Lens.
    public sealed class CourseChecks : InputTestFixture
    {
        [Serializable] sealed class View
        {
            public string name;
            public int channels;
            public string active;
            public bool ortho;
            public float[] viewport;
            public float lens, near, far, aspect;
            public Vector3 position;
            public Quaternion rotation;
        }
        [Serializable] sealed class Row
        {
            public int frame;
            public List<View> views = new();
        }
        [Serializable] sealed class Shot
        {
            public string file;
            public List<Row> rows = new();
        }
        static void Read(Shot data, Scene scene, int frame)
        {
            var r=new Row { frame=frame };
            foreach(var view in scene.GetRootGameObjects().SelectMany(g=>g.GetComponentsInChildren<Camera>(false))
                .Where(c=>c.enabled && c.targetDisplay==0 && !c.targetTexture).OrderBy(c=>c.depth))
            {
                var brain=view.GetComponent<CinemachineBrain>();
                var rect=view.rect;
                var active=brain ? brain.ActiveVirtualCamera : null;
                r.views.Add(new View {
                    name=view.name, channels=brain?(int)brain.ChannelMask:0,
                    active=active?.Name??string.Empty,
                    ortho=view.orthographic,
                    viewport=new[]{rect.x,rect.y,rect.width,rect.height},
                    lens=view.orthographic?view.orthographicSize:view.fieldOfView,
                    near=view.nearClipPlane, far=view.farClipPlane, aspect=view.aspect,
                    position=view.transform.position, rotation=view.transform.rotation
                });
            }
            data.rows.Add(r);
        }

        [UnityTest]
        public IEnumerator RecordViews()
        {
            var paths=Directory.GetFiles("Assets/Samples/Cinemachine", "*.unity", SearchOption.AllDirectories)
                .OrderBy(path=>path,StringComparer.Ordinal).ToArray();
            Assert.AreEqual(20, paths.Length);
            var original=SceneManager.GetActiveScene();
            var before=Time.captureDeltaTime;
            var scale=Time.timeScale;
            var gravity=Physics.gravity;
            var gravity2D=Physics2D.gravity;
            InputSystem.AddDevice<Mouse>();
            InputSystem.AddDevice<Keyboard>();
            var destination="Builds/Views-"+Guid.NewGuid().ToString("N");
            bool batch=Application.isBatchMode && Application.productName=="Rigs";
            if(batch)Directory.CreateDirectory(destination);
            var random=UnityEngine.Random.state;
            var observer=new GameObject("Camera measurements").AddComponent<CourseObserver>();
            string watched=null;
            int step=0;
            Shot shot=null;
            void Loaded(Scene scene,LoadSceneMode mode)
            {
                if(scene.path!=watched)return;
                UnityEngine.Random.InitState(0x505356);
                observer.afterCameras=()=>{
                    if(++step==2||step==30||step==60)Read(shot,scene,step);
                };
            }
            SceneManager.sceneLoaded+=Loaded;
            try
            {
                for(int i=0;i<paths.Length;i++)
                {
                    var file=paths[i];
                    Physics.gravity=gravity;
                    Physics2D.gravity=gravity2D;
                    Time.timeScale=1;
                    Time.captureDeltaTime=1f/30;
                    Debug.Log("Views "+i+" "+Path.GetFileNameWithoutExtension(file));
                    watched=file;step=0;shot=new Shot {file=file};
                    var op=EditorSceneManager.LoadSceneAsyncInPlayMode(file,new LoadSceneParameters(LoadSceneMode.Additive));
                    while(!op.isDone) yield return null;
                    var scene=SceneManager.GetSceneByPath(file);
                    Assert.IsTrue(scene.isLoaded && SceneManager.SetActiveScene(scene));
                    for(int wait=0;step<60&&wait<100;wait++)yield return null;
                    observer.afterCameras=null;
                    Assert.AreEqual(3,shot.rows.Count);
                    if(batch)File.WriteAllText(Path.Combine(destination,i.ToString("D2")+".json"),JsonUtility.ToJson(shot));
                    SceneManager.SetActiveScene(original);
                    yield return SceneManager.UnloadSceneAsync(scene);
                    yield return null;
                }
                Debug.Log("Views checked 20 scenes, 60 frames each");
                if(batch)File.WriteAllText("Builds/latest-views.txt",destination);
            }
            finally
            {
                SceneManager.sceneLoaded-=Loaded;
                UnityEngine.Object.Destroy(observer.gameObject);
                UnityEngine.Random.state=random;
                Time.captureDeltaTime=before;
                Time.timeScale=scale;
                Physics.gravity=gravity;
                Physics2D.gravity=gravity2D;
            }
        }
    }
}
#endif
