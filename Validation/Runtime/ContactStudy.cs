#if POLYSPECS_STUDY && UNITY_STANDALONE_OSX && !UNITY_EDITOR
using System;
using System.Collections.Generic;
using System.IO;
using UnityEngine;

// Standalone Unity control. This code runs only in an empty player scene.
// Each case uses fresh objects in the same world. Capture both messages,
// including changes to the collider made inside the first callback.
public sealed class ContactStudy : MonoBehaviour
{
    enum Suite { Motion, Sweep, Lifecycle }
    static Suite suite;
    static readonly List<string> notes=new List<string>();
    static string path,mark;
    static int step;
    static Collision2D last,moving;
    static void Note(string s)=>notes.Add(s);
    static string F(float value)=>value.ToString("R",System.Globalization.CultureInfo.InvariantCulture);

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Install(){
        var dir=new DirectoryInfo(Application.dataPath);
        while(dir!=null&&dir.Name!="Study.app")dir=dir.Parent;
        if(!Application.isBatchMode||dir?.Parent==null||!dir.Parent.FullName.Contains("/.work/Unity67/Tiles/Builds/Study-"))return;
        path=dir.Parent.FullName;
        new GameObject("Control").AddComponent<ContactStudy>();
    }
    void Start(){
        if(name!="Control")return;
        try{
            Physics2D.simulationMode=SimulationMode2D.Script;
            Physics2D.callbacksOnDisable=true;
            Note($"Unity {Application.unityVersion} {F(Physics2D.defaultContactOffset)}");
            Motion();
            Sweeps();
            Lifecycle();
            File.WriteAllLines(Path.Combine(path,"states.txt"),notes);
            Application.Quit(0);
        }catch(Exception e){Debug.LogException(e);Application.Quit(2);}
    }
    static void Tick(){
        if(!Physics2D.Simulate(.02f))throw new InvalidOperationException("Cannot step "+mark);
    }
    static void Motion(){
        suite=Suite.Motion;
        int id=0;
        foreach(bool changing in new[]{false,true})
        foreach(bool circle in new[]{true,false})
        foreach(bool continuous in new[]{false,true})
        foreach(float speed in changing?new[]{0f,-.00001f,-.02f,-.5f,-5f,1f}:new[]{-.75f})
        foreach(float threshold in changing?new[]{.03f,0f}:new[]{0f,.0001f,.005f,.03f,.25f})
        foreach(float shift in changing?new[]{-.04f,-.004f,.003f,.013f,.1f}:new[]{-.04f,-.012f,-.001f,0f,.002f,.006f,.009f,.013f,.021f,.1f}){
            int i=id++;
            Physics2D.reuseCollisionCallbacks=i%2==0;
            Physics2D.contactThreshold=threshold;
            float x=(i%200)*3+10;
            mark=i.ToString();
            Note($"Motion {mark} {(circle?1:0)} {(continuous?1:0)} {F(threshold)} {F(shift)} {F(speed)} {(changing?1:0)}");
            var anchor=new GameObject("Floor");
            anchor.transform.position=new Vector3(x,0,0);
            var box=anchor.AddComponent<BoxCollider2D>();
            anchor.AddComponent<ContactStudy>();
            var actor=new GameObject("Move");
            actor.transform.position=new Vector3(x,1+shift,0);
            var body=actor.AddComponent<Rigidbody2D>();
            body.collisionDetectionMode=continuous?CollisionDetectionMode2D.Continuous:CollisionDetectionMode2D.Discrete;
            body.gravityScale=0;
            var c=circle?(Collider2D)actor.AddComponent<CircleCollider2D>():actor.AddComponent<BoxCollider2D>();
            actor.AddComponent<ContactStudy>();
            body.linearVelocity=new Vector2(0,speed);
            Physics2D.SyncTransforms();last=null;moving=null;
            for(step=0;step<3;step++){
                if(changing&&step==1)Physics2D.contactThreshold=.03f;
                if(changing&&step==2)body.linearVelocity=new Vector2(0,-.75f);
                Tick();
                var pts=new List<ContactPoint2D>();
                int n=c.GetContacts(pts);
                var others=new List<Collider2D>();
                int cc=c.GetContacts(others);
                var contacts=new List<ContactPoint2D>();
                int both=Physics2D.GetContacts(c,box,ContactFilter2D.noFilter,contacts);
                if(n>0)Note($"Query {cc} {both} {c.IsTouchingLayers()} {Physics2D.IsTouching(c,box)} {body.IsTouching(box)} {pts[0].enabled} "+
                    (both>0?contacts[0].enabled.ToString():"-"));
                Note($"State {step} {F(body.position.y)} {F(body.linearVelocity.y)} {n} {c.IsTouching(box)} "+
                    (n>0?F(pts[0].separation)+" "+pts[0].enabled:"-"));
            }
            actor.SetActive(false);anchor.SetActive(false);
        }
    }
    void Hit(string kind,Collision2D c){
        var pt=c.contactCount>0?c.GetContact(0):default;
        Note($"Hit {step} {kind} {name} {c.enabled} {c.contactCount} {pt.enabled} {F(pt.separation)} {F(pt.normalImpulse)} "+
            $"{ReferenceEquals(last,c)} {ReferenceEquals(moving,c)} {c.collider.name}");
        last=c;if(name=="Move")moving=c;
    }

    // Vary the direction independently of the overlap and member order.
    static void Sweeps(){
        suite=Suite.Sweep;
        Physics2D.contactThreshold=.03f;
        int id=0;
        foreach(bool box in new[]{false,true})
        foreach(float gap in new[]{-.002f,-.004f,-.009f,-.013f,-.018f,-.023f,-.028f,-.03f,-.032f})
        foreach(float tangent in new[]{0f,.01f,.2f,.4f,.5f,.75f,.9f,1f,1.25f,1.5f,2f,2.05f,2.1f,2.3f,2.5f,3f,3.5f,4f,5f,7f,8f,9f,10f,12f,15f,16f})
            Sweep(id++,0,box,true,false,(box?1.02f:1.01f)+gap,tangent,-1,0);
        foreach(int type in new[]{0,1,2,3})
        foreach(bool bullet in new[]{false,true})
        foreach(bool second in new[]{false,true})
        foreach(float speed in new[]{-5f,-.75f,-1e-5f,-1.2e-7f,-1.19e-7f,0f,.75f})
        foreach(float other in new[]{0f,-1f,1f}){
            if((type==0||type==3)&&(second||other!=0))continue;
            Sweep(id++,type,false,bullet,second,.997f,0,speed,other);
        }
    }
    static void Sweep(int id,int type,bool box,bool bullet,bool second,float y,float lateral,float speed,float other){
        mark=id.ToString();
        float x=3*(id%60)+20;
        GameObject anchor=null,actor=null;
        Collider2D surface=null,c=null;
        Rigidbody2D body=null;
        void Anchor(){
            anchor=new GameObject("Floor");
            anchor.transform.position=new Vector3(x,0,0);
            if(type!=0){
                var platform=anchor.AddComponent<Rigidbody2D>();platform.gravityScale=0;
                platform.bodyType=type==1?RigidbodyType2D.Kinematic:type==2?RigidbodyType2D.Dynamic:RigidbodyType2D.Static;
                platform.collisionDetectionMode=second?CollisionDetectionMode2D.Continuous:CollisionDetectionMode2D.Discrete;
                if(type!=3)platform.linearVelocity=new Vector2(0,other);
            }
            surface=anchor.AddComponent<BoxCollider2D>();
        }
        void Actor(){
            actor=new GameObject("Move");actor.transform.position=new Vector3(x,y,0);
            body=actor.AddComponent<Rigidbody2D>();body.gravityScale=0;
            body.collisionDetectionMode=bullet?CollisionDetectionMode2D.Continuous:CollisionDetectionMode2D.Discrete;
            body.linearVelocity=new Vector2(lateral,speed);
            c=box?(Collider2D)actor.AddComponent<BoxCollider2D>():actor.AddComponent<CircleCollider2D>();
        }
        if(id%2==0){Anchor();Actor();}else{Actor();Anchor();}
        Physics2D.SyncTransforms();Tick();
        Note($"Sweep {id} {type} {box} {bullet} {second} {F(y)} {F(lateral)} {F(speed)} {F(other)} "+
            $"{F(body.position.y)} {F(body.linearVelocity.y)} {c.IsTouching(surface)}");
        actor.SetActive(false);anchor.SetActive(false);
    }

    static void Lifecycle(){
        suite=Suite.Lifecycle;
        Physics2D.contactThreshold=0;
        for(int k=0;k<2;k++)for(int sensor=0;sensor<2;sensor++)for(int action=0;action<10;action++)for(int entry=0;entry<2;entry++){
            int id=(k*2+sensor)*20+action*2+entry;
            at=entry==0?"outside":"inside";
            string kind=new[]{"disable","off","pause","ignore","filter","mode","kinematic","teleport","body","destroy"}[action];
            mark=$"{id} {k} {sensor} {kind} {at}";
            Physics2D.callbacksOnDisable=k==1;
            Physics2D.contactThreshold=0;
            Physics2D.reuseCollisionCallbacks=true;
            phase="build";change=action;inside=entry==1;triggered=false;
            float x=id*3+10;
            floor=new GameObject("Floor");
            floor.transform.position=new Vector3(x,0,0);
            floorBox=floor.AddComponent<BoxCollider2D>();
            floor.AddComponent<ContactStudy>();
            test=new GameObject("Move");
            test.transform.position=new Vector3(x,.96f,0);
            rb=test.AddComponent<Rigidbody2D>();rb.gravityScale=0;
            movingBox=test.AddComponent<CircleCollider2D>();movingBox.isTrigger=sensor!=0;
            test.AddComponent<ContactStudy>();
            Physics2D.SyncTransforms();last=null;
            phase="solve";Tick();
            phase="after";
            Note($"Seen {mark} {phase} {Seen()}");
            if(!inside)Change();
            phase="next";Tick();
            Note($"Seen {mark} {phase} {Seen()}");
            phase="restore";Restore();
            Physics2D.SyncTransforms();
            phase="again";Tick();
            phase="end";
            Note($"Seen {mark} {phase} {Seen()}");
            phase="free";
            test.SetActive(false);floor.SetActive(false);
        }
    }
    static string at,phase;
    static bool triggered,inside;
    static int change;
    static GameObject test,floor;
    static Rigidbody2D rb;
    static Collider2D floorBox,movingBox;
    static string Seen(){
        if(!movingBox||!floorBox)return "gone";
        var other=new List<Collider2D>();
        var points=new List<ContactPoint2D>();
        return $"{movingBox.IsTouching(floorBox)} {movingBox.GetContacts(other)} {movingBox.GetContacts(points)}";
    }
    static void Change(){
        if(triggered)return;triggered=true;
        var prev=phase;phase="mutate";
        Note($"Before {mark} {Seen()}");
        switch(change){
            case 0:movingBox.enabled=false;break;
            case 1:test.SetActive(false);break;
            case 2:rb.simulated=false;break;
            case 3:Physics2D.IgnoreCollision(movingBox,floorBox);break;
            case 4:movingBox.excludeLayers=-1;break;
            case 5:movingBox.isTrigger=!movingBox.isTrigger;break;
            case 6:rb.bodyType=RigidbodyType2D.Kinematic;break;
            case 7:rb.position+=Vector2.up*10;break;
            case 8:if(!inside)DestroyImmediate(rb);break;
            case 9:if(!inside)DestroyImmediate(movingBox);break;
        }
        Note($"After {mark} {Seen()}");
        phase=prev;
    }
    static void Restore(){
        switch(change){
            case 0:movingBox.enabled=true;break;
            case 1:test.SetActive(true);break;
            case 2:rb.simulated=true;break;
            case 3:Physics2D.IgnoreCollision(movingBox,floorBox,false);break;
            case 4:movingBox.excludeLayers=0;break;
            case 5:movingBox.isTrigger=!movingBox.isTrigger;break;
            case 6:rb.bodyType=RigidbodyType2D.Dynamic;break;
            case 7:rb.position-=Vector2.up*10;break;
        }
    }
    void Save(string kind,Collision2D c=null){
        if(suite==Suite.Motion){Hit(kind,c);return;}
        if(phase=="free")return;
        Note($"Hook {mark} {phase} {kind} {name} {Seen()} {ReferenceEquals(last,c)}");
        last=c;
        if(inside&&!triggered&&name=="Move"&&phase=="solve"){
            Change();
            if(c!=null)Note($"Reuse {mark} {c.contactCount} {c.collider?.name}");
        }
    }
    void OnCollisionEnter2D(Collision2D c)=>Save("E",c);
    void OnCollisionStay2D(Collision2D c)=>Save("S",c);
    void OnCollisionExit2D(Collision2D c)=>Save("X",c);
    void OnTriggerEnter2D(Collider2D c)=>Save("T");
    void OnTriggerStay2D(Collider2D c)=>Save("U");
    void OnTriggerExit2D(Collider2D c)=>Save("V");
}
#endif
