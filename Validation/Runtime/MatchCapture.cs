#if UNITY_STANDALONE_OSX && !UNITY_EDITOR
using System;
using System.IO;
using System.Linq;
using System.Collections;
using System.Collections.Generic;
using System.Reflection;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.UIElements;
using UnityEngine.SceneManagement;
using GameSystemsCookbook.Demos.PaddleBall;
using TMPro;

namespace PolySpecs.Measurements
{
    // Local macOS reference only. It observes the original score model and
    // TMP component and uses the Input System and public UI Toolkit navigation events.
    public sealed class MatchCapture : MonoBehaviour
    {
        [Serializable] public sealed class Sample
        {
            public int frame;
            public double time,fixedTime;
            public string stage,scene;
            public int[] points;
            public string[] text;
            public float[] paddles,ball;
            public bool paused,won;
        }
        static readonly BindingFlags Hidden=BindingFlags.NonPublic|BindingFlags.Instance;
        static readonly FieldInfo Scores=typeof(ScoreManager).GetField("m_PlayerScores",Hidden);
        static readonly FieldInfo Won=typeof(GameManager).GetField("m_IsGameOver",Hidden);
        Keyboard controls;
        string output;
        int start;
        bool finished;
        bool freeze;
        int clock;
        void Stamp(string name){
            Debug.Log("Match stage "+name+" "+(Time.frameCount-start)+" "+Time.timeAsDouble+" "+Time.fixedTimeAsDouble);
        }
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.BeforeSceneLoad)]
        static void Load()
        {
            if(!Application.isBatchMode||!Environment.GetCommandLineArgs().Contains("-polyMatchCapture"))return;
            Time.captureFramerate=30;
            UnityEngine.Random.InitState(5264215);
            var probe=new GameObject("Independent comparison");
            DontDestroyOnLoad(probe);
            probe.AddComponent<MatchCapture>();
        }
        static void Require(bool value,string message)
        {
            if(!value)throw new InvalidOperationException("Reference "+message);
        }
        void Awake()
        {
            output=Path.GetFullPath(Path.Combine(Application.dataPath,"../..","observations.ndjson"));
            freeze=Environment.GetCommandLineArgs().Contains("-polyLoadScreen");
            SceneManager.sceneLoaded+=(scene,mode)=>Stamp("loaded "+scene.name);
            start=Time.frameCount;
            controls=InputSystem.AddDevice<Keyboard>();
            Application.logMessageReceived+=RecordErrors;
        }
        void RecordErrors(string text,string trace,LogType type){
            if(type==LogType.Exception||type==LogType.Error||type==LogType.Assert)Application.Quit(3);
        }
        [Serializable] sealed class Observation
        {
            public double time;
            public int frame;
            public float x,y,velocity,input;
        }
        static readonly FieldInfo Axis=typeof(Paddle).GetField("m_inputVector",Hidden);
        void FixedUpdate()
        {
            if(Time.frameCount-start<129)return;
            var p=Find<Paddle>().OrderBy(v=>v.transform.position.x).FirstOrDefault();
            if(!p)return;
            var body=p.GetComponent<Rigidbody2D>();
            var row=new Observation{frame=Time.frameCount-start,time=Time.fixedTimeAsDouble,x=body.position.x,y=body.position.y,
                velocity=body.linearVelocity.y,input=((Vector2)Axis.GetValue(p)).y};
            if(clock<90)File.AppendAllText(Path.Combine(Path.GetDirectoryName(output),"fixed.ndjson"),JsonUtility.ToJson(row)+"\n");
            clock++;
        }
        void Update()
        {
            if(!finished&&Time.frameCount-start>4500){
                Debug.LogError("Match reference timed out");
                Application.Quit(2);
            }
        }
        void Keys(params Key[] keys)=>InputSystem.QueueStateEvent(controls,new KeyboardState(keys));
        static T[] Find<T>() where T:Component=>UnityEngine.Object.FindObjectsByType<T>(FindObjectsInactive.Exclude);
        static Button Locate(string name)=>Find<UIDocument>().Select(d=>d.rootVisualElement?.Q<Button>(name))
            .FirstOrDefault(b=>b!=null&&b.panel!=null&&b.enabledInHierarchy&&b.worldBound.width>0&&b.worldBound.height>0);
        static void Submit(string name)
        {
            var button=Locate(name);
            if(button==null)throw new InvalidOperationException("Reference button "+name);
            using var input=NavigationSubmitEvent.GetPooled();
            input.target=button;
            button.SendEvent(input);
        }
        Sample Read(string stage)
        {
            var left=Find<Paddle>().OrderBy(o=>o.transform.position.x).ToArray();
            var ball=Find<Ball>().Single().transform.position;
            var manager=Find<GameManager>().Single();
            var values=(List<PlayerScore>)Scores.GetValue(Find<ScoreManager>().Single());
            var r=new Sample{stage=stage,scene=manager.gameObject.scene.name,frame=Time.frameCount-start,time=Time.timeAsDouble,fixedTime=Time.fixedTimeAsDouble,
                points=values.Select(p=>p.score.Value).ToArray(),
                text=values.Select(p=>p.scoreUI.GetComponent<TextMeshPro>().text).ToArray(),
                paddles=left.Select(p=>p.transform.position.y).ToArray(),ball=new[]{ball.x,ball.y},
                won=(bool)Won.GetValue(manager),paused=Time.timeScale==0};
            File.AppendAllText(output,JsonUtility.ToJson(r)+"\n");
            Require(r.points.Length==2&&r.paddles.Length==2&&r.points.Select(i=>i.ToString()).SequenceEqual(r.text),"scoreboard");
            return r;
        }
        static IEnumerator Wait(int frames){for(int i=0;i<frames;i++)yield return null;}
        IEnumerator Start()
        {
            yield return Wait(114);
            foreach(var mode in new[]{"a","b","c"}){
                Debug.Log("Route "+mode);
                yield return Wait(5);
                Submit("pong-menu__button-play");
                yield return Wait(5);
                yield return Wait(5);
                clock=0;Stamp("before request "+mode);
                if(freeze)Time.timeScale=0;
                Submit("play-mode__button-"+mode);
                yield return Wait(13);
                int limit=180;
                while(Find<ScoreManager>().Length==0&&--limit>0)yield return null;
                Stamp("after request "+mode);
                if(freeze)Time.timeScale=1;
                yield return Wait(6);
                var enter=Read("start");
                Require(enter.points.Sum()==0&&!enter.won&&!enter.paused,"new match");
                // The ray presses each stick at neutral for one frame before deflecting it.
                yield return Wait(1);
                Keys(Key.W,Key.DownArrow);
                yield return Wait(8);
                var move=Read("move");
                Require(move.paddles[0]>enter.paddles[0]+.01f&&move.paddles[1]<enter.paddles[1]-.01f,"opposing movement");
                Keys();
                yield return Wait(10);
                yield return Wait(5);
                Submit("game-screen__pause-button");
                yield return Wait(4);
                var paused=Read("pause");
                yield return Wait(16);
                var still=Read("hold");
                Require(paused.paused&&still.paused&&paused.paddles.SequenceEqual(still.paddles)&&paused.ball.SequenceEqual(still.ball),"pause");
                yield return Wait(5);
                Submit("pause-popup__resume-button");
                yield return Wait(4);
                var r=Read("resume");
                Require(!r.paused,"resume");
                int total=r.points.Sum();
                var scores=Find<ScoreManager>().Single();
                for(int i=0;i<2600;i++){
                    yield return null;
                    var tally=((List<PlayerScore>)Scores.GetValue(scores)).Sum(p=>p.score.Value);
                    if(tally==total)continue;
                    Require(tally==total+1,"duplicate points");
                    total=tally;
                    r=Read("goal");
                    if(mode!="a"||r.won)break;
                }
                Require(total>0,"goal");
                if(mode=="a"){
                    Require(r.won&&r.points.Max()==5,"win");
                    yield return Wait(12);
                    Keys(Key.R);
                    yield return Wait(4);Keys();
                    yield return Wait(8);
                    var restart=Read("restart");
                    Require(restart.points.Sum()==0&&!restart.won,"restart");
                }
                yield return Wait(5);
                Submit("game-screen__pause-button");
                yield return Wait(4);
                yield return Wait(5);
                Submit("pause-popup__quit-button");
                yield return Wait(25);
                Require(Find<Ball>().Length==0&&Find<GameManager>().Length==0&&Find<ScoreManager>().Length==0&&
                    Find<Paddle>().Length==0&&SceneManager.sceneCount==1&&Locate("pong-menu__button-play")!=null,"return");
                File.AppendAllText(output,JsonUtility.ToJson(new Sample{stage="menu",scene=SceneManager.GetSceneAt(0).name,
                    frame=Time.frameCount-start})+"\n");
            }
            finished=true;
            Debug.Log("Match reference complete");
            Application.Quit(0);
        }
    }
}
#endif
