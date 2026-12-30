using System;
using UnityEngine;
using RootMotion.FinalIK;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class FootbridgeTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[5];
    public float[] samples = new float[4096];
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
    void Note(Vector2 v) { Note(v.x); Note(v.y); }
    void Note(Vector3 v) { Note(v.x); Note(v.y); Note(v.z); }
    void Note(Quaternion v) { Note(v.x); Note(v.y); Note(v.z); Note(v.w); }
    void Note(Rect v) { Note(v.x); Note(v.y); Note(v.width); Note(v.height); }
    void End() => sections[stage++] = count;

    GameObject platform,walker;
    Grounding feet;
    int tick;
    void Start() {
        platform=new GameObject("Ramp");
        platform.transform.SetPositionAndRotation(new Vector3(0,-.12f,0),Quaternion.Euler(0,0,9));
        var slab=platform.AddComponent<BoxCollider>();
        slab.size=new Vector3(4,.2f,4);
        walker=new GameObject("Hiker");
        var pair=new Transform[2];
        for(int i=0;i<2;++i){
            pair[i]=new GameObject(i==0?"Left":"Right").transform;
            pair[i].SetParent(walker.transform,false);
            pair[i].localPosition=new Vector3(i==0?-.21f:.21f,.1f,.02f*i);
        }
        Physics.SyncTransforms();
        feet = new Grounding {
            layers = 1, maxStep = .4f, footRadius = .08f,
            footSpeed = 4, footRotationSpeed = 8, prediction = 0,
            quality = Grounding.Quality.Fastest
        };
        feet.Initiate(walker.transform,pair);
        Check(feet.legs.Length==2,"leg count");
    }
    void LateUpdate(){
        if(complete)return;
        ++tick;
        if(tick==5)feet.quality=Grounding.Quality.Simple;
        if(tick==9)feet.quality=Grounding.Quality.Best;
        if(tick==13)walker.transform.position=new Vector3(3,0,0);
        if(tick==17){walker.transform.position=new Vector3(.35f,0,.2f); feet.Reset();}
        feet.Update();
        if(tick%4!=0)return;
        bool ground=tick!=16;
        Check(feet.isGrounded==ground,"grounded");
        Note(feet.isGrounded); Note(feet.rootGrounded); Note((int)feet.quality);
        if(ground)Check(feet.rootHit.collider&&feet.rootHit.normal.y>.98f&&feet.rootHit.normal.x<-.14f,"root slope");
        Note(feet.rootHit.point); Note(feet.rootHit.normal);
        Note(feet.pelvis.IKOffset); Note(feet.pelvis.heightOffset); Note(feet.GetLegsPlaneNormal());
        foreach(var foot in feet.legs){
            var hit=foot.GetHitPoint;
            Note(foot.initiated); Note(foot.isGrounded); Note(hit.collider!=null);
            Note(hit.point); Note(hit.normal); Note(foot.IKPosition);
            Note(foot.heightFromGround); Note(foot.IKOffset); Note(foot.rotationOffset);
            Check(foot.initiated&&foot.isGrounded==ground,"contact");
            // Fastest uses a local predicted hit without updating heelHit.
            if(feet.quality==Grounding.Quality.Fastest)Check(hit.collider==null,"no retained heel");
            else if(ground)Check(hit.collider&&hit.collider.gameObject==platform&&hit.normal.y>.98f&&hit.normal.x<-.14f,"slope");
        }
        End();
        if(tick==20){
            Destroy(platform);Destroy(walker);complete=true;
        }
    }
}
