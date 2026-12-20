#if UNITY_6000_7_OR_NEWER
using System;
using System.Collections;
using Unity.Collections;
using UnityEngine;
using UnityEngine.SceneManagement;

// The same client runs in a standalone Unity player and inside the Lens.
// No pose, callback order, matrix or expected value is supplied by the host.
public sealed class HierarchyTrial : MonoBehaviour
{
    public bool complete;
    public string failure;
    public int checks,count;
    public float[] samples=new float[4096];
    int phase;
    Transform origin,child,tip,side,inactive;
    TransformHandle held;
    Scene extra,arriving,departing;
    float projectStep;
    void CheckClock()
    {
        Check(Time.fixedDeltaTime==projectStep);
    }
    AsyncOperation pending;
    public void Record(float x)=>samples[count++]=x;
    void Record(Vector3 p){Record(p.x);Record(p.y);Record(p.z);}
    void Record(Quaternion q){Record(q.x);Record(q.y);Record(q.z);Record(q.w);}
    void Check(bool ok)
    {
        if(!ok)throw new Exception("failed hierarchy check "+checks);
        ++checks;
    }
    Transform Make(int code,bool on=true,bool enabled=true){
        var go=new GameObject("Part"+code);
        go.SetActive(false);
        var witness=go.AddComponent<HierarchyWitness>();
        witness.Owner=this;witness.Code=code;witness.enabled=enabled;
        go.SetActive(on);
        go.transform.localPosition=Vector3.right*code;
        return go.transform;
    }
    void RecordPose(TransformHandle h){
        h.GetPositionAndRotation(out var p,out var q);Record(p);Record(q);
        Check(h.position==p&&h.rotation==q);
        h.GetLocalPositionAndRotation(out p,out q);Record(p);Record(q);
        Record(h.right);Record(h.up);Record(h.forward);
        Record(h.lossyScale);Record(h.eulerAngles);Record(h.localEulerAngles);
        Record(h.localToWorldMatrix.MultiplyPoint3x4(Vector3.up));
        Record(h.worldToLocalMatrix.MultiplyPoint3x4(Vector3.right));
        Check(h.localPosition==p&&h.localRotation==q);
    }
    void Vectors(Transform t,TransformHandle h){
        var a=new[]{Vector3.zero,Vector3.up,new Vector3(1,2,3),Vector3.back,Vector3.one};
        var z=new Vector3[a.Length];
        ReadOnlySpan<Vector3> src=a.AsSpan(1,3);
        Span<Vector3> dst=z.AsSpan(1,3);
        for(int i=0;i<12;i++){
            switch(i){
                case 0:h.TransformPoints(src,dst);break;
                case 1:h.InverseTransformPoints(src,dst);break;
                case 2:h.TransformVectors(src,dst);break;
                case 3:h.InverseTransformVectors(src,dst);break;
                case 4:h.TransformDirections(src,dst);break;
                case 5:h.InverseTransformDirections(src,dst);break;
                case 6:t.TransformPoints(src,dst);break;
                case 7:t.InverseTransformPoints(src,dst);break;
                case 8:t.TransformVectors(src,dst);break;
                case 9:t.InverseTransformVectors(src,dst);break;
                case 10:t.TransformDirections(src,dst);break;
                case 11:t.InverseTransformDirections(src,dst);break;
            }
            Check(z[0]==Vector3.zero&&z[4]==Vector3.zero);
            for(int j=0;j<src.Length;j++){
                Vector3 q=src[j];
                var v=(i%6) switch {
                    0=>h.TransformPoint(q),1=>h.InverseTransformPoint(q),
                    2=>h.TransformVector(q),3=>h.InverseTransformVector(q),
                    4=>h.TransformDirection(q),_=>h.InverseTransformDirection(q)};
                Record(dst[j]);Check((dst[j]-v).sqrMagnitude<1e-7f);
            }
        }
        Array.Copy(a,z,5);
        h.TransformPoints(dst);Record(z[2]);t.InverseTransformPoints(dst);Record(z[2]);
        h.TransformDirections(dst);Record(z[2]);t.InverseTransformDirections(dst);Record(z[2]);
        h.TransformVectors(dst);Record(z[2]);t.InverseTransformVectors(dst);Record(z[2]);
        t.TransformPoints(dst);Record(z[1]);h.InverseTransformPoints(dst);
        t.TransformDirections(dst);Record(z[1]);h.InverseTransformDirections(dst);
        t.TransformVectors(dst);Record(z[1]);h.InverseTransformVectors(dst);
        for(int i=0;i<z.Length;i++)Check((z[i]-a[i]).sqrMagnitude<1e-6f);
        bool failed=false;
        try{h.TransformPoints(src,dst.Slice(1));}catch(InvalidOperationException){failed=true;}
        Check(failed);
        t.TransformPoints(Span<Vector3>.Empty);
    }
    void Walk(Transform t){
        var h=t.transformHandle;
        Check(t.gameObject.transformHandle==h&&h.IsValid()&&!TransformHandle.None.IsValid());
        Check(h.Equals(t.transformHandle)&&h.Equals((object)t.transformHandle)&&!h.Equals(new object()));
        Check(h.GetHashCode()==t.transformHandle.GetHashCode()&&h.CompareTo(t.transformHandle)==0);
        Check(h!=default&&h!=held&&h.CompareTo(held)==-held.CompareTo(h));
        Check(!h.HasParent()&&h.parent==TransformHandle.None);
        Check(held.HasParent()&&held.IsChildOf(h)&&held.root==h&&h.childCount==3);
        Check(h.GetChild(0)==child.transformHandle&&h.GetChild(1)==side.transformHandle);
        int sum=0;
        foreach(Transform x in t){Record(x.localPosition.x);sum++;}
        Check(sum==3);
        sum=0;
        foreach(var x in h.DirectChildren){Record(x.localPosition.x);sum++;}
        Check(sum==3);
        sum=0;
        foreach(var x in h.Subhierarchy){Record(x.localPosition.x);sum++;}
        Check(sum==5);
        var direct=h.GetDirectChildrenEnumerator();
        Check(!direct.Current.IsValid()&&direct.MoveNext()&&direct.Current==child.transformHandle);
        var saved=direct;
        Check(direct.MoveNext()&&saved.Current==child.transformHandle);
        direct.Reset();Check(direct.MoveNext()&&direct.Current==child.transformHandle);
        direct.Dispose();
        var all=h.GetSubhierarchyEnumerator();
        Check(all.MoveNext()&&all.Current==h);
        while(all.MoveNext())Record(all.Current.localPosition.x);
        all.Reset();Check(all.MoveNext()&&all.Current==h);all.Dispose();
        Check(t.hierarchyCount==5&&held.hierarchyCount==5);
        Record(t.hierarchyCapacity);
        held.hierarchyCapacity=31;Check(t.hierarchyCapacity==31);
        t.hierarchyCapacity=18;Check(h.hierarchyCapacity==18);
    }
    void Poses(){
        var h=origin.transformHandle;
        h.SetPositionAndRotation(new Vector3(1,2,3),Quaternion.Euler(12,28,-4));
        h.localScale=new Vector3(.7f,1.35f,1.1f);
        held.SetLocalPositionAndRotation(new Vector3(1,2,.5f),Quaternion.Euler(-18,12,50));
        held.localScale=new Vector3(1.8f,.45f,.8f);
        RecordPose(held);
        Vectors(tip,held);
        held.Translate(Vector3.right,Space.World);
        held.Translate(0,1,0,h);
        held.Translate(Vector3.up,h);
        held.Rotate(1,2,3,Space.World);
        held.Rotate(Vector3.up,14f,Space.Self);
        held.Rotate(new Vector3(11,2,3),Space.World);
        held.RotateAround(Vector3.one,Vector3.forward,32);
        RecordPose(held);
        held.LookAt(h);RecordPose(held);
        held.LookAt(new Vector3(.2f,6,3),Vector3.forward);RecordPose(held);
        held.position=new Vector3(3,4,.5f);
        held.rotation=Quaternion.Euler(-7,-18,55);RecordPose(held);
        held.localPosition=Vector3.one;held.localRotation=Quaternion.identity;
        held.forward=new Vector3(.31f,.7f,1);Record(held.forward);
        held.right=Vector3.up;Record(held.right);
        held.up=Vector3.right;Record(held.up);
        held.eulerAngles=new Vector3(15,27,32);Record(held.eulerAngles);
        held.localEulerAngles=new Vector3(1,3,8);Record(held.localEulerAngles);
        held.SetPositionAndRotation(h.TransformPoint(.02f,.15f,2),h.rotation);
        Record(held.InverseTransformPoint(3,2,1));Record(held.TransformVector(2.4f,1,.5f));
        Record(held.InverseTransformVector(4,2,6));Record(held.TransformDirection(-.4f,1,.5f));
        Record(held.InverseTransformDirection(-1.5f,2,1));
    }
    void Components(){
        var obj=child.gameObject;
        var box=obj.AddComponent<BoxCollider>();
        var ball=obj.AddComponent<SphereCollider>();
        Check(obj.GetComponentCount()==4&&obj.GetComponentAtIndex(0)==child);
        Check(obj.GetComponentAtIndex<HierarchyWitness>(1).Code==2);
        Check(obj.GetComponentAtIndex<Collider>(2)==box&&obj.GetComponentAtIndex(3)==ball);
        Check(ball.GetComponentIndex()==3&&box.GetComponentIndex()==2&&obj.GetComponentIndex(box)==2);
        Check(obj.GetComponentIndex(tip)==-1);
        bool bad=false;
        try{obj.GetComponentAtIndex<Collider>(0);}catch(InvalidCastException){bad=true;}
        Check(bad);
        bad=false;
        try{obj.GetComponentAtIndex(55);}catch(ArgumentOutOfRangeException){bad=true;}
        Check(bad);
    }
    GameObject mixed;
    void BuildMixed(){
        mixed=new GameObject("Mixed");
        mixed.transform.rotation=Quaternion.Euler(0,90,0);
        mixed.transform.Translate(Vector3.forward,(Transform)null);
        Check(mixed.transform.position==Vector3.forward);
        mixed.transform.Translate(0,0,1);
        Check(mixed.transform.position==Vector3.forward+Vector3.right);
        var a=mixed.AddComponent<HierarchyWitness>();
        var b=mixed.AddComponent<BoxCollider>();
        var c=mixed.AddComponent<HierarchyWitness>();
        var d=mixed.AddComponent<BoxCollider>();
        var body=mixed.AddComponent<Rigidbody>();
        body.isKinematic=true;
        Check(a.GetComponentIndex()==1&&b.GetComponentIndex()==2&&c.GetComponentIndex()==3);
        Check(d.GetComponentIndex()==4&&body.GetComponentIndex()==5&&mixed.GetComponentIndex(null)==-1);
        Destroy(b);
    }
    void CheckMixed(GameObject g){
        Check(g.GetComponentCount()==6);
        Check(g.GetComponentAtIndex<HierarchyWitness>(1)!=null&&g.GetComponentAtIndex<HierarchyWitness>(2)!=null);
        Check(g.GetComponentAtIndex<BoxCollider>(3)!=null&&g.GetComponentAtIndex<Rigidbody>(4)!=null);
        Check(g.GetComponentAtIndex<BoxCollider>(5).GetComponentIndex()==5);
    }
    void Objects(){
        extra=SceneManager.CreateScene("Extra");
        extra.isSubScene=true;
        Check(extra.IsValid()&&extra.isSubScene&&!extra.isDirty&&extra.isLoaded);
        Check(!extra.loadableSceneId.IsValid&&extra.loadableSceneId==default);
        var baseScene=gameObject.scene;
        var empty=default(Scene);
        Check(empty.Equals((object)default(Scene))&&!empty.Equals(null)&&!empty.Equals(new object()));
        Check(baseScene.Equals((object)baseScene)&&!baseScene.Equals((object)extra));
        Check(baseScene.GetHashCode()==gameObject.scene.GetHashCode()&&baseScene!=extra);
        Time.fixedDeltaTime=1f/80;
        projectStep=Time.fixedDeltaTime;
        Check(SceneManager.SetActiveScene(extra)&&SceneManager.GetActiveScene()==extra);
        CheckClock();
        Check(SceneManager.SetActiveScene(baseScene)&&SceneManager.GetActiveScene()==baseScene);
        CheckClock();
        var id=baseScene.loadableSceneId;
        Check(id.Equals(baseScene.loadableSceneId)&&id.GetHashCode()==baseScene.loadableSceneId.GetHashCode()&&id.ToString().Length==32);
        Check(SceneManager.GetSceneByLoadableSceneId(id).IsValid()==id.IsValid);
        Check(GameObject.GetScene(gameObject.GetEntityId())==baseScene);
        Check(gameObject.sceneCullingMask!=0);
        var ids=new NativeArray<EntityId>(3,Allocator.Temp);
        var transforms=new NativeArray<EntityId>(3,Allocator.Temp);
        try{
            GameObject.InstantiateGameObjects(side.gameObject.GetEntityId(),3,ids,transforms,extra);
            var clones=extra.GetRootGameObjects();
            Check(clones.Length==3&&extra.rootCount==3);
            for(int i=0;i<3;i++){
                Check(ids[i]==clones[i].GetEntityId()&&transforms[i]==clones[i].transform.GetEntityId());
                Check(GameObject.GetScene(ids[i])==extra);
            }
            GameObject.SetGameObjectsActive(ids,false);
            Check(!clones[0].activeSelf&&!clones[1].activeSelf&&!clones[2].activeSelf);
            var list=new[]{ids[2],ids[0],ids[2],ids[1]};
            GameObject.SetGameObjectsActive(list.AsSpan(1,2),true);
            Check(clones[0].activeSelf&&!clones[1].activeSelf&&clones[2].activeSelf);
            SceneManager.MoveGameObjectsToScene(ids,baseScene);
            Check(extra.rootCount==0&&GameObject.GetScene(ids[2])==baseScene);
            ids[0]=clones[2].GetEntityId();ids[2]=clones[0].GetEntityId();
            SceneManager.MoveGameObjectsToScene(ids,extra);
            var reversed=extra.GetRootGameObjects();
            Check(reversed[0]==clones[2]&&reversed[1]==clones[1]&&reversed[2]==clones[0]);
            // Return to the initial order before recording destruction callbacks.
            SceneManager.MoveGameObjectsToScene(ids,baseScene);
            ids[0]=clones[0].GetEntityId();ids[2]=clones[2].GetEntityId();
            SceneManager.MoveGameObjectsToScene(ids,extra);
            Check(extra.rootCount==3&&GameObject.GetScene(ids[0])==extra);
        }finally{ids.Dispose();transforms.Dispose();}
    }
    void Update(){
        if(complete||failure!=null&&failure.Length!=0)return;
        try{
            switch(phase){
                case 0:
                    origin=Make(1);child=Make(2);tip=Make(3);side=Make(4,true,false);inactive=Make(5,false);
                    child.SetParent(origin,false);tip.SetParent(child,false);side.SetParent(origin,false);inactive.SetParent(origin,false);
                    held=tip.transformHandle;
                    Walk(origin);
                    Poses();
                    Components();BuildMixed();
                    phase++;break;
                case 1:
                    child.SetAsLastSibling();side.SetAsFirstSibling();
                    var h=child.transformHandle;
                    h.SetParent(inactive.transformHandle,true);
                    Check(!tip.gameObject.activeInHierarchy);
                    h.parent=origin.transformHandle;
                    Check(held.IsValid()&&tip.gameObject.activeInHierarchy);
                    h.DetachChildren();Check(!held.HasParent()&&held.hierarchyCount==1);
                    tip.SetParent(child,false);
                    origin.DetachChildren();
                    Check(child.hierarchyCount==2&&!h.HasParent()&&h.hierarchyCapacity==2);
                    Objects();
                    Check(mixed.GetComponentCount()==5);
                    mixed.AddComponent<BoxCollider>();
                    CheckMixed(mixed);CheckMixed(Instantiate(mixed));
                    phase++;break;
                case 2:
                    Destroy(child.gameObject);
                    Check(!child.gameObject.IsDestroying()&&held.IsValid());
                    pending=SceneManager.UnloadSceneAsync(extra);
                    Check(extra.IsValid()&&!extra.isLoaded&&SceneManager.sceneCount==2&&SceneManager.loadedSceneCount==1);
                    phase++;break;
                case 3:
                    if(!pending.isDone)return;
                    Check(child==null&&!held.IsValid()&&held!=default&&!extra.IsValid());
                    CheckClock();
                    pending=SceneManager.LoadSceneAsync("TreeDestination",new LoadSceneParameters(LoadSceneMode.Additive));
                    arriving=SceneManager.GetSceneAt(1);
                    Check(arriving.IsValid()&&!arriving.isLoaded&&SceneManager.sceneCount==2&&SceneManager.loadedSceneCount==1);
                    phase++;break;
                case 4:
                    if(!pending.isDone)return;
                    Check(arriving.isLoaded&&arriving==SceneManager.GetSceneAt(1)&&SceneManager.loadedSceneCount==2);
                    Check(SceneManager.SetActiveScene(arriving)&&SceneManager.GetActiveScene()==arriving);
                    CheckClock();
                    departing=arriving;
                    pending=SceneManager.UnloadSceneAsync(arriving);
                    phase++;break;
                case 5:
                    if(!pending.isDone)return;
                    Check(!departing.IsValid()&&departing!=default&&departing.Equals((object)arriving));
                    Check(SceneManager.GetActiveScene()==gameObject.scene);
                    CheckClock();
                    arriving=SceneManager.LoadScene("TreeDestination",new LoadSceneParameters(LoadSceneMode.Additive));
                    Check(arriving.IsValid()&&!arriving.isLoaded&&SceneManager.sceneCount==2);
                    phase++;break;
                case 6:
                    if(!arriving.isLoaded)return;
                    Check(SceneManager.loadedSceneCount==2);
                    Check(arriving!=departing&&arriving==SceneManager.GetSceneByName("TreeDestination"));
                    CheckClock();
                    complete=true;break;
            }
        }catch(Exception e){failure=e.Message;}
    }
}
#endif
