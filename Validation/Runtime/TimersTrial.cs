using System;
using UnityEngine;

public sealed class TimersTrial : MonoBehaviour
{
    public bool complete;
    public string failure;
    public int checks,count;
    public float[] samples=new float[512];
    int first;
    int[] calls=new int[8];
    public double epoch,fixedEpoch;
    public double[] delays=new double[8];
    void Start()
    {
        first=Time.frameCount;
        epoch=Time.timeAsDouble;fixedEpoch=Time.fixedTimeAsDouble;
        InvokeRepeating(nameof(Short),0,.01f);
        InvokeRepeating(nameof(Frames),0,.05f);
        InvokeRepeating(nameof(Fifths),0,.2f);
        InvokeRepeating(nameof(Long),0,.35f);
        InvokeRepeating(nameof(Delayed),.092f,.17f);
        InvokeRepeating(nameof(Immediate),0,1f/60f);
        InvokeRepeating(nameof(Tenth),.1f,.1f);
    }
    void Update(){
        if(Time.frameCount==first+4)InvokeRepeating(nameof(Spawned),0,.35f);
        if(Time.frameCount==first+115){
            if(IsInvoking())failure="One or more schedules have not completed";
            complete=true;
        }
    }
    void Record(string label,int key,int limit)
    {
        int index=calls[key]++;
        if(index==0)delays[key]=Time.timeAsDouble-epoch;
        samples[count++]=key;
        samples[count++]=Time.frameCount-first;
        samples[count++]=Time.inFixedTimeStep?1:0;
        samples[count++]=IsInvoking(label)?1:0;
        checks++;
        if(calls[key]==limit)CancelInvoke(label);
    }
    void Short()=>Record(nameof(Short),0,24);
    void Frames()=>Record(nameof(Frames),1,15);
    void Fifths()=>Record(nameof(Fifths),2,10);
    void Long()=>Record(nameof(Long),3,6);
    void Delayed()=>Record(nameof(Delayed),4,10);
    void Immediate()=>Record(nameof(Immediate),5,30);
    void Tenth()=>Record(nameof(Tenth),6,18);
    void Spawned()=>Record(nameof(Spawned),7,6);
}
