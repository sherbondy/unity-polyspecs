#if UNITY_STANDALONE_OSX && !UNITY_EDITOR
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Linq;

using Unity.Cinemachine;

using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.SceneManagement;

namespace PolySpecs.Measurements
{
    // UnityTest runs before LateUpdate. Count actual completed camera updates
    // on a separate observer object, including the first loaded frame.
    [DefaultExecutionOrder(32000)]
    public sealed class PlayerCameraObserver : MonoBehaviour
    {
        public Action afterCameras, fixedCamera, beforeCameras;
        void FixedUpdate()=>fixedCamera?.Invoke();
        void Update()=>beforeCameras?.Invoke();
        void LateUpdate()=>afterCameras?.Invoke();
    }

    // Observe the imported scenes without attaching a script to their objects.
    // Start with neutral devices, then compare the same three frame numbers on Lens.
    public sealed class ViewCapture : MonoBehaviour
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
            public string[] enabled;
            public List<View> views = new();
        }
        [Serializable] sealed class Shot
        {
            public string file;
            public List<Row> rows = new();
            public string[] roots;
            public int[] siblings;
            public string[] byId;
            public List<string> order = new();
            public List<Clock> clocks = new();
            
        }
        static void Read(Shot data, Scene scene, int frame)
        {
            var r=new Row { frame=frame, enabled=Camera.allCameras.Where(v=>v.targetDisplay==0&&!v.targetTexture).Select(v=>v.name).ToArray() };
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

        [Serializable] sealed class Clock {
            public string stage;
            public int sequence, rendered=Time.frameCount;
            public double time=Time.timeAsDouble, fixedTime=Time.fixedTimeAsDouble, unscaled=Time.unscaledTimeAsDouble,
                fixedUnscaled=Time.fixedUnscaledTimeAsDouble, level=Time.timeSinceLevelLoadAsDouble;
            public double realtime=Time.realtimeSinceStartupAsDouble;
            public float priorFixed=Time.fixedUnscaledDeltaTime;
            public float dt=Time.deltaTime,fixedDelta=Time.fixedDeltaTime,unscaledDt=Time.unscaledDeltaTime,smooth=Time.smoothDeltaTime;
        }
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        static void Begin()
        {
            if(Application.isBatchMode&&Application.productName=="Rigs"&&SceneManager.GetActiveScene().name=="Stage")
                new GameObject("Check cameras").AddComponent<ViewCapture>();
        }

        static void Require(bool condition)
        {
            if(!condition)throw new InvalidOperationException("Camera reference failed.");
        }

        IEnumerator Start()
        {
            var baseFolder=Directory.GetParent(Application.dataPath).Parent.FullName.Replace('\\','/');
            Require(System.Text.RegularExpressions.Regex.IsMatch(baseFolder,@"/\.work/Unity67/Rigs/Builds/ViewPlayer-[a-f0-9]{32}$"));
            Require(SceneManager.sceneCountInBuildSettings==21&&SceneManager.sceneCount==1);
            var paths=Enumerable.Range(1,20).Select(SceneUtility.GetScenePathByBuildIndex).ToArray();
            var original=SceneManager.GetActiveScene();
            var before=Time.captureDeltaTime;
            var scale=Time.timeScale;
            var gravity=Physics.gravity;
            var gravity2D=Physics2D.gravity;
            InputSystem.AddDevice<Mouse>();
            InputSystem.AddDevice<Keyboard>();
            var destination=Path.Combine(baseFolder,"ShotSeries-"+Guid.NewGuid().ToString("N"));
            bool batch=Application.isBatchMode && Application.productName=="Rigs";
            if(batch)Directory.CreateDirectory(destination);
            var random=UnityEngine.Random.state;
            var observer=new GameObject("Camera measurements").AddComponent<PlayerCameraObserver>();
            string watched=null;
            int step=0;
            Shot shot=null;
            void Loaded(Scene scene,LoadSceneMode mode)
            {
                if(scene.path!=watched)return;
                UnityEngine.Random.InitState(0x505356);
                shot.clocks.Add(new Clock{stage="load"});

                var roots=scene.GetRootGameObjects();
                shot.roots=roots.Select(obj=>obj.name).ToArray();
                shot.siblings=roots.Select(obj=>obj.transform.GetSiblingIndex()).ToArray();
                shot.byId=roots.OrderBy(obj=>obj.transform.GetEntityId()).Select(obj=>obj.name).ToArray();
                shot.order=scene.GetRootGameObjects()
                    .SelectMany(root=>root.GetComponentsInChildren<MonoBehaviour>(true))
                    .Where(c=>c).OrderBy(c=>c.GetEntityId()).Select(c=>c.name+"|"+c.GetType().Name).ToList();
                observer.fixedCamera=()=>shot.clocks.Add(new Clock{stage="fixed",sequence=step+1});
                observer.beforeCameras=()=>shot.clocks.Add(new Clock{stage="update",sequence=step+1});
                observer.afterCameras=()=>{
                    shot.clocks.Add(new Clock{stage="late",sequence=step+1});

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
                    var op=SceneManager.LoadSceneAsync(file,LoadSceneMode.Additive);
                    Require(op!=null);
                    while(!op.isDone) yield return null;
                    var scene=SceneManager.GetSceneByPath(file);
                    Require(scene.isLoaded && SceneManager.SetActiveScene(scene));
                    for(int wait=0;step<60&&wait<100;wait++)yield return null;
                    observer.fixedCamera=observer.beforeCameras=observer.afterCameras=null;
                    Require(shot.rows.Count==3);
                    if(batch)File.WriteAllText(Path.Combine(destination,i.ToString("D2")+".json"),JsonUtility.ToJson(shot));
                    SceneManager.SetActiveScene(original);
                    yield return SceneManager.UnloadSceneAsync(scene);
                    yield return null;
                }
                Debug.Log("Views checked 20 scenes, 60 frames each");
                if(batch)File.WriteAllText(Path.Combine(baseFolder,"latest-player.txt"),destination);
            }
            finally
            {
                SceneManager.sceneLoaded-=Loaded;

                UnityEngine.Object.Destroy(observer.gameObject);
                UnityEngine.Random.state=random;
                Application.Quit();
                Time.captureDeltaTime=before;
                Time.timeScale=scale;
                Physics.gravity=gravity;
                Physics2D.gravity=gravity2D;
            }
        }
    }
}
#endif
