using System;
using UnityEngine;
using RootMotion.FinalIK;
using RootMotion.Demos;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class ZenithTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[3];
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

    GameObject holder;
    AimIK aim;
    AimSwing swing;
    Transform pointer;
    Transform target;
    int tick;
    Transform Bone(string title,Transform root,Vector3 position){
        var b=new GameObject(title).transform;
        b.SetParent(root,false); b.localPosition=position; return b;
    }
    void Start(){
        holder=new GameObject("Armature");
        holder.SetActive(false);
        var root=holder.transform;
        var shoulder=Bone("Shoulder",root,new Vector3(.3f,1f,0f));
        var wrist=Bone("Wrist",shoulder,new Vector3(.04f,0f,.35f));
        pointer=Bone("Indicator",wrist,new Vector3(.03f,0f,.15f));
        pointer.localRotation=Quaternion.Euler(0,5,0);
        target=Bone("Sight",transform,new Vector3(.65f,1.15f,3.8f));
        aim=holder.AddComponent<AimIK>();
        aim.solver.transform=pointer;
        aim.solver.axis=Vector3.forward;aim.solver.poleAxis=Vector3.up;
        aim.solver.target=target;
        aim.solver.clampWeight=0;
        aim.solver.maxIterations=12;
        Check(aim.solver.SetChain(new[]{shoulder,wrist},root),"valid chain");
        swing=holder.AddComponent<AimSwing>(); swing.ik=aim;
        swing.animatedAimDirection=new Vector3(.02f,0,1f).normalized;
        holder.SetActive(true);
        Note(aim.solver.initiated);Note(aim.solver.bones.Length); End();
    }
    void LateUpdate(){
        if(complete||holder==null)return;
        if(tick>0){
            Note(pointer.position);Note(pointer.rotation);
            Note(aim.solver.axis);
            var bore=pointer.TransformVector(aim.solver.axis).normalized;
            var expected=(target.position-pointer.position).normalized;
            float error=Vector3.Angle(bore,expected);
            Note(error);
            Check(error<1f,"aim missed");
        }
        if(++tick>10){
            End();
            aim.enabled=false; swing.enabled=false;
            Note(aim.solver.initiated);Note(aim.solver.GetPoints().Length); End();
            complete=true;Destroy(holder);Destroy(target.gameObject); return;
        }
        target.localPosition=new Vector3(.55f+.06f*tick,1f+.03f*tick,3.8f);
    }
}
