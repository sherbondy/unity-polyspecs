using System;
using System.Collections;
using System.Threading;
using System.Threading.Tasks;
using UnityEngine;
using UnityEngine.SceneManagement;
using Object=UnityEngine.Object;

public sealed class CopyMarker : MonoBehaviour
{
    public Transform child;
    public int[] payload;
    public CopyMarker link;
    [NonSerialized] public int awaken;
    void Awake(){awaken++;}
}

public sealed class CopiesTrial : MonoBehaviour
{
    public bool complete;
    public string failure;
    public int checks,count;
    public float[] samples=new float[4096];

    void Check(bool ok,string what){if(!ok)throw new Exception(what);checks++;}
    void Add(float x){samples[count++]=x;}
    void Record(Vector3 x){Add(x.x);Add(x.y);Add(x.z);}
    void Record(Quaternion x){Add(x.x);Add(x.y);Add(x.z);Add(x.w);}
    void Record(Transform t)
    {
        Record(t.position);Record(t.rotation);Record(t.lossyScale);
        Record(t.localPosition);Record(t.localRotation);Record(t.localScale);
    }
    void Alive(CopyMarker item,bool delayed=false)
    {
        Check(item&&item.name==(delayed?"Source (Clone)":"Source(Clone)"),"Live clone");
        Check(item.link==item&&item.child.parent==item.transform,"Intra-clone links");
        Check(item.awaken==1,"Awake");
        Add(item.payload[0]);Record(item.child.localPosition);
        Record(item.transform);
    }
    Transform Child(Transform root,string label,Vector3 pos,Vector3 rot,Vector3 scl)
    {
        var t=new GameObject(label).transform;
        t.SetParent(root,false);t.localPosition=pos;t.localRotation=Quaternion.Euler(rot);t.localScale=scl;
        return t;
    }

    int callbacks;
    void Notified(AsyncOperation op)
    {
        Check(op.isDone&&op.progress==1,"Completion state");
        ++callbacks;
    }
    static async Task<CopyMarker[]> Joined(AsyncInstantiateOperation<CopyMarker> operation)
    {
        return await operation;
    }
    void Start()
    {
        try{StartCoroutine(Run());}catch(Exception e){failure=e.Message;}
    }
    IEnumerator Run()
    {
        var sourceRoot=Child(transform,"A",new Vector3(1.4f,-.12f,.6f),new Vector3(-15,6,21),new Vector3(-1.1f,1.5f,.8f));
        var destination=Child(transform,"B",new Vector3(-.8f,.19f,.34f),new Vector3(43,6,-7),new Vector3(1.85f,.85f,1.35f));
        var a=Child(sourceRoot,"Source",new Vector3(2,.6f,1.1f),new Vector3(32,7,18),new Vector3(.7f,.9f,1.4f));
        var source=a.gameObject.AddComponent<CopyMarker>();
        source.payload=new[]{13,28};source.link=source;
        source.child=Child(a,"Nested",Vector3.up,Vector3.zero,Vector3.one);
        var v=new Vector3(.5f,1.2f,.3f);var q=Quaternion.Euler(-7,81,23);
        var local=new InstantiateParameters{parent=destination};
        var world=new InstantiateParameters{parent=destination,worldSpace=true};
        var extra=SceneManager.CreateScene("Copies");
        var scope=new InstantiateParameters{scene=extra};
        var list=new[]{
            Object.Instantiate(source),Object.Instantiate(source,destination),
            Object.Instantiate(source,destination,true),Object.Instantiate(source,v,q),
            Object.Instantiate(source,v,q,destination),Object.Instantiate(source,local),
            Object.Instantiate(source,world),Object.Instantiate(source,v,q,local),
            Object.Instantiate(source,v,q,world),Object.Instantiate(source,scope),
            Object.Instantiate(source,new InstantiateParameters{worldSpace=true}),
            (CopyMarker)Object.Instantiate((Object)source,extra)};
        foreach(var item in list)Alive(item);
        Check(list[9].gameObject.scene==extra&&list[11].gameObject.scene==extra,"Scene selection");
        for(int i=0;i<4;i++){
            var t=list[i].transform;
            t.SetParent(i%2==0?destination:sourceRoot,true);Record(t);
            t.SetParent(null,true);Record(t);
        }
        var positions=new[]{new Vector3(2,1,4),new Vector3(1,3,5)};
        var rotations=new[]{Quaternion.Euler(10,20,30),Quaternion.Euler(40,50,60),Quaternion.identity};
        var ms=AsyncInstantiateOperation.GetIntegrationTimeMS();
        AsyncInstantiateOperation.SetIntegrationTimeMS(3.25f);
        Add(AsyncInstantiateOperation.GetIntegrationTimeMS());
        AsyncInstantiateOperation.SetIntegrationTimeMS(ms);
        var op=Object.InstantiateAsync(source,5,positions,rotations,local);
        op.allowSceneActivation=false;
        op.priority=2;
        op.completed+=Notified;op.completed+=Notified;op.completed-=Notified;
        Add(op.priority);
        var joined=Joined(op);
        Check(!op.isDone&&!joined.IsCompleted,"Deferred");
        positions[0]=Vector3.zero;
        rotations[1]=Quaternion.identity;
        source.payload[0]=75;
        source.child.localPosition=Vector3.right;
        int limit=0;
        while(!op.IsWaitingForSceneActivation()&&limit++<60)yield return null;
        Check(op.IsWaitingForSceneActivation()&&!op.isDone,"Paused");
        Add(op.progress);Add(callbacks);
        op.allowSceneActivation=true;
        yield return op;
        yield return null;
        Check(joined.IsCompleted&&joined.Result.Length==5,"Joined");
        Check(op.Result.Length==5&&((AsyncInstantiateOperation)op).Result.Length==5,"Base result");
        foreach(var item in op.Result)Alive(item,true);
        Check(joined.Result[1]==op.Result[1],"Result identity");
        op.completed+=Notified;
        Add(callbacks);
        op.Result[0].payload[1]=111;Add(op.Result[1].payload[1]);
        var group=new[]{
            Object.InstantiateAsync(source),Object.InstantiateAsync(source,destination),
            Object.InstantiateAsync(source,v,q),Object.InstantiateAsync(source,destination,v,q),
            Object.InstantiateAsync(source,2),Object.InstantiateAsync(source,2,destination),
            Object.InstantiateAsync(source,2,v,q),Object.InstantiateAsync(source,2,positions,rotations),
            Object.InstantiateAsync(source,2,destination,v,q),Object.InstantiateAsync(source,2,destination,v,q,CancellationToken.None),
            Object.InstantiateAsync(source,2,destination,positions,rotations),Object.InstantiateAsync(source,2,destination,positions,rotations,CancellationToken.None),
            Object.InstantiateAsync(source,scope),Object.InstantiateAsync(source,2,world),
            Object.InstantiateAsync(source,v,q,local),Object.InstantiateAsync(source,2,v,q,world)};
        foreach(var request in group){
            request.WaitForCompletion();
            Check(request.isDone,"Wait");
            Add(request.Result.Length);
            foreach(var item in request.Result)Alive(item,true);
        }
        Check(group[12].Result[0].gameObject.scene==extra,"Async scene");
        var cancel=Object.InstantiateAsync(source,2);
        cancel.allowSceneActivation=false;
        cancel.Cancel();
        yield return cancel;
        Add(cancel.isDone?1:0);Add(cancel.progress);Add(cancel.Result==null?-1:cancel.Result.Length);
        var token=new CancellationTokenSource();
        var delayed=Object.InstantiateAsync(source,4,local,token.Token);
        delayed.allowSceneActivation=false;
        token.Cancel();
        yield return delayed;
        Add(delayed.isDone?1:0);Add(delayed.progress);Add(delayed.Result==null?-1:delayed.Result.Length);
        token.Dispose();
        complete=true;
    }
}
