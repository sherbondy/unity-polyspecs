#if POLYSPECS_KINEMATIC && UNITY_STANDALONE_OSX && !UNITY_EDITOR
using System;
using System.Collections.Generic;
using System.IO;
using UnityEngine;

// Standalone Unity control. This code runs only in an empty player scene.
// Each case uses fresh objects in the same world. Capture both messages,
// relative velocities and manifold data for non-dynamic pairs.
public sealed class KinematicStudy : MonoBehaviour
{
    static readonly List<string> notes=new List<string>();
    static string path;
    static int step;
    static void Note(string s)=>notes.Add(s);
    static string F(float value)=>value.ToString("R",System.Globalization.CultureInfo.InvariantCulture);

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Install(){
        var dir=new DirectoryInfo(Application.dataPath);
        while(dir!=null&&dir.Name!="Study.app")dir=dir.Parent;
        if(!Application.isBatchMode||dir?.Parent==null||!dir.Parent.FullName.Contains("/.work/Unity67/Tiles/Builds/Study-"))return;
        path=dir.Parent.FullName;
        new GameObject("Control").AddComponent<KinematicStudy>();
    }
    void Start(){
        if(name!="Control")return;
        try{
            Physics2D.simulationMode=SimulationMode2D.Script;
            Physics2D.callbacksOnDisable=true;
            Note($"Unity {Application.unityVersion} {F(Physics2D.defaultContactOffset)}");
            int id=0;
            foreach(int kind in new[]{0,1,2,3})
            foreach(bool full in new[]{false,true})
            foreach(bool sensor in new[]{false,true})
            foreach(int shape in new[]{0,1,2})
            foreach(int route in new[]{0,1,2,3,4,5,6,7})
                Trial(id++,kind,full,sensor,shape,route);
            foreach(int kind in new[]{0,1,2,3})
            foreach(int shape in new[]{0,1,2})
            foreach(int route in new[]{0,1,2,3,5,6})
                Trial(id++,kind,false,true,shape,route,true);
            File.WriteAllLines(Path.Combine(KinematicStudy.path,"states.txt"),notes);
            Application.Quit(0);
        }catch(Exception e){Debug.LogException(e);Application.Quit(2);}
    }
    static string V(Vector2 p)=>F(p.x)+" "+F(p.y);
    static string Report(ContactPoint2D p)=>V(p.point)+" "+V(p.normal)+" "+V(p.relativeVelocity)+" "+
        F(p.separation)+" "+F(p.normalImpulse)+" "+F(p.tangentImpulse)+" "+F(p.friction)+" "+F(p.bounciness)+" "+p.enabled;
    static void Trial(int index,int kind,bool full,bool sensor,int shape,int path,bool dynamicBody=false){
        float x=index%60*3+10;
        var anchor=new GameObject("Floor");
        anchor.transform.position=new Vector3(x,0,0);
        if(kind>0){
            var floorBody=anchor.AddComponent<Rigidbody2D>();
            floorBody.bodyType=kind==1?RigidbodyType2D.Static:RigidbodyType2D.Kinematic;
            floorBody.useFullKinematicContacts=kind==3;
            if(kind>=2)floorBody.linearVelocity=Vector2.up*.1f;
        }
        var floor=anchor.AddComponent<BoxCollider2D>();
        anchor.AddComponent<KinematicStudy>();
        var mover=new GameObject("Move");
        float y=path==1?1.04f:path==2?1.006f:.96f;
        mover.transform.position=new Vector3(x,y,0);
        var body=mover.AddComponent<Rigidbody2D>();
        body.bodyType=dynamicBody?RigidbodyType2D.Dynamic:RigidbodyType2D.Kinematic;
        body.gravityScale=0;
        body.useFullKinematicContacts=full;
        if(path==1)body.linearVelocity=Vector2.down*3f;
        if(path==7)body.angularVelocity=42;
        if(path==3)body.linearVelocity=Vector2.up*3f;
        Collider2D other=shape==0?mover.AddComponent<CircleCollider2D>():shape==1?
            (Collider2D)mover.AddComponent<BoxCollider2D>():mover.AddComponent<CapsuleCollider2D>();
        if(shape==2)((CapsuleCollider2D)other).size=new Vector2(.5f,1);
        other.isTrigger=sensor;
        mover.AddComponent<KinematicStudy>();
        Note($"Pair {index} {kind} {full} {sensor} {shape} {path} {dynamicBody}");
        Physics2D.SyncTransforms();
        for(step=0;step<3;step++){
            if(path==5)body.MovePosition(body.position+Vector2.up*(step==0?.2f:-.1f));
            if(path==6&&step==1)body.position+=Vector2.up*.2f;
            if(path==4&&step!=0)body.useFullKinematicContacts=!body.useFullKinematicContacts;
            if(!Physics2D.Simulate(.02f))throw new InvalidOperationException("Cannot step");
            var peers=new List<Collider2D>();
            var points=new List<ContactPoint2D>();
            int n=other.GetContacts(points);
            Note($"State {step} {F(body.position.y)} {other.IsTouching(floor)} {other.GetContacts(peers)} {n}");
            foreach(var p in points)Note("Point "+Report(p));
        }
        mover.SetActive(false);anchor.SetActive(false);
    }
    void Save(string kind,Collision2D c=null){
        Note($"Event {step} {name} {kind}"+(c==null?"":$" {c.enabled} {c.contactCount} {V(c.relativeVelocity)}"));
        if(c!=null)for(int j=0;j<c.contactCount;j++)Note("Impact "+Report(c.GetContact(j)));
    }
    void OnCollisionEnter2D(Collision2D c)=>Save("E",c);
    void OnCollisionStay2D(Collision2D c)=>Save("S",c);
    void OnCollisionExit2D(Collision2D c)=>Save("X",c);
    void OnTriggerEnter2D(Collider2D c)=>Save("T");
    void OnTriggerStay2D(Collider2D c)=>Save("U");
    void OnTriggerExit2D(Collider2D c)=>Save("V");
}
#endif
