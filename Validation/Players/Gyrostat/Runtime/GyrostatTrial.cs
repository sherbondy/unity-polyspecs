using System;
using UnityEngine;
using DG.Tweening;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class GyrostatTrial : MonoBehaviour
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

    void Start(){
        var old2D=Physics2D.simulationMode;
        var old3D=Physics.simulationMode;
        Physics2D.simulationMode=SimulationMode2D.Script;
        Physics.simulationMode=SimulationMode.Script;
        var dial=new GameObject("Dial").AddComponent<Rigidbody2D>();
        dial.bodyType=RigidbodyType2D.Kinematic;
        var gate=new GameObject("Gate").AddComponent<Rigidbody>();
        gate.isKinematic=true;
        gate.useGravity=false;
        Physics.SyncTransforms(); Physics2D.SyncTransforms();
        DOTween.Init(false,true,LogBehaviour.ErrorsOnly);
        int right=0,left=0;
        var first=dial.DORotate(80,.4f).SetEase(Ease.Linear).SetUpdate(UpdateType.Manual).OnComplete(()=>++left);
        var second=gate.DORotate(new Vector3(0,100,0),.4f).SetEase(Ease.Linear).SetUpdate(UpdateType.Manual).OnComplete(()=>++right);
        Note(first.IsActive());Note(second.IsActive());
        Note(dial.rotation);Note(gate.rotation);End();
        for(int i=1;i<=26;i++){
            if(i==6)first.Pause();
            if(i==10)first.Play();
            if(i==6)second.Pause();
            if(i==10)second.Play();
            DOTween.ManualUpdate(.02f,.02f);
            Physics.Simulate(.02f);
            bool stepped=Physics2D.Simulate(.02f);
            Check(stepped,"2D step");
            Note(dial.rotation);
            Note(gate.rotation);
            Note(left);Note(right);
            Note(first.IsActive());Note(second.IsActive());
            if(i==5||i==9||i==14||i==26)End();
        }
        Check(left==1&&right==1,"one completion");
        Check(Mathf.Abs(Mathf.DeltaAngle(dial.rotation,80))<.005f,"2D goal");
        Check(Quaternion.Angle(gate.rotation,Quaternion.Euler(0,100,0))<.1f,"3D goal");
        Physics2D.simulationMode=old2D;
        Physics.simulationMode=old3D;
        Destroy(gate.gameObject);Destroy(dial.gameObject);
        complete=true;
    }
}
