using UnityEngine;

// Run the upstream behaviours on independent lanes. The observer sets
// the clock, opens the course and reads bodies after Update. All forces,
// movement and slide settings come from the original components.
public sealed class SwitchbackTrial : MonoBehaviour
{
    public GameObject lanes;
    public Rigidbody2D[] movers;
    public bool complete;
    public string failure;
    public int checks,stage,count;
    public int[] sections=new int[60];
    public float[] samples=new float[60*85];
    int ticks,delay=4;
    bool racing;
    Vector2[] start;

    void Awake(){
        Time.fixedDeltaTime=.02f;
        Time.captureFramerate=50;
    }
    void Check(bool ok,string message){
        checks++;
        if(!ok&&string.IsNullOrEmpty(failure))failure=message;
    }
    void Record(float v){
        if(!float.IsFinite(v)&&string.IsNullOrEmpty(failure))failure="non-finite body state";
        samples[count++]=v;
    }
    void FixedUpdate(){
        if(racing)ticks++;
    }
    void LateUpdate(){
        if(complete||!string.IsNullOrEmpty(failure))return;
        if(!racing){
            if(--delay>0)return;
            Check(movers.Length==14&&!lanes.activeInHierarchy,"course");
            start=new Vector2[movers.Length];
            for(int i=0;i<start.Length;i++)start[i]=movers[i].transform.position;
            lanes.SetActive(true);
            racing=true;
            return;
        }
        Check(ticks==stage+1,"fixed step count");
        Record(ticks);
        foreach(var body in movers){
            var p=body.position;
            var velocity=body.linearVelocity;
            Record(p.x); Record(p.y); Record(body.rotation);
            Record(velocity.x); Record(velocity.y); Record(body.angularVelocity);
        }
        sections[stage++]=count;
        if(stage<60)return;
        for(int i=0;i<movers.Length;i++)
            Check((movers[i].position-start[i]).sqrMagnitude>.0001f,"stationary lane "+i);
        Check(movers[3].position.x<movers[4].position.x-.05f,"gravity slip");
        Check(movers[7].position.x>movers[6].position.x+.05f,"incline");
        Check(movers[9].position.y>movers[8].position.y+.05f,"relative force");
        Check(Mathf.Abs(movers[10].rotation-54)<.1f,"moving platform");
        racing=false;
        complete=string.IsNullOrEmpty(failure);
        lanes.SetActive(false);
    }
}
