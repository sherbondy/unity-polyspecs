using System.Collections;
using UnityEngine;

public sealed class PhasesTrial : MonoBehaviour
{
    public bool complete;
    public string failure;
    public int checks,count;
    public float[] samples=new float[1536];
    public double epoch,fixedEpoch;
    public double[] delays=new double[12];
    int first,spawns,birth,index;
    PhasesTrial owner,child;
    int Frame=>Time.frameCount-first;
    void Event(int code){
        if(complete)return;
        if(code>=10&&code<30&&code!=12&&code!=13&&code!=14&&index<delays.Length)delays[index++]=Time.timeAsDouble-epoch;
        samples[count++]=Frame;
        samples[count++]=code;
        samples[count++]=Time.inFixedTimeStep?1:0;
        checks++;
    }
    void Start(){
        if(owner!=null){owner.Event(11);birth=Time.frameCount;return;}
        first=Time.frameCount;
        epoch=Time.timeAsDouble;fixedEpoch=Time.fixedTimeAsDouble;
        Event(1);
        InvokeRepeating(nameof(Recurring),0,.12f);
        Invoke(nameof(Delay),.031f);
        Invoke(nameof(Once),0);
        Invoke(nameof(Never),.16f);
        StartCoroutine(Ticks());
        Event(IsInvoking(nameof(Recurring))?2:99);
    }
    void Recurring(){
        Event(10);
        if(++spawns==1){
            child=new GameObject("Scheduled").AddComponent<PhasesTrial>();
            child.owner=this;
        }
        if(spawns==4)CancelInvoke(nameof(Recurring));
    }
    void Once(){
        Event(IsInvoking(nameof(Once))?15:16);
        Invoke(nameof(Nested),0);
    }
    void Delay(){Event(17);}
    void Nested(){Event(18);}
    void FromUpdate(){Event(19);}
    void FromFixed(){Event(20);}
    void FromLate(){Event(21);}
    void Never(){failure="Cancelled timer ran";}
    IEnumerator Ticks(){
        Event(30);
        yield return null;
        Event(31);
        yield return new WaitForFixedUpdate();
        Event(32);
        yield return new WaitForSeconds(.071f);
        Event(33);
    }
    void FixedUpdate(){
        if(owner!=null){if(Time.frameCount-birth<3)owner.Event(12);return;}
        Event(3);
        if(Frame==2)Invoke(nameof(FromFixed),0);
    }
    void Update(){
        if(owner!=null){if(Time.frameCount-birth<3)owner.Event(13);return;}
        Event(4);
        if(Frame==0)Invoke(nameof(FromUpdate),0);
        if(Frame==2)CancelInvoke(nameof(Never));
    }
    void LateUpdate(){
        if(owner!=null){if(Time.frameCount-birth<3)owner.Event(14);return;}
        Event(5);
        if(Frame==24&&!complete){
            if(IsInvoking()||spawns!=4)failure="Timer lifecycle";
            complete=true;
        }
        if(Frame==1)Invoke(nameof(FromLate),0);
    }
    void OnDestroy(){
        if(child!=null)Destroy(child.gameObject);
    }
}
