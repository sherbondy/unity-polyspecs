using System;
using UnityEngine;
using System.Collections.Generic;
using UnityEngine.SubsystemsImplementation;
using UnityEngine.SubsystemsImplementation.Extensions;

// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class SwitchboardTrial : MonoBehaviour
{
    public abstract class Channel : SubsystemWithProvider<Feed, Installation, Supply> {}
    public class Feed : Channel
    {
        public int created;
        public Supply Source => provider;
        protected override void OnCreate()
        {
            created++;
            provider.notified++;
        }
    }

    public sealed class Auxiliary : Feed {}
    public abstract class Source : SubsystemProvider<Feed> {}
    public abstract class Supply : Source
    {
        public int initialized, notified, started, stopped, disposed;
        protected override bool TryInitialize(){initialized++;return true;}
        public override void Start(){started++;}
        public override void Stop(){stopped++;}
        public override void Destroy(){disposed++;}
    }

    public sealed class Driver : Supply {}
    public sealed class Offline : Supply
    {
        protected override bool TryInitialize()=>false;
    }

    public abstract class Registration : SubsystemDescriptorWithProvider<Feed,Supply> {}
    public sealed class Installation : Registration
    {
        public Installation(string key,Type factory,Type service=null)
        {
            id=key;providerType=factory;subsystemTypeOverride=service;
        }
    }

    readonly List<Installation> plugs=new List<Installation>();
    readonly List<Feed> items=new List<Feed>();
    readonly List<Auxiliary> extras=new List<Auxiliary>();
    readonly List<ISubsystemDescriptor> all=new List<ISubsystemDescriptor>();
    readonly List<ISubsystem> active=new List<ISubsystem>();
    Installation local,remote,reject;
    Feed one,two;
    Supply original;
    ISubsystem other;

    void Start()
    {
        local=new Installation("local",typeof(Driver));
        remote=new Installation("remote",typeof(Driver),typeof(Auxiliary));
        reject=new Installation("offline",typeof(Offline));
        SubsystemDescriptorStore.RegisterDescriptor(local);
        SubsystemDescriptorStore.RegisterDescriptor(remote);
        SubsystemDescriptorStore.RegisterDescriptor(reject);
    }

    void Record(Feed item)
    {
        Note(item!=null);
        if(item==null)return;
        var link=item.Source;
        Note(item is Auxiliary); Note(item.running); Note(link.running);
        Note(item.created); Note(link.initialized); Note(link.notified);
        Note(link.started); Note(link.stopped); Note(link.disposed);
        Check(item.running==link.running,"lifecycle agreement");
        Check(ReferenceEquals(item.GetProvider(),link),"provider identity");
        Check(item.created==1&&link.initialized==1&&link.notified==1,"one initialization");
    }

    void Query()
    {
        SubsystemManager.GetSubsystemDescriptors(plugs);
        Check(plugs.Count==3&&plugs.Contains(local)&&plugs.Contains(remote)&&plugs.Contains(reject),"descriptor filter");
        SubsystemManager.GetSubsystemDescriptors(all);
        Check(all.Contains(local)&&all.Contains(remote)&&all.Contains(reject),"base descriptor");
        SubsystemManager.GetSubsystems(items);
        SubsystemManager.GetSubsystems(extras);
        SubsystemManager.GetSubsystems(active);
        Note(items.Count); Note(extras.Count);
        Note(items.Contains(one)); Note(items.Contains(two));
        Note(active.Contains(one)); Note(active.Contains(two));
        Check(items.Count<=2&&extras.Count<=1,"typed discovery");
        Check(items.Contains(one)==active.Contains(one)&&items.Contains(two)==active.Contains(two),"discovery agrees");
        Record(one); Record(two);
    }

    public int count, stage, checks;
    public int[] sections = new int[12];
    public float[] samples = new float[433];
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
    void Note(Vector3 p) { Note(p.x); Note(p.y); Note(p.z); }
    void Note(Quaternion q) { Note(q.x); Note(q.y); Note(q.z); Note(q.w); }
    void End() => sections[stage++] = count;

    void Update()
    {
        if(complete)return;
        switch(stage)
        {
            case 0:
                Check(local.id=="local"&&((ISubsystemDescriptor)remote).id=="remote","keys");
                Check(reject.Create()==null,"provider rejected startup");
                break;
            case 1:
                one=local.Create();
                original=one.Source;
                Check(!one.running&&one.subsystemDescriptor==local,"ordinary instance");
                Check(local.Create()==one,"same descriptor");
                break;
            case 2:
                other=((ISubsystemDescriptor)remote).Create();
                two=(Feed)other;
                Check(two is Auxiliary&&two.Source is Driver&&other==remote.Create(),"type override");
                Check(one.Source!=two.Source,"distinct providers");
                break;
            case 3:
                one.Start();one.Start();
                other.Start();other.Start();
                Check(original.started==1&&two.Source.started==1&&other.running,"idempotent start");
                break;
            case 4:
                other.Stop();other.Stop();
                Check(two.Source.stopped==1&&one.running&&!other.running,"independent stop");
                break;
            case 5:
                var proxy=local.CreateProxy();
                Check(proxy.provider is Driver&&!proxy.running&&proxy.provider!=one.Source,"independent proxy");
                proxy.running=true;
                Check(proxy.running&&proxy.provider.running,"proxy on");
                proxy.running=false;
                Check(!proxy.running&&!proxy.provider.running,"proxy off");
                proxy.provider.Destroy();
                break;
            case 6:
                one.Destroy();one.Destroy();
                Check(original.stopped==1&&original.disposed==1,"one destroy");
                break;
            case 7:
                bool refused=false;
                try{one.Start();}catch(ArgumentNullException){refused=true;}
                Check(refused,"prevent reuse");
                break;
            case 8:
                one=local.Create();
                Check(one.Source!=original&&one.subsystemDescriptor==local,"fresh instance");
                one.Start();other.Start();
                break;
            case 9:
                int rejected=0;
                foreach(var invalid in new[]{new Installation("bad",null),new Installation("bad",typeof(string)),
                    new Installation("bad",typeof(Driver),typeof(Driver))})
                    try{SubsystemDescriptorStore.RegisterDescriptor(invalid);}
                    catch(InvalidOperationException){rejected++;}
                Check(rejected==3,"invalid registration");
                Note(rejected);
                break;
            case 10:
                other.Destroy();
                Check(!other.running&&two.Source.disposed==1&&two.Source.stopped==2,"interface destroy");
                break;
            case 11:
                one.Destroy();
                break;
        }
        Query();
        if(stage==11){
            Check(items.Count==0&&extras.Count==0,"empty inventory");
            complete=true;
        }
        End();
    }
}
