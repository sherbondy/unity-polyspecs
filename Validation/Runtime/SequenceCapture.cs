#if UNITY_STANDALONE_OSX && !UNITY_EDITOR && POLYSPECS_TEST_PLAYER
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;


using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.SceneManagement;


namespace PolySpecs.Measurements.Series
{
    // The game receives keyboard state before its own Update. Sample only
    // at the end of a step. Never set a body pose, score or a game field.
    [DefaultExecutionOrder(-31000)]
    public sealed class RouteInput : MonoBehaviour
    {
        public Action next;
        void Update()=>next?.Invoke();
    }
    [DefaultExecutionOrder(31000)]
    public sealed class RouteOutput : MonoBehaviour
    {
        public Action observe;
        void LateUpdate()=>observe?.Invoke();
    }

    public sealed class SequenceCapture : MonoBehaviour
    {
        [Serializable] public sealed class Route
        {
            public int rate,seed;
            public Game[] games;
        }
        [Serializable] public sealed class Game
        {
            public string label,scene;
            public string[] watch;
            public Stage[] steps;
        }
        [Serializable] public sealed class Stage
        {
            public int frames,until;
            public string keys;
        }
        [Serializable] public sealed class Reading
        {
            public string scene;
            public int frame,step,score,other,win,loss,coins,items,bullets;
            public float[] poses;
        }
        [Serializable] public sealed class Report
        {
            public string file;
            public double[] clock;
            public Loading opening;
            public int finished;
            public List<Reading> rows=new List<Reading>();
        }
        static readonly Dictionary<char,Key> Buttons=new Dictionary<char,Key>{
            {'w',Key.W},{'s',Key.S},{'a',Key.A},{'d',Key.D},
            {'W',Key.UpArrow},{'S',Key.DownArrow},{'A',Key.LeftArrow},{'D',Key.RightArrow},{'!',Key.Space}};
        static int[] Points()
        {
            var root=GameObject.Find("UserInterface");
            if(!root)return null;
            var ui=root.GetComponent("UIScript");
            return ui?(int[])ui.GetType().GetField("scores",BindingFlags.NonPublic|BindingFlags.Instance).GetValue(ui):null;
        }
        static Reading Read(Game game,int step,int frame)
        {
            var scores=Points()??throw new InvalidOperationException("Scene has no active scoreboard");
            var all=UnityEngine.Object.FindObjectsByType<MonoBehaviour>(FindObjectsInactive.Exclude);
            int Count(string name)=>all.Count(c=>c&&c.GetType().Name==name);
            var r=new Reading{step=step,frame=frame,scene=SceneManager.GetActiveScene().name,
                score=scores[0],other=scores[1],win=GameObject.Find("WinPanel")?1:0,
                loss=GameObject.Find("GameOverPanel")?1:0,coins=Count("CollectableAttribute"),
                items=Count("ResourceAttribute"),bullets=Count("BulletAttribute")};
            var values=new List<float>();
            foreach(var name in game.watch){
                var obj=GameObject.Find(name);
                var p=obj?obj.transform.position:Vector3.zero;
                values.Add(obj?1:0);values.Add(p.x);values.Add(p.y);
                values.Add(obj?Mathf.DeltaAngle(0,obj.transform.eulerAngles.z):0);
            }
            r.poses=values.ToArray();
            return r;
        }

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        static void StartCapture(){
            if(!Application.isBatchMode||Application.productName!="Unity Playground"||
                SceneManager.GetActiveScene().name!="Stage"||!Environment.GetCommandLineArgs().Contains("-polySequence"))return;
            var go=new GameObject("Measure");
            DontDestroyOnLoad(go);
            go.AddComponent<SequenceCapture>();
        }
        static void Require(bool ok){if(!ok)throw new InvalidOperationException("Game sequence failed");}
        IEnumerator Start(){
            Application.logMessageReceived+=Check;
            var i=PlayOriginalGames();
            while(true){
                bool more;
                try{ more=i.MoveNext(); }
                catch(Exception e){Debug.LogException(e);Application.Quit(4);yield break;}
                if(!more)break;
                yield return i.Current;
            }
            Application.logMessageReceived-=Check;
            Application.Quit(0);
        }
        void Check(string text,string stack,LogType type){
            if(type==LogType.Assert||type==LogType.Error||type==LogType.Exception)Application.Quit(3);
        }
        [Serializable] public sealed class Loading{
            public float dt=Time.deltaTime,realDt=Time.unscaledDeltaTime,smooth=Time.smoothDeltaTime;
            public double time=Time.timeAsDouble,unscaled=Time.unscaledTimeAsDouble,fixedTime=Time.fixedTimeAsDouble,
                fixedUnscaled=Time.fixedUnscaledTimeAsDouble,elapsed=Time.realtimeSinceStartupAsDouble;
            public int rendered=Time.frameCount;
        }

        public IEnumerator PlayOriginalGames()
        {
            var folder=Path.GetFullPath(Path.Combine(Application.dataPath,"../.."));
            Require(folder.Contains("/Playroom/Builds/Sequence-"));
            var routes=JsonUtility.FromJson<Route>(File.ReadAllText(Path.Combine(folder,"Playthrough.json")));
            Require(routes.rate==30&&routes.games.Length==6);
            var output=Path.Combine(folder,"Trace-"+Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(output);
            var requested=Environment.GetCommandLineArgs().SingleOrDefault(x=>x.StartsWith("-onlyGame="));
            var games=requested==null?routes.games:routes.games.Where(g=>requested=="-onlyGame="+g.label).ToArray();
            Require(games.Length>0);
            var initial=SceneManager.GetActiveScene();
            var savedTime=Time.captureDeltaTime;
            var savedScale=Time.timeScale;
            var random=UnityEngine.Random.state;
            var keyboard=InputSystem.AddDevice<Keyboard>();
            InputSystem.AddDevice<Mouse>();
            InputSystem.settings.updateMode=InputSettings.UpdateMode.ProcessEventsManually;
            var root=new GameObject("Independent game controls");
            UnityEngine.Object.DontDestroyOnLoad(root);
            var sender=root.AddComponent<RouteInput>();
            var reader=root.AddComponent<RouteOutput>();
            var files=Enumerable.Range(1,SceneManager.sceneCountInBuildSettings-1)
                .Select(SceneUtility.GetScenePathByBuildIndex).ToArray();
            Require(files.Length==7);
            Loading opening=null;
            string loading=null;
            bool ready=false;
            void Loaded(Scene scene,LoadSceneMode mode)
            {
                if(scene.path==loading){
                    SceneManager.SetActiveScene(scene);
                    UnityEngine.Random.InitState(routes.seed);
                    opening=new Loading();ready=true;
                }
            }
            SceneManager.sceneLoaded+=Loaded;
            try
            {
                foreach(var game in games)
                {
                    ready=false;
                    loading=files.Single(f=>Path.GetFileNameWithoutExtension(f)==game.scene);
                    var report=new Report{file=loading};
                    var states=game.steps.Select(e=>new KeyboardState(e.keys.Where(c=>c!='.').Select(c=>Buttons[c]).ToArray())).ToArray();
                    int part=0,at=0,frame=0,before=0;
                    Exception failure=null;
                    Time.timeScale=1;
                    Time.captureDeltaTime=1f/routes.rate;
                    InputSystem.ResetDevice(keyboard);
                    sender.next=()=>{
                        if(!ready||part>=states.Length||failure!=null)return;
                        try{
                            InputSystem.QueueStateEvent(keyboard,states[part]);
                            InputSystem.Update();
                            before++;
                        }catch(Exception e){failure=e;}
                    };
                    reader.observe=()=>{
                        if(!ready){
                            report.clock=new[]{Time.timeAsDouble,Time.fixedTimeAsDouble};
                            return;
                        }
                        if(before==frame||part>=states.Length||failure!=null)return;
                        try{
                            if(frame==0){
                                // Additive startup preserves the elapsed game time and fixed phase.
                                // Record the input clock without sampling game outcomes.
                                Require(report.clock!=null);report.opening=opening;
                                Require(Math.Abs(1d/routes.rate-(Time.timeAsDouble-report.clock[0]))<1e-7);
                            }
                            frame++;at++;
                            var s=game.steps[part];
                            if(at<s.frames&&(s.until<=0||(Points()?[0]??0)<s.until))return;
                            report.rows.Add(Read(game,part,frame));
                            at=0;part++;
                        }catch(Exception e){failure=e;}
                    };
                    var op=SceneManager.LoadSceneAsync(loading,new LoadSceneParameters(LoadSceneMode.Additive));
                    while(!op.isDone)yield return null;
                    int limit=game.steps.Sum(s=>s.frames)+20;
                    while(part<states.Length&&failure==null&&--limit>0)yield return null;
                    sender.next=null;reader.observe=null;
                    if(failure!=null)throw failure;
                    Require(ready);
                    Require(states.Length==report.rows.Count);
                    report.finished=Time.frameCount;
                    File.WriteAllText(Path.Combine(output,game.label+".json"),JsonUtility.ToJson(report));
                    if(initial.isLoaded){
                        SceneManager.SetActiveScene(initial);
                        yield return SceneManager.UnloadSceneAsync(SceneManager.GetSceneByPath(loading));
                        yield return null;
                    }
                }
                Debug.Log("Game sequence "+games.Length+" complete");
                File.WriteAllText(Path.Combine(folder,"latest.txt"),output);
            }
            finally{
                SceneManager.sceneLoaded-=Loaded;
                UnityEngine.Object.Destroy(root);
                UnityEngine.Random.state=random;
                Time.captureDeltaTime=savedTime;
                Time.timeScale=savedScale;
            }
        }
    }
}
#endif
