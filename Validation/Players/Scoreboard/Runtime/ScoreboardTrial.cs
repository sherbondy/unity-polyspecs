using Unity.Collections;
using UnityEngine;

// Score labels and roster changes use only public Unity operations.
// Record every formatted UTF-8 byte, membership bit and copied entry.
public sealed partial class ScoreboardTrial : MonoBehaviour
{
    public int count,stage,checks;
    public int[] sections=new int[112];
    public float[] samples=new float[8192];
    public bool complete;
    public string failure;
    FixedString128Bytes row1,row2,row3;
    FixedString512Bytes row4;
    FixedString32Bytes north;
    FixedString64Bytes south;
    FixedString128Bytes east;
    FixedString512Bytes west;

    void Start(){
        row1="🏆 {0} · {0}";
        row2="{1} → {0}";
        row3="{2} / {0} / {1}";
        row4="{{{3}}} {1} {0} +{2}";
        north="🧭";south="Méridien";east="東";west="🏅";
    }

    void Check(bool pass,string what){
        ++checks;
        if(!pass&&string.IsNullOrEmpty(failure))failure=what+" at "+stage+" / "+count;
    }
    void Record(int n)=>samples[count++]=n;
    void Score(FixedString128Bytes text)=>Bytes(text.ToString(),text.Length);
    void Score(FixedString512Bytes text)=>Bytes(text.ToString(),text.Length);
    void Bytes(string value,int size){
        var bytes=System.Text.Encoding.UTF8.GetBytes(value);
        Check(size>0&&size==bytes.Length&&size<=60,"label");
        Record(size);
        for(int i=0;i<60;i+=3){
            int packed=0;
            for(int j=0;j<3&&j+i<size;j++)packed|=bytes[i+j]<<(8*j);
            Record(packed);
        }
    }
    void Observe(int operation,int n,int slots){
        int same=(1<<3)|(1<<7);
        int onlyHome=(1<<1)|(1<<5),onlyAway=(1<<2)|(1<<11);
        int expected=operation==0?(same|onlyHome|onlyAway):operation==1?onlyHome:same;
        Check(n==(operation==0?6:2)&&expected==slots,"set update");
        Record(n);Record(slots);
    }
    void ObserveCopy(int[] scores,int mode){
        bool correct=true;
        for(int i=0;i<6;i++){
            int expected=mode==2?(i>=1&&i<4?(i+2)*11:-1):mode==1&&i>=4?-1:(i+1)*11;
            correct&=scores[i]==expected;
            Record(scores[i]);
        }
        Check(correct,"score copy");
    }
    void Replay(){
        var q=new NativeRingQueue<int>(5,Allocator.Temp);
        try{
            Check(q.IsCreated&&q.Capacity==5&&q.IsEmpty,"queue");
            for(int i=0;i<5;i++)q.Enqueue(i);
            Check(!q.TryEnqueue(99),"full");
            for(int i=0;i<13;i++){
                int j=q.Dequeue();
                Record(j);
                Check(j==i&&q.TryEnqueue(i+5)&&q.Length==5,"wrap");
            }
            for(int i=13;i<18;i++){
                Check(q.TryDequeue(out var j)&&i==j,"last");
                Record(j);
            }
            Check(!q.TryDequeue(out _)&&q.IsEmpty,"empty");
        }finally{q.Dispose();}
    }

    void Update(){
        if(complete||!string.IsNullOrEmpty(failure))return;
        if(stage<43)Labels(stage);
        else if(stage<107)Rosters(stage-43);
        else if(stage==107)Copies();
        else Replay();
        sections[stage++]=count;
        complete=stage==109;
    }
}
