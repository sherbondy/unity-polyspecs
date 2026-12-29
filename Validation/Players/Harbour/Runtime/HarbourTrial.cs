using System;
using UnityEngine;
using UnityEngine.SceneManagement;
// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class HarbourTrial : MonoBehaviour
{
    Scene a, b, dock, pier;
    PhysicsScene sea, west, east;
    PhysicsScene2D flat, basin;
    AsyncOperation dockLoad, pierLoad, unload;
    readonly Collider[] colliders = new Collider[8];
    public int count, stage, checks;
    public int[] sections = new int[9];
    public float[] samples = new float[192];
    public string failure;
    public bool complete;

    void Check(bool success, string reason)
    {
        checks++;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Note(float x)
    {
        if (!float.IsFinite(x)) failure = "Nonfinite measurement";
        samples[count++] = x;
    }

    void Note(bool b) => Note(b ? 1f : 0f);
    void Note(Vector3 p) { Note(p.x); Note(p.y); Note(p.z); }
    void Note(Quaternion q) { Note(q.x); Note(q.y); Note(q.z); Note(q.w); }
    void End() => sections[stage++] = count;

    void Start()
    {
        sea = Physics.defaultPhysicsScene;
        flat = Physics2D.defaultPhysicsScene;
        a = SceneManager.CreateScene("West",new CreateSceneParameters(LocalPhysicsMode.Physics3D));
        b = SceneManager.CreateScene("East",new CreateSceneParameters(LocalPhysicsMode.Physics3D));
        west = a.GetPhysicsScene();
        east = b.GetPhysicsScene();
        Check(west.IsValid() && east.IsValid() && west != east,"Independent physics scenes");
        Check(Physics.defaultPhysicsScene == sea && sea != west && sea != east,"Global scene");
        Count(0,0,0);
        // A scope is exclusive. A nested request must leave the outer
        // scope usable, and a queued load must keep its own world.
        var right = new PhysicsSceneLoadScope(east);
        try {
            Note(right.scene == east);
            bool rejected=false;
            try {
                using(var unexpected=new PhysicsSceneLoadScope(west)) Note(unexpected.scene.IsValid());
            } catch (System.InvalidOperationException) { rejected=true; }
            Check(rejected&&right.scene==east,"Nested scope");
            dockLoad = SceneManager.LoadSceneAsync("Dock",
                new LoadSceneParameters(LoadSceneMode.Additive,LocalPhysicsMode.Physics2D));
            dockLoad.allowSceneActivation = false;
        } finally { right.Dispose(); }
        Check(!right.scene.IsValid(),"Disposed handle");
        using (var left = new PhysicsSceneLoadScope(west)) {
            Note(left.scene == west);
            pierLoad = SceneManager.LoadSceneAsync("Pier",LoadSceneMode.Additive);
        }
        Note(!dockLoad.isDone);
        Note(!pierLoad.isDone);
        End();
    }

    int Visited(PhysicsScene world)
    {
        int n = world.OverlapSphere(Vector3.zero,8,colliders,~0,QueryTriggerInteraction.Collide);
        int mask = 0;
        for (int i=0;i<n;i++) mask |= 1 << colliders[i].gameObject.layer;
        Note(n);
        Note(mask);
        Note(world.IsEmpty());
        return n;
    }

    void Count(int left, int right, int total)
    {
        Check(Visited(west) == left,"West contents");
        Check(Visited(east) == right,"East contents");
        Check(Visited(sea) == total,"Global contents");
    }

    void Update()
    {
        if (complete) return;
        switch (stage) {
            case 1:
                if (dockLoad.progress < .89f) return;
                Note(!dockLoad.isDone);
                Note(!pierLoad.isDone);
                Note(dockLoad.allowSceneActivation);
                Count(0,0,0);
                dockLoad.allowSceneActivation = true;
                break;
            case 2:
                if (!dockLoad.isDone || !pierLoad.isDone) return;
                dock = SceneManager.GetSceneByName("Dock");
                pier = SceneManager.GetSceneByName("Pier");
                Physics.SyncTransforms();
                Check(dock.isLoaded && pier.isLoaded,"Pending scene");
                Check(dock.GetPhysicsScene() == east && pier.GetPhysicsScene() == west,"Loading scopes");
                basin = dock.GetPhysicsScene2D();
                Note(basin != flat);
                Note(pier.GetPhysicsScene2D() == flat);
                Count(1,1,0);
                var p = new Vector3(-5,0,0);
                Note(west.Raycast(p,Vector3.right,out var leftHit,20));
                Note(east.Raycast(p,Vector3.right,out var rightHit,20));
                Note(leftHit.distance); Note(rightHit.distance);
                Note(sea.Raycast(p,Vector3.right));
                unload = SceneManager.UnloadSceneAsync(dock);
                break;
            case 3:
                if (!unload.isDone) return;
                Check(east.IsValid() && west.IsValid(),"Owner worlds");
                Note(basin.IsValid());
                Count(1,0,0);
                unload = SceneManager.UnloadSceneAsync(a);
                break;
            case 4:
                if (!unload.isDone) return;
                Note(west.IsValid());
                Note(pier.GetPhysicsScene() == west);
                Count(1,0,0);
                unload = SceneManager.UnloadSceneAsync(pier);
                break;
            case 5:
                if (!unload.isDone) return;
                Note(west.IsValid());
                Note(east.IsValid());
                Check(!west.IsValid(),"World lifetime");
                unload = SceneManager.UnloadSceneAsync(b);
                break;
            case 6:
                if (!unload.isDone) return;
                Note(east.IsValid());
                Note(sea.IsValid());
                Check(!east.IsValid() && sea.IsValid(),"Release");
                pierLoad = SceneManager.LoadSceneAsync("Pier",LoadSceneMode.Additive);
                break;
            case 7:
                if (!pierLoad.isDone) return;
                pier = SceneManager.GetSceneByName("Pier");
                Check(pier.GetPhysicsScene() == sea,"Unscoped load");
                Physics.SyncTransforms();
                Note(Visited(sea));
                unload = SceneManager.UnloadSceneAsync(pier);
                break;
            case 8:
                if (!unload.isDone) return;
                Note(Visited(sea));
                Note(SceneManager.sceneCount);
                Check(SceneManager.sceneCount == 1,"Leaked scene");
                complete = true;
                break;
        }
        End();
    }
}
