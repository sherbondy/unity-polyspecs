#if POLYSPECS_DISPATCH_STUDY && UNITY_STANDALONE_OSX && !UNITY_EDITOR
using UnityEngine;
using System;
using System.IO;
using System.Collections;
using System.Collections.Generic;

// Run in an empty Unity player scene. The first receiver mutates the
// opposite object (1 to 5) or its own object (6 to 10). Both objects
// have two scripts. Record callbacks before and after the render boundary.
// E enter, S stay, X exit, D disabled, F destroyed, r mutation returned.
// Each slash closes a simulation step. The bar marks the next Update.
public sealed class HandoffProbe:MonoBehaviour {
    public static readonly List<string> trace = new List<string>();
    public static int mode;
    public static bool observed;
    public string id;
    void Note(string s){trace.Add(id+s);}
    void OnDisable(){Note("D");}
    void OnDestroy(){Note("F");}
    void OnTriggerEnter2D(Collider2D o)=>Hit();
    void OnCollisionEnter2D(Collision2D c)=>Hit();
    void OnTriggerEnter(Collider o)=>Hit();
    void OnCollisionEnter(Collision c)=>Hit();
    void OnTriggerStay2D(Collider2D o)=>Note("S");
    void OnCollisionStay2D(Collision2D c)=>Note("S");
    void OnTriggerStay(Collider o)=>Note("S");
    void OnCollisionStay(Collision c)=>Note("S");
    void OnTriggerExit2D(Collider2D o)=>Note("X");
    void OnCollisionExit2D(Collision2D c)=>Note("X");
    void OnTriggerExit(Collider o)=>Note("X");
    void OnCollisionExit(Collision c)=>Note("X");
    void Hit(){
        Note("E");
        if(observed)return;
        observed=true;
        var obj=id[0]=='a' ? GameObject.Find("b") : GameObject.Find("a");
        var other=obj.GetComponent<HandoffProbe>();
        var m=mode;
        if(m>5){obj=gameObject;other=this;m-=5;}
        switch(m){
        case 1: Destroy(obj);break;
        case 2: Destroy(other);break;
        case 3: obj.SetActive(false);break;
        case 4: other.enabled=false;break;
        case 5: Destroy(obj.GetComponent<BoxCollider2D>()?(Component)obj.GetComponent<BoxCollider2D>():obj.GetComponent<BoxCollider>());break;
        }
        Note("r");
    }
}
public sealed class DispatchStudy:MonoBehaviour {
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Boot(){new GameObject("Probe").AddComponent<DispatchStudy>();}
    IEnumerator Start(){
        Physics2D.simulationMode=SimulationMode2D.Script;
        Physics.simulationMode=SimulationMode.Script;
        var lines=new List<string>();
        lines.Add("Unity "+Application.unityVersion);
        for(int i=0;i<44;i++){
            var type=i/11;
            bool d=type<2,t=type%2==0;
            var objects=new List<GameObject>();
            foreach(string s in new[]{"a","b"}){
                var go=new GameObject(s);
                bool first=s=="a";
                go.transform.position=Vector3.right*(first?0:.9f);
                if(d){
                    if(first)go.AddComponent<Rigidbody2D>().gravityScale=0;
                    go.AddComponent<BoxCollider2D>().isTrigger=first&&t;
                }else{
                    if(first)go.AddComponent<Rigidbody>().useGravity=false;
                    go.AddComponent<BoxCollider>().isTrigger=first&&t;
                }
                foreach(string slot in new[]{"0","1"})go.AddComponent<HandoffProbe>().id=s+slot;
                objects.Add(go);
            }
            HandoffProbe.observed=false;
            HandoffProbe.mode=i%11;
            var row=HandoffProbe.trace;
            row.Clear();
            Physics2D.SyncTransforms();Physics.SyncTransforms();
            for(int j=0;j<2;j++){
                if(d)Physics2D.Simulate(.02f);else Physics.Simulate(.02f);
                row.Add("/");
            }
            yield return null;
            row.Add("|");
            if(d)Physics2D.Simulate(.02f);else Physics.Simulate(.02f);
            lines.Add(type+"-"+(i%11)+" "+string.Join(" ",row));
            foreach(var go in objects)if(go)Destroy(go);
            yield return null;
        }
        for(int type=0;type<2;type++)
        for(int i=0;i<5;i++){
            bool d=type==0;
            var go=new GameObject("Body");
            var root=new GameObject("Parent");
            go.transform.parent=root.transform;
            var body=d?(Component)go.AddComponent<Rigidbody2D>():go.AddComponent<Rigidbody>();
            var shape=d?(Component)go.AddComponent<BoxCollider2D>():go.AddComponent<BoxCollider>();
            var obj=i==0?go:i==1?(UnityEngine.Object)body:i==2?shape:i==3?root:gameObject;
            void Measure(string t){
                bool present=go&&go.activeInHierarchy;
                bool alive=shape&&(d?((Collider2D)shape).enabled:((Collider)shape).enabled);
                int seen=d?Physics2D.OverlapPointAll(Vector2.zero).Length:Physics.OverlapSphere(Vector3.zero,.05f).Length;
                bool sim=body&&(!d||((Rigidbody2D)body).simulated);
                int related=go?go.GetComponents<Component>().Length:0;
                int attached=body&&d?((Rigidbody2D)body).attachedColliderCount:-1;
                var tag=string.Join(" ",new[]{present?1:0,alive?1:0,sim?1:0,seen,related,attached});
                lines.Add(type+"-"+i+" "+t+" "+tag);
            }
            Physics2D.SyncTransforms();Physics.SyncTransforms();
            Measure("init");
            if(i==4)go.SetActive(false);else Destroy(obj);
            Measure("call");
            if(d)Physics2D.Simulate(.02f);else Physics.Simulate(.02f);
            Measure("step");
            yield return null;
            Measure("next");
            Destroy(root);yield return null;
        }
        // Test two manual steps inside the calling frame, and repeat after
        // the destruction queue drains. A live 2D joint can be disabled.
        foreach(bool two in new[]{false,true})
        foreach(bool solve in new[]{false,true})
        foreach(string mode in new[]{"keep","queue","immediate","yield"}){
            var go=new GameObject("Load");
            var body=two?(Component)go.AddComponent<Rigidbody2D>():go.AddComponent<Rigidbody>();
            if(two)((Rigidbody2D)body).gravityScale=0;else ((Rigidbody)body).useGravity=false;
            var joint=two?(Component)go.AddComponent<FixedJoint2D>():go.AddComponent<FixedJoint>();
            void Step(){if(two)Physics2D.Simulate(.02f);else Physics.Simulate(.02f);}
            if(solve)Step();
            if(mode=="immediate")DestroyImmediate(joint);
            if(mode=="queue"||mode=="yield")Destroy(joint);
            if(mode=="yield")yield return null;
            if(two)((Rigidbody2D)body).linearVelocity=Vector2.right;else ((Rigidbody)body).linearVelocity=Vector3.right;
            var state=two?(bool)go.GetComponent<FixedJoint2D>():(bool)go.GetComponent<FixedJoint>();
            Step();Step();
            float p=two?((Rigidbody2D)body).position.x:((Rigidbody)body).position.x;
            lines.Add((two?2:3)+" "+solve+" "+mode+" "+state+" "+p.ToString("R",System.Globalization.CultureInfo.InvariantCulture));
            Destroy(go);yield return null;
        }
        var dir=new DirectoryInfo(Application.dataPath);
        while(dir!=null&&dir.Name!="Study.app")dir=dir.Parent;
        File.WriteAllLines(Path.Combine(dir.Parent.FullName,"states.txt"),lines);
        Application.Quit();
    }
}
#endif
