using System;
using Unity.Collections;
using UnityEngine;
using UnityEngine.SceneManagement;

// Three scenes put colliders at the same coordinates. Changing the active
// scene does not retarget the static Physics or Physics2D entry points.
public sealed class IslandsTrial : MonoBehaviour
{
    public bool complete;
    public string failure;
    public int checks,count;
    public float[] samples=new float[768];

    PhysicsScene first,second;
    PhysicsScene2D plane;
    Scene sceneA,sceneB,home;
    AsyncOperation unloading;
    int phase;
    void Check(bool ok,string label)
    {
        if(!ok)throw new Exception(label);
        ++checks;
    }
    void Point(Vector3 p)
    {
        samples[count++]=p.x;samples[count++]=p.y;samples[count++]=p.z;
    }
    static GameObject At(Scene scene,Vector3 p)
    {
        var g=new GameObject("Actor");
        SceneManager.MoveGameObjectToScene(g,scene);
        g.transform.position=p;
        return g;
    }

    void Start()
    {
        try{Run();}
        catch(Exception e){failure=e.Message;}
    }

    void Run()
    {
        home=gameObject.scene;
        const LocalPhysicsMode both=LocalPhysicsMode.Physics2D|LocalPhysicsMode.Physics3D;
        var opts=new CreateSceneParameters(LocalPhysicsMode.Physics3D);
        var loading=new LoadSceneParameters(LoadSceneMode.Additive,both);
        Check(loading.loadSceneMode==LoadSceneMode.Additive&&loading.localPhysicsMode==both,"Load parameters");
        sceneB=SceneManager.CreateScene("Prediction",opts);
        opts.localPhysicsMode=both;
        sceneA=SceneManager.CreateScene("Sandbox",opts);
        first=sceneA.GetPhysicsScene();second=sceneB.GetPhysicsScene();plane=sceneA.GetPhysicsScene2D();
        Check(!default(PhysicsScene).IsValid()&&default(PhysicsScene2D).IsValid(),"Zero handles");
        Check(first.IsValid()&&second.IsValid()&&plane.IsValid()&&first!=second,"Independent handles");
        Check(first.IsEmpty()&&second.IsEmpty()&&plane.IsEmpty(),"Empty worlds");
        Check(default(PhysicsScene2D)==Physics2D.defaultPhysicsScene&&plane!=Physics2D.defaultPhysicsScene,"Planar handles");
        Check(home.GetPhysicsScene()==Physics.defaultPhysicsScene&&first!=Physics.defaultPhysicsScene,"Default handle");
        Check(plane.Equals(sceneA.GetPhysicsScene2D())&&sceneB.GetPhysicsScene2D()==Physics2D.defaultPhysicsScene,"Shared dimension");
        Check(first.Equals(sceneA.GetPhysicsScene())&&first.GetHashCode()==sceneA.GetPhysicsScene().GetHashCode(),"Handle copies");
        Check(SceneManager.GetSceneByName("Prediction")==sceneB&&SceneManager.GetSceneByName("Sandbox")==sceneA,"Lookup");
        var center=Vector3.zero;
        var a=At(sceneA,center);
        var b=At(sceneB,center);
        var box=a.AddComponent<BoxCollider>();
        var sphere=b.AddComponent<SphereCollider>();
        var flat=At(sceneA,center);
        var circle=flat.AddComponent<CircleCollider2D>();
        var motor=a.AddComponent<Rigidbody>();
        var other=b.AddComponent<Rigidbody>();
        motor.useGravity=other.useGravity=false;
        var moving=flat.AddComponent<Rigidbody2D>();
        moving.gravityScale=0;
        Physics.SyncTransforms();
        Physics2D.SyncTransforms();
        Check(!first.IsEmpty()&&!second.IsEmpty()&&!plane.IsEmpty(),"Nonempty worlds");
        Check(SceneManager.SetActiveScene(sceneA),"Activate");
        Check(!Physics.Raycast(Vector3.left*2,Vector3.right,4)&&Physics2D.OverlapPoint(Vector2.zero)==null,"Static worlds");
        Check(SceneManager.SetActiveScene(home),"Restore active scene");
        var hits=new RaycastHit[4];
        var buffer=new Collider[4];
        var r=Vector3.right;
        var back=-2*r;
        Check(first.Raycast(back,r,4),"Ray test");
        Check(first.Raycast(back,r,out var hit,4)&&hit.collider==box,"Ray single");
        Point(hit.point);Point(hit.normal);
        Check(second.Raycast(back,r,hits,4)==1&&hits[0].collider==sphere,"Ray buffer");
        Point(hits[0].point);
        var h=Vector3.one*.1f;
        Check(first.BoxCast(back,h,r,out hit)&&hit.collider==box,"Box test");
        Point(hit.point);
        Check(second.BoxCast(back,h,r,hits,Quaternion.identity,4)==1&&hits[0].collider==sphere,"Box buffer");
        Check(first.SphereCast(back,.1f,r,out hit,4)&&hit.collider==box,"Sphere single");Point(hit.point);
        Check(second.SphereCast(back,.1f,r,hits,4)==1&&hits[0].collider==sphere,"Sphere buffer");Point(hits[0].point);
        var up=Vector3.up*.2f;
        Check(first.CapsuleCast(back-up,back+up,.1f,r,out hit,4)&&hit.collider==box,"Capsule single");
        Check(second.CapsuleCast(back-up,back+up,.1f,r,hits,4)==1&&hits[0].collider==sphere,"Capsule buffer");
        Check(first.OverlapSphere(center,.2f,buffer,-1,QueryTriggerInteraction.UseGlobal)==1&&buffer[0]==box,"Sphere overlap");
        Check(second.OverlapBox(center,h,buffer)==1&&buffer[0]==sphere,"Box overlap");
        Check(first.OverlapCapsule(-up,up,.1f,buffer)==1&&buffer[0]==box,"Capsule overlap");
        Check(plane.OverlapPoint(Vector2.zero)==circle,"Point in planar world");
        var rays=new RaycastHit2D[3];
        Check(plane.CircleCast(back,.1f,r,5,rays)==1&&rays[0].collider==circle,"Circle sweep");
        Point(rays[0].point);Point(rays[0].normal);
        Check(plane.Raycast(back,r,4).collider==circle,"Planar ray");
        Check(plane.OverlapBox(Vector2.zero,h,0)==circle,"Planar box");
        motor.linearVelocity=r;
        other.linearVelocity=-r;
        moving.linearVelocity=Vector2.up;
        const float dt=.03125f;
        first.RunSimulationStages(0,SimulationStage.PrepareSimulation,SimulationOption.All);
        Point(motor.position);Point(a.transform.position);
        first.RunSimulationStages(dt,SimulationStage.RunSimulation,SimulationOption.All);
        Point(motor.position);Point(a.transform.position);
        Check(motor.position.x>0&&a.transform.position.x==0,"Delayed publication");
        first.RunSimulationStages(0,SimulationStage.PublishSimulationResults,SimulationOption.All);
        Point(motor.position);Point(a.transform.position);
        Check(motor.position==a.transform.position,"Publish");
        for(int i=0;i<18;i++){
            first.Simulate(dt);
            if(i%3==0)second.Simulate(dt);
            if(i%2==1)Check(plane.Simulate(dt),"Planar step");
            Point(motor.position);Point(other.position);Point(moving.position);
            Check(first.Raycast(back,r,out hit,5)&&hit.collider==box,"Moving box");
            Point(hit.point);
        }
        Check(Mathf.Abs(motor.position.x-dt*19)<.00001f&&Mathf.Abs(other.position.x+dt*6)<.00001f,"Separate 3D steps");
        Check(Mathf.Abs(moving.position.y-dt*9)<.00001f,"Separate 2D steps");
        first.InterpolateBodies();
        first.ResetInterpolationPoses();
        SceneManager.MoveGameObjectToScene(a,sceneB);
        Physics.SyncTransforms();
        Check(first.IsEmpty()&&second.Raycast(back,r,hits,5)==2,"Transfer");
        var temp=SceneManager.CreateScene("Transit");
        var item=new GameObject("Transit actor");
        using(var ids=new NativeArray<int>(new[]{item.GetInstanceID()},Allocator.Temp)){
            SceneManager.MoveGameObjectsToScene(ids,temp);
        }
        Check(item.scene==temp,"NativeArray transfer");
        SceneManager.MergeScenes(temp,sceneB);
        Check(!temp.IsValid()&&item.scene==sceneB,"Merge");
        unloading=SceneManager.UnloadSceneAsync(sceneA);
        phase=1;
    }

    void Update()
    {
        if(phase==0||!unloading.isDone)return;
        try{
            if(phase==1){
                Check(!sceneA.IsValid()&&!first.IsValid()&&!plane.IsValid()&&second.IsValid(),"Unload one");
                var other=SceneManager.CreateScene("Recycled",new CreateSceneParameters(LocalPhysicsMode.Physics3D));
                Check(other.GetPhysicsScene()!=first&&!first.IsValid()&&other.GetPhysicsScene().IsEmpty(),"Slot reuse");
                SceneManager.MergeScenes(other,home);
                unloading=SceneManager.UnloadSceneAsync(sceneB);
                phase=2;
            }else{
                Check(!second.IsValid()&&SceneManager.GetActiveScene()==home,"Unload all");
                complete=true;
                phase=0;
            }
        }catch(Exception e){failure=e.Message;phase=0;}
    }
}
