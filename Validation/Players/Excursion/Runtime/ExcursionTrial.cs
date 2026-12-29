using UnityEngine;
using UnityEngine.AI;
using Nav = UnityEngine.AI.NavMesh;

// Run the same unassisted control sequence in the desktop Player and Lens.
// Both observers sample before and immediately after each command, so an
// early Transform write cannot be disguised by a match on the next frame.
public sealed class ExcursionTrial : MonoBehaviour
{
    public NavMeshAgent agent;
    public NavMeshObstacle gate;
    public int count, stage, checks;
    public int[] sections = new int[8];
    public float[] samples = new float[8192];
    public string failure;
    public bool complete;
    int frame;

    void Note(float x)
    {
        if (!float.IsFinite(x)) failure = "Nonfinite measurement";
        samples[count++] = x;
    }
    void Note(bool b) => Note(b ? 1f : 0f);
    void Note(Vector3 p) { Note(p.x); Note(p.y); Note(p.z); }
    void End() => sections[stage++] = count;
    void Check(bool success, string reason)
    {
        checks++;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Profile(NavMeshBuildSettings s, int id)
    {
        Note(s.agentTypeID == id); Note(s.agentRadius); Note(s.agentHeight);
        Note(s.agentSlope); Note(s.agentClimb); Note(s.ledgeDropHeight);
        Note(s.maxJumpAcrossDistance); Note(s.minRegionArea);
        Note(s.overrideVoxelSize); Note(s.voxelSize); Note(s.overrideTileSize); Note(s.tileSize);
        Note(s.buildHeightMesh); Note(s.maxJobWorkers); Note(s.preserveTilesOutsideBounds);
        Note((int)s.debug.flags);
    }

    void Validate(NavMeshBuildSettings settings, float extent=10)
    {
        var warnings = settings.ValidationReport(new Bounds(Vector3.zero,Vector3.one*extent));
        Note(warnings.Length);
        for (int i=0;i<warnings.Length;i++) Check(!string.IsNullOrEmpty(warnings[i]),"Empty diagnostic");
    }

    void Profiles()
    {
        var settings = Nav.GetSettingsByIndex(0);
        int start = Nav.GetSettingsCount();
        Profile(settings, settings.agentTypeID);
        Profile(default, 0);
        var a = Nav.CreateSettings();
        var b = Nav.CreateSettings();
        int id = a.agentTypeID;
        Check(id != b.agentTypeID && Nav.GetSettingsCount()==start+2,"Profile identity");
        Check(Nav.GetSettingsNameFromID(id) != Nav.GetSettingsNameFromID(b.agentTypeID),"Profile names");
        Profile(a,id);
        var debug = new NavMeshBuildDebugSettings { flags = (NavMeshBuildDebugFlags)7 };
        a.debug = debug;
        a.agentRadius = .77f;
        a.maxJobWorkers = 3;
        a.overrideTileSize = true;
        a.tileSize = 128;
        Profile(a,id);
        var saved = Nav.GetSettingsByID(id);
        Check(saved.agentRadius != a.agentRadius && saved.debug.flags != debug.flags,"Profile copy");
        Profile(saved,id);
        Nav.RemoveSettings(id);
        Profile(Nav.GetSettingsByID(id),-1);
        Check(Nav.GetSettingsByIndex(start).agentTypeID==b.agentTypeID,"Profile removal");
        Nav.RemoveSettings(b.agentTypeID);
        Check(Nav.GetSettingsCount()==start,"Profile count");
        End();
        Validate(settings);
        Validate(default);
        Validate(settings,0);
        Validate(settings,100000);
        foreach(var val in new[]{-1f,0,.0001f,.1f,.5f,1f,2f,4f,46f,61f,90f,128f,1200f}){
           var s=settings;s.agentHeight=val;Validate(s);
           s=settings;s.agentRadius=val;Validate(s);
           s=settings;s.agentClimb=val;Validate(s);
           s=settings;s.agentSlope=val;Validate(s);
           s=settings;s.minRegionArea=val;Validate(s);
           s=settings;s.overrideVoxelSize=true;s.voxelSize=val;Validate(s);
           s=settings;s.overrideTileSize=true;s.tileSize=(int)val;Validate(s);
           s=settings;s.ledgeDropHeight=val;Validate(s);
           s=settings;s.maxJumpAcrossDistance=val;Validate(s);
        }
        var limits=settings;
        foreach(var value in new[]{-1.1f,0,.0001f,.001f,.009f,.01f,.05f,.07f,.099f,.119f,.159f,.24f,.25f,.26f,.32f,.74f,1f,89.99f,90f}){
            limits=settings;limits.overrideVoxelSize=true;limits.voxelSize=value;
            Validate(limits);
            limits=settings;limits.agentHeight=value;limits.agentClimb=0;
            Validate(limits);
            limits=settings;limits.agentSlope=value;
            Validate(limits);
        }
        foreach(var value in new[]{1,4,8,15,16,31,32,33,63,64,128,192,255,256,1000,1024,1025,2048,4096}){
            limits=settings;limits.overrideTileSize=true;limits.tileSize=value;
            Validate(limits);
        }
        foreach(var value in new[]{1,2,3,4,8,10,16,20,50,100,150,256,512,1000,1024,2048,4096,8192,16384,32768,65535})
            Validate(settings,value);
        limits=settings;limits.agentTypeID=-1;Validate(limits);
        limits=settings;limits.agentTypeID=121212;Validate(limits);
        limits=settings;limits.agentSlope=59;limits.agentClimb=.99f;Validate(limits);
        limits=settings;limits.overrideVoxelSize=true;limits.voxelSize=.025f;limits.agentClimb=.01f;
        limits.overrideTileSize=true;limits.tileSize=64;Validate(limits);
        End();
    }

    void Shape()
    {
        var o = gate;
        Note((int)o.shape); Note(o.center); Note(o.size); Note(o.radius); Note(o.height);
        Note(o.velocity); Note(o.carving); Note(o.carveOnlyStationary);
        Note(o.carvingMoveThreshold); Note(o.carvingTimeToStationary);
    }
    void Obstacles()
    {
        var o = gate;
        Shape();
        o.radius=.7f;o.height=1.9f;Shape();
        o.shape=NavMeshObstacleShape.Box;Shape();
        o.size=new Vector3(2,3,4);Shape();
        o.radius=.8f;Shape();
        o.height=1;Shape();
        o.shape=NavMeshObstacleShape.Capsule;Shape();
        o.size=new Vector3(1,5,3);Shape();
        o.size=new Vector3(3,5,1);Shape();
        o.size=new Vector3(2,1,4);Shape();
        o.radius=1.4f;Shape();
        o.height=2.5f;Shape();
        o.shape=NavMeshObstacleShape.Box;Shape();
        o.center=new Vector3(-1,.7f,2);
        o.size=new Vector3(-2,-3,-4);Shape();
        o.carvingMoveThreshold=-1;o.carvingTimeToStationary=-1;o.carveOnlyStationary=false;
        o.velocity=new Vector3(.1f,.3f,.4f);Shape();
        o.height=-1;o.radius=-1;Shape();
        gate.gameObject.SetActive(false);
        End();
    }

    void Actor()
    {
        var a = agent;
        Note(a.speed); Note(a.angularSpeed); Note(a.acceleration); Note(a.stoppingDistance);
        Note(a.radius); Note(a.height); Note(a.baseOffset); Note(a.avoidancePriority);
        Note((int)a.obstacleAvoidanceType); Note(a.autoBraking); Note(a.autoRepath); Note(a.autoTraverseOffMeshLink);
        Note(a.updatePosition); Note(a.updateRotation); Note(a.updateUpAxis);
        Note(a.areaMask); Note(a.agentTypeID); Note(a.isOnNavMesh);
    }

    void Observe()
    {
        var a = agent;
        Check(a.isOnNavMesh,"Agent left the floor");
        Note(a.transform.position); Note(a.nextPosition); Note(a.destination);
        Note(a.steeringTarget); Note(a.velocity); Note(a.desiredVelocity);
        Note(a.remainingDistance); Note(a.hasPath); Note(a.pathPending); Note((int)a.pathStatus);
        Note(a.isPathStale); Note(a.isStopped); Note(a.updatePosition);
        var q = a.transform.rotation;
        Note(q.x); Note(q.y); Note(q.z); Note(q.w);
    }

    void Start()
    {
        Profiles();
        Obstacles();
        var a = agent;
        Actor();
        a.speed=-2; a.angularSpeed=-3; a.acceleration=-4; a.stoppingDistance=-5;
        a.radius=-1; a.height=-2; a.baseOffset=-1; a.avoidancePriority=-10;
        Actor();
        a.speed=3.5f; a.angularSpeed=120; a.acceleration=8; a.stoppingDistance=0;
        a.radius=.5f; a.height=2; a.baseOffset=.75f; a.avoidancePriority=170;
        Actor();
        a.avoidancePriority=50;
        End();
        Observe();
    }

    void Update()
    {
        if (complete) return;
        var a = agent;
        frame++;
        Observe();
        if (frame==30 || frame==52 || frame==75) End();
        switch(frame){
            case 2:Check(a.SetDestination(new Vector3(5,0,0)),"Goal");break;
            case 6:a.Move(new Vector3(.4f,.3f,.2f));break;
            case 10:a.isStopped=true;break;
            case 16:a.isStopped=false;break;
            case 21:a.updatePosition=false;break;
            case 23:a.transform.position=new Vector3(1,1,.7f);break;
            case 25:a.nextPosition=new Vector3(1,1,.7f);break;
            case 28:a.updatePosition=true;break;
            case 31:a.velocity=new Vector3(-2,.3f,.5f);break;
            case 32:a.velocity=new Vector3(-2,.3f,.5f);break;
            case 37:a.ResetPath();break;
            case 39:a.velocity=new Vector3(.42f,.4f,2);break;
            case 44:a.transform.position=new Vector3(1,1,.5f);break;
            case 46:a.nextPosition=new Vector3(1.3f,0,.7f);break;
            case 47:a.baseOffset=1.5f;break;
            case 48:a.transform.localScale=new Vector3(2,1.5f,2);break;
            case 51:a.Move(new Vector3(.3f,0,-.4f));break;
            case 53:Check(a.Warp(new Vector3(2,0,-2)),"Warp");break;
            case 55:a.updatePosition=false;Check(a.Warp(new Vector3(3,0,-1)),"Warp");break;
            case 57:a.updatePosition=true;break;
            case 59:Check(a.SetDestination(new Vector3(8,0,-1)),"Second goal");break;
            case 66:a.ResetPath();break;
            case 68:a.transform.localScale=new Vector3(1,-2,1);break;
            case 70:a.transform.localScale=Vector3.one;a.baseOffset=.4f;break;
            case 72:a.transform.position=new Vector3(1,3,2);break;
            case 74:Check(a.Warp(new Vector3(-4,2,3)),"Warp");break;
            case 76:a.updatePosition=false;break;
            case 77:a.Move(new Vector3(.6f,0,-.3f));break;
            case 79:a.nextPosition=new Vector3(0,1,.3f);break;
            case 81:a.updatePosition=true;break;
            case 82:Check(a.SetDestination(new Vector3(9,0,1)),"Third goal");break;
            case 86:a.stoppingDistance=1.6f;break;
            case 88:a.isStopped=true;break;
            case 91:a.isStopped=false;break;
            case 93:a.areaMask=1;break;
            case 95:a.autoRepath=false;break;
            case 96:a.areaMask=Nav.AllAreas;break;
            case 98:a.ResetPath();break;
            case 100: End(); complete=true; return;
            default: return;
        }
        Observe();
    }
}
