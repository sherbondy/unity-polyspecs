using System;
using UnityEngine;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class BroadcastTrial : MonoBehaviour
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

    int[] stamp=new int[4];
    int[] iterations=new int[4];
    GameObject unit;
    int tick;
    public void Hit(int which,int id){
        stamp[which]=stamp[which]*10+id;
        if(stamp[which]>=1000){
            Check(stamp[which]==1234,"wrong script order");
            if(iterations[which]<2)Note(stamp[which]+10000*which);
            ++iterations[which]; stamp[which]=0;
        }
    }
    void Build(bool reverse){
        unit=new GameObject("System");
        unit.SetActive(false);
        if(reverse){
            unit.AddComponent<OrderLast>().owner=this;
            unit.AddComponent<OrderInherited>().owner=this;
            unit.AddComponent<OrderNormal>().owner=this;
            unit.AddComponent<OrderFirst>().owner=this;
        }else{
            unit.AddComponent<OrderNormal>().owner=this;
            unit.AddComponent<OrderFirst>().owner=this;
            unit.AddComponent<OrderLast>().owner=this;
            unit.AddComponent<OrderInherited>().owner=this;
        }
        unit.SetActive(true);
    }
    void Start(){Build(true);}
    void LateUpdate(){
        if(complete||unit==null)return;
        if(++tick!=4)return;
        tick=0;
        for(int i=0;i<4;i++){ Note(iterations[i]);Note(stamp[i]); }
        Check(iterations[0]==(stage==2?0:1),"start count");
        Check(iterations[2]>0&&iterations[3]>0,"update");
        End();
        unit.SetActive(false);
        if(stage==3){complete=true; Destroy(unit); return;}
        Array.Clear(iterations,0,4);
        if(stage==1){Destroy(unit);Build(false);}
        else unit.SetActive(true);
    }
}
