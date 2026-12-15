using System.Collections;
using System.Collections.Generic;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using Object=UnityEngine.Object;
namespace PolySpecs.Measurements
{
    [DefaultExecutionOrder(-10)] public sealed class EarlyArrival : MonoBehaviour
    {
        void Start(){StartupChecks.Add(1);}
    }
    [DefaultExecutionOrder(10)] public sealed class Starter : MonoBehaviour
    {
        public GameObject before;
        public GameObject after;
        void Start(){
            StartupChecks.Add(2);
            before.SetActive(true);
            after.SetActive(true);
            gameObject.AddComponent<Chain>();
        }
    }
    [DefaultExecutionOrder(15)] public sealed class Chain : MonoBehaviour
    {
        void Start(){
            StartupChecks.Add(3);
            gameObject.AddComponent<Second>();
        }
    }
    [DefaultExecutionOrder(16)] public sealed class Second : MonoBehaviour
    {
        void Start(){StartupChecks.Add(4);}
    }
    [DefaultExecutionOrder(20)] public sealed class LateArrival : MonoBehaviour
    {
        void Start(){StartupChecks.Add(5);}
    }
    // Enabling a script inside an update does not put it back into that
    // update. Its first Start can in turn enqueue a later wave of work.
    [DefaultExecutionOrder(-20)] public sealed class StarterClock : MonoBehaviour
    {
        public Starter owner;
        public string phase;
        void EnableIn(string value){
            if(phase!=value || owner.enabled)return;
            StartupChecks.Capture(value);
            owner.enabled=true;
        }
        void FixedUpdate(){EnableIn("F");}
        void Update(){EnableIn("U");StartupChecks.Tick("u");}
        void LateUpdate(){EnableIn("L");StartupChecks.Tick("l");}
    }
    public sealed class StartupChecks
    {
        static readonly List<string> trace=new List<string>();
        static int first;
        public static void Capture(string phase){
            trace.Clear();
            first=Time.frameCount;
            trace.Add(phase);
        }
        public static void Tick(string phase){
            if(trace.Count!=0 && Time.frameCount==first)trace.Add(phase);
        }
        public static void Add(int id)=>trace.Add((Time.frameCount-first)+"."+id);

        [UnityTest] public IEnumerator Activation(){
            var step=Time.captureDeltaTime;
            try{
                Time.captureDeltaTime=1f/60;
                yield return Exercise("F","F 0.2 u 0.1 0.5 0.3 l 0.4");
                yield return Exercise("U","U u 0.2 l 0.1 0.5 0.3 1.4");
                yield return Exercise("L","L l 0.2 1.1 1.5 1.3 1.4");
            }finally{Time.captureDeltaTime=step;}
        }
        IEnumerator Exercise(string phase,string expected){
            trace.Clear();
            var group=new GameObject("Startup");
            try{
                var owner=group.AddComponent<Starter>();
                owner.enabled=false;
                var a=owner.before=new GameObject("First");
                var b=owner.after=new GameObject("Last");
                a.transform.SetParent(group.transform);
                b.transform.SetParent(group.transform);
                a.SetActive(false);b.SetActive(false);
                a.AddComponent<EarlyArrival>();b.AddComponent<LateArrival>();
                var clock=group.AddComponent<StarterClock>();
                clock.owner=owner;clock.phase=phase;
                for(int i=0;i<5;i++)yield return null;
                Assert.AreEqual(expected,string.Join(" ",trace));
            }finally{group.SetActive(false);Object.Destroy(group);}
        }
    }
}
