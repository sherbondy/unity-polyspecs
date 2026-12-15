using Unity.Collections;
using Unity.Jobs;
using UnityEngine;

// The same job structs and assertions run in an ordinary Unity player and
// in standalone exports. Only the order-independent results are compared.
public sealed class ProducersTrial : MonoBehaviour
{
    public int checks;
    public string failure;
    public bool complete;
    int order;

    struct Paint : IJobParallelForBatch
    {
        public NativeArray<int> values;
        public int shift;
        public void Execute(int start, int count)
        {
            for (int i=start;i<start+count;++i)
                values[i]+=i+shift;
        }
    }
    struct Keep : IJobFilter
    {
        public int modulus, remainder;
        public bool Execute(int index) => index%modulus==remainder;
    }
    struct Map : IJobParallelForDefer
    {
        public NativeArray<int> data;
        public void Execute(int i) => data[i]=3*data[i]+data.Length+1;
    }

    void Check(bool ok,string step)
    {
        ++checks;
        if(!ok && string.IsNullOrEmpty(failure)) failure=checks+" "+step;
    }
    void One()
    {
        order=order*10+1;
        EarlyInitHelpers.AddEarlyInitFunction(Three);
    }
    void Two() => order=order*10+2;
    void Three() => order=order*10+3;
    void Start()
    {
        EarlyInitHelpers.AddEarlyInitFunction(One);
        EarlyInitHelpers.AddEarlyInitFunction(Two);
        EarlyInitHelpers.FlushEarlyInits();
        EarlyInitHelpers.FlushEarlyInits();
        Check(order==123,"initializers");

        var values=new NativeArray<int>(17,Allocator.TempJob);
        var list=new NativeList<int>(1,Allocator.TempJob);
        try
        {
            var paint=new Paint{values=values,shift=1};
            paint.RunBatch(17);
            for(int i=0;i<17;i++) Check(values[i]==i+1,"range");
            paint.shift=5;
            paint.ScheduleByRef(17,4).Complete();
            for(int i=0;i<17;i++) Check(values[i]==2*i+6,"single");
            paint.shift=-7;
            paint.ScheduleParallel(17,3).Complete();
            for(int i=0;i<17;i++) Check(values[i]==3*i-1,"parallel");

            var keep=new Keep{modulus=2,remainder=0};
            keep.RunAppend(list,17);
            Check(list.Length==9,"append length");
            for(int i=0;i<9;i++) Check(list[i]==i*2,"append");
            keep.modulus=4;
            keep.remainder=2;
            keep.RunFilterByRef(list);
            Check(list.Length==4,"filter length");
            for(int i=0;i<4;i++) Check(list[i]==i*4+2,"filter");

            keep.remainder=0;
            keep.ScheduleAppendByRef(list,13).Complete();
            for(int i=0;i<4;i++) Check(list[i+4]==i*4,"append scheduled");
            Check(list.Length==8,"append to existing");
            keep.ScheduleFilter(list).Complete();
            Check(list.Length==4,"filter scheduled");
            for(int i=0;i<4;i++) Check(list[i]==i*4,"scheduled result");

            list.Clear();
            var job=new Map{data=list.AsDeferredJobArray()};
            var written=keep.ScheduleAppend(list,13);
            job.Schedule(list,3,written).Complete();
            Check(list.Length==4,"deferred length");
            for(int i=0;i<4;i++) Check(list[i]==12*i+5,"dependent job");
        }
        finally
        {
            list.Dispose();
            values.Dispose();
        }
        complete=true;
    }
}
