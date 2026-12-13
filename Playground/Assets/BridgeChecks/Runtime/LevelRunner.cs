using System.Collections;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace PolySpecs.Checks
{
    public sealed class LevelRunner : MonoBehaviour
    {
        public static int visits,departures,arrivals;
        public string destination="Lagoon";
        public int callbacks,completed,nested,timed,canceled;
        public float progress;
        public bool ready,late;
        public string level;
        public GameObject before;
        void Awake()
        {
            DontDestroyOnLoad(gameObject);
            SceneManager.sceneLoaded+=Loaded;
        }
        void OnDestroy(){SceneManager.sceneLoaded-=Loaded;}
        void Loaded(Scene scene,LoadSceneMode mode){callbacks++;level=scene.name;}
        IEnumerator Delay()
        {
            yield return new WaitForSeconds(.02f);
            nested++;
        }
        IEnumerator Cancel()
        {
            yield return null;
            canceled++;
        }
        IEnumerator Start()
        {
            var token=StartCoroutine(Cancel());
            StopCoroutine(token);
            yield return Delay();
            visits++;
            var load=SceneManager.LoadSceneAsync(destination);
            load.completed+=Done;
            load.allowSceneActivation=false;
            yield return null;
            yield return null;
            progress=load.progress;
            ready=!load.isDone&&progress>=.89f&&before!=null;
            load.allowSceneActivation=true;
            yield return load;
            yield return new WaitUntil(()=>arrivals>0);
            yield return new WaitForSecondsRealtime(.02f);
            timed++;
            var active=SceneManager.GetActiveScene();
            late=active.name==destination&&active.isLoaded&&active.IsValid()&&SceneManager.sceneCount==1;
            if(ready&&late&&callbacks==2&&completed==1&&departures==1&&arrivals==1&&visits==1&&nested==1&&canceled==0&&before==null)
                Debug.Log("Level lifecycle PASS");
            else Debug.LogError("Level lifecycle FAIL");
        }
        void Done(AsyncOperation operation){if(operation.isDone)completed++;}
    }
}
