#define UNITY_ASSERTIONS
#pragma warning disable CS0618
using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Assertions;
using UnityEngine.Assertions.Comparers;
using UnityEngine.Assertions.Must;
using UnityEngine.Pool;
using Object=UnityEngine.Object;

// Exercise the installed engine's assertions, log filtering and dispatch
// through an ordinary game-owned handler. Preserve the default logger.
public sealed class FlareTrial : MonoBehaviour
{
    public int count, checks, stage;
    public int[] sections=new int[12];
    public float[] samples=new float[1400];
    public string failure;
    public bool complete;
    void Check(bool ok,string reason){
        checks++;
        if(!ok&&string.IsNullOrEmpty(failure))failure=reason;
    }
    void Note(int n)=>samples[count++]=n;
    void End()=>sections[stage++]=count;
    void Text(string s){
        int hash=0;
        if(s!=null)for(int i=0;i<s.Length;i++)hash=(hash*31+s[i])%65521;
        Note(s==null?-1:s.Length);Note(hash);
    }

    sealed class Pair : IEqualityComparer<int>
    {
        public int calls;
        public bool Equals(int a,int b){calls++;return (a>>1)==(b>>1);}
        public int GetHashCode(int n)=>n>>1;
    }
    sealed class Sink : ILogHandler
    {
        public int messages,exceptions;
        public FlareTrial owner;
        public void LogFormat(LogType type,Object context,string format,params object[] args){
            messages++;
            owner.Note((int)type);owner.Note(context==owner?1:0);
            owner.Text(string.Format(format,args));
        }
        public void LogException(Exception error,Object context){
            exceptions++;
            owner.Note((int)LogType.Exception);owner.Note(context==owner?1:0);owner.Text(error.Message);
        }
    }
    sealed class Counter{public int value; public Counter(){}}

    void Refused(Action action,string marker){
        try{action();}
        catch(AssertionException e){
            Exception general=e;
            Check(general.Message==e.Message&&e.Message.Contains(marker),marker);
            Text(general.Message);return;
        }
        Check(false,"assertion skipped "+marker);Text(null);
    }

    void Contracts()
    {
        Assert.IsTrue(true);Assert.IsTrue(true,"true");
        Assert.IsFalse(false);Assert.IsFalse(false,"false");
        Assert.IsNull<string>(null);Assert.IsNull<string>(null,"missing");
        Assert.IsNotNull("test");Assert.IsNotNull("test","present");
        Assert.IsNotNull((Object)this,"scene");Assert.IsNull((Object)null,"empty");
        Assert.AreEqual((Object)this,(Object)this,"same object");
        Assert.AreNotEqual((Object)this,null,"existing object");
        var pair=new Pair();
        Assert.AreEqual(10,11,"pair",pair);
        Assert.AreNotEqual(10,12,"even",pair);
        Assert.AreEqual("text","text");Assert.AreEqual("text","text","expected");
        Assert.AreNotEqual("text","next");Assert.AreNotEqual("text","next","unexpected");
        Check(pair.calls==2,"comparer");Note(pair.calls);

        // Check the public signed and unsigned integer overloads, including
        // values above the exact range of a JavaScript number.
        {
            sbyte a=-70,b=8;
            Assert.AreEqual(a,a);Assert.AreEqual(a,a,"same");
            Assert.AreNotEqual(a,b);Assert.AreNotEqual(a,b,"different");
            Refused(()=>Assert.AreEqual(a,b,"sbyte"),"sbyte");
        }
        {
            byte a=254,b=253;
            Assert.AreEqual(a,a);Assert.AreEqual(a,a,"same");
            Assert.AreNotEqual(a,b);Assert.AreNotEqual(a,b,"different");
            Refused(()=>Assert.AreEqual(a,b,"byte"),"byte");
        }
        {
            short a=-30200,b=30000;
            Assert.AreEqual(a,a);Assert.AreEqual(a,a,"same");
            Assert.AreNotEqual(a,b);Assert.AreNotEqual(a,b,"different");
            Refused(()=>Assert.AreEqual(a,b,"short"),"short");
        }
        {
            ushort a=65535,b=123;
            Assert.AreEqual(a,a);Assert.AreEqual(a,a,"same");
            Assert.AreNotEqual(a,b);Assert.AreNotEqual(a,b,"different");
            Refused(()=>Assert.AreEqual(a,b,"ushort"),"ushort");
        }
        {
            int a=int.MinValue,b=99;
            Assert.AreEqual(a,a);Assert.AreEqual(a,a,"same");
            Assert.AreNotEqual(a,b);Assert.AreNotEqual(a,b,"different");
            Refused(()=>Assert.AreEqual(a,b,"int"),"int");
        }
        {
            uint a=uint.MaxValue,b=8u;
            Assert.AreEqual(a,a);Assert.AreEqual(a,a,"same");
            Assert.AreNotEqual(a,b);Assert.AreNotEqual(a,b,"different");
            Refused(()=>Assert.AreEqual(a,b,"uint"),"uint");
        }
        {
            long a=long.MinValue,b=long.MinValue+1;
            Assert.AreEqual(a,a);Assert.AreEqual(a,a,"same");
            Assert.AreNotEqual(a,b);Assert.AreNotEqual(a,b,"different");
            Refused(()=>Assert.AreEqual(a,b,"long"),"long");
        }
        {
            ulong a=ulong.MaxValue,b=ulong.MaxValue-1;
            Assert.AreEqual(a,a);Assert.AreEqual(a,a,"same");
            Assert.AreNotEqual(a,b);Assert.AreNotEqual(a,b,"different");
            Refused(()=>Assert.AreEqual(a,b,"ulong"),"ulong");
        }
        Refused(()=>Assert.IsTrue(false,"true failed"),"true failed");
        Refused(()=>Assert.IsFalse(true,"false failed"),"false failed");
        Refused(()=>Assert.IsNotNull<string>(null,"empty string"),"empty string");
        Refused(()=>Assert.IsNull(this,"still alive"),"still alive");
        Refused(()=>Assert.AreNotEqual(10,11,"same pair",pair),"same pair");
        Check(pair.calls==3,"failed compare");Note(pair.calls);
        End();
    }

    void Numbers()
    {
        Assert.AreApproximatelyEqual(1,1);
        Assert.AreApproximatelyEqual(1,1,"same");
        Assert.AreApproximatelyEqual(1,1.25f,.25f);
        Assert.AreApproximatelyEqual(1,1.125f,.25f,"inside");
        Assert.AreNotApproximatelyEqual(2,3);
        Assert.AreNotApproximatelyEqual(2,3,"different");
        Assert.AreNotApproximatelyEqual(1,1.5f,.125f);
        Assert.AreNotApproximatelyEqual(1,1.5f,.25f,"outside");
        Refused(()=>Assert.AreApproximatelyEqual(0,1,.25f,"far"),"far");
        Refused(()=>Assert.AreNotApproximatelyEqual(1,1,.25f,"close"),"close");
        var exact=new FloatComparer(0f);
        var defaults=new FloatComparer();
        var relative=new FloatComparer(.125f,true);
        var standard=new FloatComparer(true);
        foreach(var delta in new[]{0f,1e-7f,1e-5f,.25f,.5f,2f,4f}){
            Note(exact.Equals(8,8+delta)?1:0);Note(defaults.Equals(8,8+delta)?1:0);
            Note(relative.Equals(8,8+delta)?1:0);Note(standard.Equals(8,8+delta)?1:0);
            Note(FloatComparer.AreEqual(8,8+delta,.125f)?1:0);
            Note(FloatComparer.AreEqualRelative(8,8+delta,.125f)?1:0);
        }
        Check(relative.Equals(8,8.5f)&&!exact.Equals(8,8.5f),"relative compare");
        true.MustBeTrue();true.MustBeTrue("set");false.MustBeFalse();false.MustBeFalse("clear");
        string absent=null;
        absent.MustBeNull();absent.MustBeNull("empty");"a".MustNotBeNull();"a".MustNotBeNull("present");
        "a".MustBeEqual("a");"a".MustBeEqual("a","match");
        "a".MustNotBeEqual("b");"a".MustNotBeEqual("b","different");
        1f.MustBeApproximatelyEqual(1f);1f.MustBeApproximatelyEqual(1f,"same");
        1f.MustBeApproximatelyEqual(1.1f,.25f);1f.MustBeApproximatelyEqual(1.1f,.25f,"near");
        1f.MustNotBeApproximatelyEqual(2f);1f.MustNotBeApproximatelyEqual(2f,"different");
        1f.MustNotBeApproximatelyEqual(2f,.25f);1f.MustNotBeApproximatelyEqual(2f,.25f,"far");
        End();
    }

    void LocalLogger()
    {
        var sink=new Sink{owner=this};
        ILogger logger=new Logger(sink);
        foreach(var filter in new[]{LogType.Error,LogType.Assert,LogType.Warning,LogType.Log,LogType.Exception}){
            logger.filterLogType=filter;
            foreach(var kind in new[]{LogType.Error,LogType.Assert,LogType.Warning,LogType.Log,LogType.Exception}){
                bool allowed=logger.IsLogTypeAllowed(kind);
                Note(allowed?1:0);
                int prior=sink.messages;
                logger.Log(kind,"round",17,this);
                Check(sink.messages==prior+(allowed?1:0),"logger filter");
            }
        }
        logger.filterLogType=LogType.Log;
        logger.logEnabled=false;
        logger.LogError("disabled","unexpected");
        logger.LogException(new Exception("disabled"));
        Check(sink.exceptions==0&&!logger.logEnabled,"mute logger");
        logger.logEnabled=true;
        logger.Log("first");logger.Log("tag","second");logger.Log("tag",3,this);
        logger.Log(LogType.Log,4);logger.Log(LogType.Warning,5,this);
        logger.Log(LogType.Error,"tag","sixth");
        logger.LogWarning("tag",7);logger.LogWarning("tag",8,this);
        logger.LogError("tag",9);logger.LogError("tag",10,this);
        logger.LogFormat(LogType.Warning,"id {0:D4}",11);
        logger.LogFormat(LogType.Log,this,"{0} + {1}",12,13);
        logger.LogException(new Exception("handled"));
        logger.LogException(new InvalidOperationException("caught"),this);
        Check(sink.exceptions==2&&sink.messages>12,"exceptions");
        Note(sink.messages);Note(sink.exceptions);
        End();
    }

    static void BeforeGetter()=>Debug.Log("before getter in call graph");
    void SharedLogger()
    {
        var sink=new Sink{owner=this};
        var logger=Debug.unityLogger;
        var prior=logger.logHandler;
        var filter=logger.filterLogType;
        bool enabled=logger.logEnabled;
        try{
            logger.logHandler=sink;logger.logEnabled=true;logger.filterLogType=LogType.Log;
            BeforeGetter();
            Check(ReferenceEquals(logger,Debug.unityLogger)&&ReferenceEquals(sink,logger.logHandler),"shared handler");
            Debug.Log(null,this);
            Debug.LogFormat("score {0}",47);
            Debug.LogFormat(this,"level {0:D2}",8);
            Debug.LogFormat(LogType.Warning,LogOption.NoStacktrace,this,"wave {0}",2);
            Debug.LogWarning("warning");Debug.LogWarning("warning",this);
            Debug.LogWarningFormat("warn {0}",11);Debug.LogWarningFormat(this,"warn {0}",13);
            Debug.LogError("error");Debug.LogError("error",this);
            Debug.LogErrorFormat("error {0}",18);Debug.LogErrorFormat(this,"error {0}",19);
            Debug.LogAssertion("assert");Debug.LogAssertion("assert",this);
            Debug.LogAssertionFormat("code {0}",21);Debug.LogAssertionFormat(this,"code {0}",22);
            Debug.LogException(new Exception("recovered"));Debug.LogException(new Exception("handled"),this);
            Debug.Assert(true,"skipped");
            Debug.Assert(false,"reason");Debug.Assert(false,"reason",this);
            Debug.AssertFormat(false,"code {0}",25);Debug.AssertFormat(false,this,"code {0}",26);
            bool previous=Assert.raiseExceptions;
            try{
                Assert.raiseExceptions=false;
                Assert.IsFalse(true,"route to handler");
            }finally{Assert.raiseExceptions=previous;}
            int n=sink.messages;
            logger.filterLogType=LogType.Error;
            Debug.Log("filtered");Debug.LogWarning("filtered",this);
            Check(sink.messages==n&&sink.exceptions==2,"filtered output");
            Note(sink.messages);Note(sink.exceptions);
        }finally{
            logger.logHandler=prior;
            logger.logEnabled=enabled;
            logger.filterLogType=filter;
        }
        End();
    }

    void Reuse()
    {
        var first=UnsafeGenericPool<Counter>.Get();
        first.value=721;
        UnsafeGenericPool<Counter>.Release(first);
        using(UnsafeGenericPool<Counter>.Get(out var second)){
            Check(ReferenceEquals(first,second),"pooled identity");Note(second.value);
        }
        using(GenericPool<Counter>.Get(out var plain)){
            Check(!ReferenceEquals(first,plain),"separate pools");Note(plain.value);
        }
        End();
    }

    void Start()
    {
        bool prior=Assert.raiseExceptions;
        try{
            Assert.raiseExceptions=true;
            Contracts();Numbers();LocalLogger();SharedLogger();Reuse();
        }catch(Exception e){failure=e.GetType().Name+" "+e.Message;}
        finally{Assert.raiseExceptions=prior;}
        complete=string.IsNullOrEmpty(failure);
    }
}
