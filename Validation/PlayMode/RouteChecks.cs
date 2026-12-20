#if UNITY_EDITOR
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using NUnit.Framework;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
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

    public sealed class RouteChecks : InputTestFixture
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
            var all=UnityEngine.Object.FindObjectsByType<MonoBehaviour>(FindObjectsInactive.Exclude,FindObjectsSortMode.None);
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

        static void Complete(Game game,Report report)
        {
            var rows=report.rows;
            var last=rows.Last();
            Assert.IsTrue(rows.All(r=>r.loss==0&&r.other==0),game.scene);
            Assert.IsTrue(report.clock.Length==2&&report.clock[0]>=report.clock[1]&&
                report.clock[0]-report.clock[1]<Time.fixedDeltaTime&&report.clock[1]>0,game.scene);
            switch(game.scene){
                case "Football":
                case "Adventure":
                    CollectionAssert.AreEqual(new[]{0,1,2,3},rows.Select(r=>r.score).Distinct().ToArray());
                    Assert.AreEqual(3,last.score);
                    if(game.scene=="Adventure")Assert.AreEqual(0,last.coins);
                    break;
                case "Defender":
                    Assert.IsTrue(rows.Any(r=>r.bullets>0)&&last.score>=3&&last.win==0);
                    return; // The route checks sustained fire and hits in a running game.
                case "MazeLevel0":
                    Assert.IsTrue(rows.Any(r=>r.scene=="MazeLevel0"&&r.score>=3));
                    Assert.AreEqual("MazeLevel1",last.scene);
                    break;
                case "Roguelike":
                    CollectionAssert.AreEqual(new[]{3,2,1,0,1,0,1,0},rows.Where((r,i)=>i==0||r.items!=rows[i-1].items).Select(r=>r.items).ToArray());
                    Assert.IsTrue(rows.Any(r=>r.poses[4]==1&&r.poses[8]==0));
                    Assert.IsTrue(rows.Any(r=>r.poses[4]==0&&r.poses[8]==1));
                    Assert.IsTrue(last.items==0&&last.poses[4]==0&&last.poses[8]==0&&last.win==0);
                    return;
                case "Lander":
                    break;
                default:Assert.Fail(game.scene);break;
            }
            Assert.AreEqual(1,last.win,game.scene);
        }

        [UnityTest]
        public IEnumerator PlayOriginalGames()
        {
            Assert.That(Application.dataPath.EndsWith("/.work/Unity67/Playroom/Assets"));
            var routes=JsonUtility.FromJson<Route>(File.ReadAllText("Inputs/Playthrough.json"));
            Assert.AreEqual(30,routes.rate);
            Assert.AreEqual(6,routes.games.Length);
            var output="Builds/Playthrough-"+Guid.NewGuid().ToString("N");
            Directory.CreateDirectory(output);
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
            var files=Directory.GetFiles("Assets/UnityTechnologies/Playground/Examples","*.unity",SearchOption.AllDirectories);
            Assert.AreEqual(7,files.Length);
            string loading=null;
            bool ready=false;
            void Loaded(Scene scene,LoadSceneMode mode)
            {
                if(scene.path==loading){
                    SceneManager.SetActiveScene(scene);
                    UnityEngine.Random.InitState(routes.seed);
                    ready=true;
                }
            }
            SceneManager.sceneLoaded+=Loaded;
            try
            {
                foreach(var game in routes.games)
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
                                Assert.IsNotNull(report.clock);
                                Assert.AreEqual(1d/routes.rate,Time.timeAsDouble-report.clock[0],1e-7);
                            }
                            frame++;at++;
                            var s=game.steps[part];
                            if(at<s.frames&&(s.until<=0||(Points()?[0]??0)<s.until))return;
                            report.rows.Add(Read(game,part,frame));
                            at=0;part++;
                        }catch(Exception e){failure=e;}
                    };
                    var op=EditorSceneManager.LoadSceneAsyncInPlayMode(loading,new LoadSceneParameters(LoadSceneMode.Additive));
                    while(!op.isDone)yield return null;
                    int limit=game.steps.Sum(s=>s.frames)+20;
                    while(part<states.Length&&failure==null&&--limit>0)yield return null;
                    sender.next=null;reader.observe=null;
                    if(failure!=null)throw failure;
                    Assert.IsTrue(ready);
                    Assert.AreEqual(states.Length,report.rows.Count);
                    Complete(game,report);
                    File.WriteAllText(Path.Combine(output,game.label+".json"),JsonUtility.ToJson(report));
                    if(initial.isLoaded){
                        SceneManager.SetActiveScene(initial);
                        yield return SceneManager.UnloadSceneAsync(SceneManager.GetSceneByPath(loading));
                        yield return null;
                    }
                }
                Debug.Log("Game routes | 6 runs complete");
                File.WriteAllText("Builds/latest-playthrough.txt",output);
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
