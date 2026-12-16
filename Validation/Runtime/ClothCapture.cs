using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using UnityEngine;

// Observe only the macOS reference player, never included in the Lens scene.
public sealed class ClothCapture : MonoBehaviour
{
    public Cloth[] sheets;
    public ClothMotion[] motions;
    public SkinnedMeshRenderer[] skins;
    int errors;
    int fps;
    bool complete;
    double deadline;
    void Awake()
    {
        deadline=Time.realtimeSinceStartupAsDouble+90;
        Application.logMessageReceived+=(s,stack,type)=>{
            if(type==LogType.Exception||type==LogType.Assert||type==LogType.Error)errors++;
        };
        Application.runInBackground=true;
        Time.timeScale=1;
        var args=Environment.GetCommandLineArgs();int idx=Array.IndexOf(args,"-testFPS");
        fps=idx>=0?int.Parse(args[idx+1]):50;
        if(fps!=30&&fps!=50&&fps!=60&&fps!=90)throw new ArgumentException("Unexpected sample rate");
        Time.captureDeltaTime=1f/fps;
        Debug.Log("Capture awake "+Time.deltaTime+" "+Time.time+" "+Time.captureDeltaTime);
        Time.fixedDeltaTime=.02f;
        QualitySettings.vSyncCount=0;
    }
    void Update()
    {
        if(!complete&&Time.realtimeSinceStartupAsDouble>deadline){
            complete=true;Debug.LogError("Cloth reference timeout");Application.Quit(4);
        }
    }
    static void V(BinaryWriter w,Vector3 p)
    {
        if(!float.IsFinite(p.x)||!float.IsFinite(p.y)||!float.IsFinite(p.z))throw new InvalidDataException();
        w.Write(p.x);w.Write(p.y);w.Write(p.z);
    }
    static void Pose(BinaryWriter w,Transform t)
    {
        V(w,t.localPosition);var r=t.localRotation;w.Write(r.x);w.Write(r.y);w.Write(r.z);w.Write(r.w);
    }
    static void Points(BinaryWriter w,Vector3[] p)
    {
        w.Write(p.Length);
        foreach(var v in p)V(w,v);
    }
    IEnumerator Start()
    {
        if(Application.isEditor||SystemInfo.graphicsDeviceType!=UnityEngine.Rendering.GraphicsDeviceType.Metal){
            Application.Quit(2);yield break;
        }
        var dir=Directory.GetParent(Application.dataPath);
        while(dir!=null&&dir.Name!="ClothLab")dir=dir.Parent;
        if(dir==null||!Directory.Exists(Path.Combine(dir.FullName,"ProjectSettings"))){Application.Quit(3);yield break;}
        var folder=Path.Combine(dir.FullName,"Builds");
        var output=Path.Combine(folder,"ClothReference-"+fps+".bin");
        const int frames=110;
        var after=new WaitForEndOfFrame();
        using(var w=new BinaryWriter(File.Open(output,FileMode.Create,FileAccess.Write))){
            w.Write(0x434c5448);w.Write(sheets.Length);w.Write(frames);
            for(int i=0;i<sheets.Length;i++){
                var c=sheets[i];var m=skins[i].sharedMesh;
                Debug.Log("Fabric "+i+" "+JsonUtility.ToJson(new ClothParameters(c)));
                Points(w,m.vertices);
                var tri=m.triangles;w.Write(tri.Length);foreach(var index in tri)w.Write(index);
                Points(w,c.vertices);
                var weights=c.coefficients;w.Write(weights.Length);
                foreach(var weight in weights){w.Write(weight.maxDistance);w.Write(weight.collisionSphereDistance);}
            }
            for(int f=0;f<frames;f++){
                yield return after;
                if(f<4)Debug.Log("Capture frame "+f+" dt "+Time.deltaTime+" t "+Time.time+" fixed "+Time.fixedTime);
                w.Write(f);
                w.Write(Time.deltaTime);
                for(int i=0;i<sheets.Length;i++){
                    var motion=motions[i];
                    w.Write(motion.step);
                    Pose(w,motion.first);Pose(w,motion.second?motion.second:motion.first);
                    Points(w,sheets[i].vertices);
                    Points(w,sheets[i].normals);
                }
            }
        }
        complete=true;
        Debug.Log("Cloth reference | "+Application.unityVersion+" | Metal | "+sheets.Length+" sheets | "+frames+" frames | "+errors+" errors");
        Application.Quit(errors==0?0:1);
    }
    [Serializable] sealed class ClothParameters
    {
        public float gravity,bend,stretch,damping,friction,mass,frequency,stiffness,velocity,acceleration,sleep,selfDistance,selfStiffness;
        public bool continuous,tethers;
        public Vector3 wind;
        public int virtualIndices,virtualWeights;
        public ClothParameters(Cloth c)
        {
            gravity=c.useGravity?1:0;bend=c.bendingStiffness;stretch=c.stretchingStiffness;damping=c.damping;
            friction=c.friction;mass=c.collisionMassScale;frequency=c.clothSolverFrequency;
            stiffness=c.stiffnessFrequency;velocity=c.worldVelocityScale;acceleration=c.worldAccelerationScale;
            sleep=c.sleepThreshold;selfDistance=c.selfCollisionDistance;selfStiffness=c.selfCollisionStiffness;
            continuous=c.enableContinuousCollision;tethers=c.useTethers;wind=c.externalAcceleration;
            var ii=new List<uint>();var w=new List<Vector3>();
            c.GetVirtualParticleIndices(ii);c.GetVirtualParticleWeights(w);
            virtualIndices=ii.Count;virtualWeights=w.Count;
        }
    }
}
