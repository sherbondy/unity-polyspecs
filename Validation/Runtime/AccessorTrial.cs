using UnityEngine.Audio;
using Unity.Localization;
using UnityEngine.UIElements;
using System.IO;
using System.IO.Compression;
using CompressionLevel=System.IO.Compression.CompressionLevel;
using System;
using System.Reflection;
using System.Collections.Generic;
using UnityEngine;

public sealed class AccessorTrial : MonoBehaviour
{
    public bool complete;
    [NonSerialized] public string failure;
    public float[] samples=new float[8192];
    public int checks,count,phase;
    public int[] phaseChecks=new int[96],phaseValues=new int[96];
    void Expect(bool ok){
        if(!ok)throw new Exception("accessor check "+checks);
        checks++;
    }
    void Record(float value){samples[count++]=value;}
    void Text(string value){
        Record(value==null?-1:value.Length);
        if(value!=null)for(int i=0;i<value.Length;i++)Record(value[i]);
    }
    Awaitable<ResourceTable> pendingLocale,canceledLocale;
    Awaitable<string> pendingHeading;
    Awaitable startup;
    int started;
    void languageInitialized(){
        started++;
        Record(pendingLocale.GetAwaiter().IsCompleted?1:0);
        Record(LocalizationSettings.Instance.IsInitialized?1:0);
    }
    void QueuedLanguage(){
        var config=LocalizationSettings.Instance;
        Expect(config.DeferInitialization&&!config.IsInitialized);
        LocalizationSettings.InitializationCompleted+=languageInitialized;
        using var source=new System.Threading.CancellationTokenSource();
        pendingLocale=config.Database.GetTableAsync("Workshop",config.ProjectLocale,default);
        canceledLocale=config.Database.GetTableAsync("Workshop",config.ProjectLocale,source.Token);
        pendingHeading=heading.GetLocalizedStringAsync();
        Record(pendingLocale.GetAwaiter().IsCompleted?1:0);
        Record(canceledLocale.GetAwaiter().IsCompleted?1:0);
        Record(pendingHeading.GetAwaiter().IsCompleted?1:0);
        source.Cancel();
        Record(canceledLocale.GetAwaiter().IsCompleted?1:0);
        Record(pendingLocale.GetAwaiter().IsCompleted?1:0);
    }
    void StartLanguage(){
        Record(canceledLocale.GetAwaiter().IsCompleted?1:0);
        Record(pendingLocale.GetAwaiter().IsCompleted?1:0);
        try{canceledLocale.GetAwaiter().GetResult();Record(-1);}
        catch(OperationCanceledException){Record(1);}
        startup=LocalizationSettings.InitializeAsync();
        Record(startup.GetAwaiter().IsCompleted?1:0);
    }
    void ReadLanguage(){
        startup.GetAwaiter().GetResult();
        var tab=pendingLocale.GetAwaiter().GetResult();
        var title=pendingHeading.GetAwaiter().GetResult();
        Text(title);Record(started);
        Expect(tab==LocalizationSettings.ResourceDatabase.GetTable("Workshop",LocalizationSettings.Instance.ProjectLocale));
        Expect(title=="Maps"&&started==1);
        LocalizationSettings.InitializeAsync().GetAwaiter().GetResult();
        Expect(started==1);
        LocalizationSettings.InitializationCompleted-=languageInitialized;
    }
    class Meter
    {
        public static int total { get; private set; }
        public virtual int Score { get; set; }
        public string Label { get; private set; }="Start";
        internal int Age=>10;
        public int this[int i] { get=>Score+i; set=>Score=value-i; }
        public string this[string k]=>k+Label;
        public int Trouble=>throw new InvalidOperationException("raised");
        public void First(int amount){Score+=amount;total=total*10+1;}
        public void Second(int amount){Score-=amount;total=total*10+2;}
    }
    sealed class Bonus : Meter
    {
        int raw;
        public override int Score { get=>raw+3; set=>raw=value*2; }
    }

    void Properties(){
        var m=new Meter();
        var t=typeof(Meter);
        const BindingFlags all=BindingFlags.Instance|BindingFlags.Static|BindingFlags.NonPublic|BindingFlags.Public;
        var score=t.GetProperty("sCoRe",all|BindingFlags.IgnoreCase);
        Expect(score.CanRead&&score.CanWrite&&score.PropertyType==typeof(int)&&score.DeclaringType==t);
        Expect(score==t.GetProperty("Score")&&score==t.GetProperty("Score",typeof(int)));
        Expect(t.GetProperty("Score",typeof(string))==null&&t.GetProperty("Age")==null);
        Record((int)score.Attributes);Record((int)score.MemberType);
        for(int i=0;i<12;i++){
            score.SetValue(m,i*2);
            Record((int)score.GetValue(m));
            Expect(m.Score==i*2);
        }
        var bonus=new Bonus();
        score.SetValue(bonus,7);
        Expect((int)score.GetValue(bonus)==17&&bonus.Score==17);
        var reflected=typeof(Bonus).GetProperty("Label");
        Expect(reflected.ReflectedType==typeof(Bonus)&&reflected.DeclaringType==t);
        var label=t.GetProperty("Label");
        Expect(label.GetSetMethod()==null&&label.GetSetMethod(true)!=null);
        Expect(label.GetMethod!=null&&label.SetMethod!=null);
        Record(label.GetAccessors().Length);Record(label.GetAccessors(true).Length);
        label.SetValue(m,"Locked");
        Expect((string)label.GetValue(m)=="Locked");
        var getter=score.GetGetMethod();var setter=score.GetSetMethod();
        setter.Invoke(m,new object[]{85});
        Record((int)getter.Invoke(m,null));
        Expect(getter.ReturnType==typeof(int));
        var shared=t.GetProperty("total",all);
        shared.SetValue(null,31);
        Record((int)shared.GetValue(null));
        Record((int)t.GetProperty("Age",all).GetValue(m));
        Record(t.GetProperties().Length);
        Record(t.GetProperties(all).Length);
        Record(typeof(Bonus).GetProperties(BindingFlags.DeclaredOnly|all).Length);
        bool ambiguous=false;
        try{t.GetProperty("Item");}catch(AmbiguousMatchException){ambiguous=true;}
        Expect(ambiguous);
        var item=t.GetProperty("Item",new Type[]{typeof(int)});
        item.SetValue(m,72,new object[]{6});
        Record(m.Score);Record((int)item.GetValue(m,new object[]{3}));
        var text=t.GetProperty("Item",typeof(string),new Type[]{typeof(string)});
        Expect((string)text.GetValue(m,new object[]{"Key:"})=="Key:Locked");
        bool caught=false;
        try{t.GetProperty("Trouble").GetValue(m);}
        catch(TargetInvocationException e){caught=e.InnerException is InvalidOperationException;}
        Expect(caught);
    }

    void Listeners(){
        var x=new Meter();var y=new Meter();
        Action<int> a=x.First,b=x.Second,c=y.First,d=x.First;
        Expect(a==d&&a!=b&&a!=c&&a!=null);
        Action<int> combined=a+b+a;
        Action<int> other=d+b+d;
        Expect(combined==other&&combined!=d);
        Expect(combined.Target==null&&a.Target==x);
        Record(combined.GetInvocationList().Length);
        var chain=(Action<int>)Delegate.Combine(new Delegate[]{a,a,b,b,c});
        Record(chain.GetInvocationList().Length);
        chain(2);Record(x.Score);Record(y.Score);
        var left=(Action<int>)Delegate.RemoveAll(chain,a+b);
        Expect(!object.ReferenceEquals(left,c)&&left.GetInvocationList().Length==1);
        Expect(object.ReferenceEquals(left.GetInvocationList()[0],c));
        left(7);Record(y.Score);Record(x.Score);
        combined-=d;
        Expect(combined==a+b);
        combined(10);Record(x.Score);
        var f=Delegate.Remove(combined,c);
        Expect(ReferenceEquals(f,combined));
        var list=combined.GetInvocationList();
        list[0]=b;
        Expect(ReferenceEquals(a.Target,x)&&combined==a+b);
        var head=(Action<int>)Delegate.Combine(null,a);
        Expect(head==a&&Delegate.Remove(head,a)==null);
    }
    public UnityEngine.UIElements.VisualTreeAsset asset;
    Test.Panel.Dial basic;
    Test.Panel.Level level;
    Test.Panel.Chip chip;
    void Templates(){
        var root=asset.Instantiate();
        basic=root.Q<Test.Panel.Dial>("default");
        level=root.Q<Test.Panel.Level>("level");
        chip=root.Q<Test.Panel.Chip>("chip");
        Expect(basic!=null&&level!=null&&chip!=null);
        Record(basic.initialized);Record(basic.assigned);Record(basic.number);
        Record(level.initialized);Record(level.assigned);Record(level.prefixSet);
        Text(basic.readout.text);Text(level.readout.text);Text(chip.text);
        Expect(basic.assigned==0&&basic.number==4&&basic.initialized==1);
        Expect(level.assigned==1&&level.prefixSet==1&&level.number==19);
        Expect(level.initialized==1&&level.prefix=="Stage "&&level.readout.text=="Stage 19");
        Expect(basic.readout.text=="4"&&chip.text=="Switch"&&chip.active);
        Expect(level.ClassListContains("meter"));
        Expect(level.Q<Label>("counter")==level.readout);
        Expect(level.Q<Button>("plus")==level.button);
        Expect(level.Q<Button>("chip")==chip&&level.Q<Label>("bonus").text=="Extra");
        Expect(root.Q<Test.Panel.Dial>("level")==level&&root.Q<Test.Panel.Level>("default")==null);
        Record(basic.childCount);Record(level.childCount);
        Expect(basic.childCount==2&&level.childCount==4);
        Expect(level[0]==level.readout&&level[1]==level.button&&level[3]==chip);
        var other=root.Q<Test.Panel.Level>("second");
        Expect(other.number==0&&other.assigned==1&&other.readout.text=="Zone 0");
    }
    void Cloning(){
        var tree=new VisualElement();
        asset.CloneTree(tree);
        var next=tree.Q<Test.Panel.Level>("level");
        Expect(next!=level&&next.button!=level.button&&next.readout!=level.readout);
        Expect(next.number==19&&next.assigned==1&&next.prefixSet==1);
        next.number=32;
        Text(next.readout.text);
        Expect(level.number==19&&level.assigned==1&&level.readout.text=="Stage 19");
        Expect(next.assigned==2&&next.readout.text=="Stage 32");
        level.number++;
        Expect(level.readout.text=="Stage 20"&&level.assigned==2&&basic.number==4);
        Expect(next.Q<Test.Panel.Chip>()!=chip&&chip.active);
    }
    public UIDocument doc;
    int bubbles;
    void Submit(Button button){
        using(var evt=NavigationSubmitEvent.GetPooled()){
            Record(evt.bubbles?1:0);Record(evt.tricklesDown?1:0);
            evt.target=button;
            button.SendEvent(evt);
            Record(evt.target==button?1:0);Record(evt.currentTarget==null?1:0);
            Record(evt.isPropagationStopped?1:0);
            Record((int)evt.propagationPhase);
        }
    }
    void Attached(){
        var root=doc.rootVisualElement;
        var one=root.Q<Test.Panel.Level>("level");
        var two=root.Q<Test.Panel.Chip>("chip");
        Record(one.live);Record(level.live);
        Expect(one!=level&&one.readout!=level.readout&&one.number==19);
        root.RegisterCallback<NavigationSubmitEvent>(evt=>{
            bubbles++;Record((int)evt.propagationPhase);Record(evt.dispatch?1:0);
            Record(evt.target==one.button?1:evt.target==two?2:0);
            Record(evt.currentTarget==root?1:0);
        },TrickleDown.TrickleDown);
        root.RegisterCallback<NavigationSubmitEvent>(evt=>bubbles+=10);
        two.RegisterCallback<NavigationSubmitEvent>(evt=>Record((int)evt.propagationPhase));
        Submit(one.button);Submit(two);
        Record(bubbles);Record(one.number);Record(two.toggles);Record(two.active?1:0);
        Expect(one.number==20&&one.assigned==2&&one.readout.text=="Stage 20");
        Expect(two.toggles==1&&!two.active&&chip.active);
        Expect(level.number==20);
        var attach=root.Q<Test.Panel.Dial>("default");
        Record(attach.live);
        attach.RemoveFromHierarchy();
        Record(attach.live);root.Add(attach);Record(attach.live);
    }
    void Posted(){
        var root=doc.rootVisualElement;
        var one=root.Q<Test.Panel.Level>("level");
        var two=one.Q<Test.Panel.Chip>("chip");
        int count=0;
        one.RegisterCallback<ChangeEvent<int>>(evt=>{
            count+=evt.newValue-evt.previousValue;
            Record((int)evt.propagationPhase);Record(evt.target==two?1:0);
            Record(evt.currentTarget==one?1:0);
        });
        one.RegisterCallback<ChangeEvent<string>>(evt=>count+=100);
        using(var evt=ChangeEvent<int>.GetPooled(2,5)){
            evt.target=two;
            root.SendEvent(evt);
            Record(count);
            Record(evt.target==two?1:0);
        }
        Record(one.live);Record(two.toggles);Record(bubbles);
        Expect(count==3);
    }
    void Overrides(){
        var root=doc.rootVisualElement;
        var a=root.Q<VisualElement>("left").Q<Test.Panel.Level>("needle");
        var b=root.Q<VisualElement>("right").Q<Test.Panel.Level>("needle");
        var c=root.Q<VisualElement>("board").Q<Test.Panel.Level>("needle");
        Expect(a!=b&&b!=c&&c!=a);
        foreach(var e in new[]{a,b,c}){
            Record(e.live);Record(e.assigned);Record(e.prefixSet);Record(e.number);Text(e.readout.text);
        }
        Expect(a.readout.text=="Left 17"&&b.readout.text=="Right 0");
        var copy=asset.Instantiate().Q<VisualElement>("board").Q<Test.Panel.Level>("needle");
        Expect(c.readout.text==copy.readout.text&&copy!=c);
    }
    VisualElement port;
    Label pinned;
    void Components(){
        port=doc.rootVisualElement.Q<VisualElement>("port");
        Expect(port.HasComponent<Test.Panel.Counter>());
        ref var c=ref port.GetComponent<Test.Panel.Counter>();
        Record(c.added);Record(c.count);Record(c.changed);Text(c.text.text);
        Expect(c.text==port.Q<Label>("badge"));
        Expect(c.count==7&&c.added==1&&c.changed==1&&c.text.text=="7");
        pinned=c.text;
        Test.Panel.Counter.SetCount(ref c,port,21);
        port.MarkComponentDirty<Test.Panel.Counter>();
        port.MarkComponentDirty<Test.Panel.Counter>();
        Record(c.changed);
        Expect(c.count==21&&c.changed==1);
    }
    void ComponentEdits(){
        ref var c=ref port.GetOrAddComponent<Test.Panel.Counter>();
        Record(c.added);Record(c.count);Record(c.changed);Text(c.text.text);
        Expect(c.added==1&&c.text==pinned&&c.changed==2&&c.text.text=="21");
        Test.Panel.Counter.SetCount(ref c,port,21);
    }
    void ReplaceComponent(){
        Expect(port.GetComponent<Test.Panel.Counter>().changed==2);
        port.RemoveComponent<Test.Panel.Counter>();
        Expect(!port.HasComponent<Test.Panel.Counter>()&&pinned.parent==null);
        Expect(!port.TryRemoveComponent<Test.Panel.Counter>());
        var original=new Test.Panel.Counter{count=8};
        port.AddComponent(original);
        ref var c=ref port.GetComponent<Test.Panel.Counter>();
        Record(c.added);Record(c.changed);Record(c.count);
        Expect(c.count==8&&c.added==1&&c.text!=pinned);
        Expect(original.added==0&&original.text==null);
        bool duplicate=false;
        try{port.AddComponent(original);}catch(InvalidOperationException){duplicate=true;}
        Expect(duplicate);
    }
    void RemoveComponent(){
        ref var c=ref port.GetComponent<Test.Panel.Counter>();
        Record(c.changed);Text(c.text.text);
        Expect(c.changed==1&&c.text.text=="8");
        Expect(port.TryRemoveComponent<Test.Panel.Counter>()&&port.childCount==0);
        bool missing=false;
        try{var a=port.GetComponent<Test.Panel.Counter>().added;Record(a);}catch(InvalidOperationException){missing=true;}
        Expect(missing);
        ref var other=ref port.GetOrAddComponent<Test.Panel.Counter>();
        Record(other.added);Record(other.count);
        Expect(other.added==1&&other.count==0);
    }
    int sent;
    void PostTo(VisualElement e){
        using(var evt=NavigationSubmitEvent.GetPooled()){
            evt.target=e;e.SendEvent(evt);
        }
    }
    void Definitions(){
        Record((int)CallbackOptions.TrickleDown);
        Record((int)CallbackOptions.Once);
        Record((int)CallbackOptions.IncludeDisabled);
        Record((int)CallbackOptions.Removable);
        var child=port.GetComponent<Test.Panel.Counter>().text;
        PostTo(child);
        ref var part=ref port.GetComponent<Test.Panel.Counter>();
        Record(part.taps);Record(part.phase);
        Expect(part.taps==1&&part.phase==(int)PropagationPhase.TrickleDown);
        Expect(port.GetOrAddComponent<Test.Panel.Tool>().value==19);
        var one=EventCallback.Create<NavigationSubmitEvent>(e=>sent+=2,CallbackOptions.Once);
        var two=EventCallback.Create<NavigationSubmitEvent,VisualElement>((evt,el)=>{
            if(el==port&&evt.target==child)sent+=4;
        });
        one.Register(port);
        two.Register(port);
        PostTo(child);
        Record(sent);Expect(sent==6);
        PostTo(child);
        Record(sent);Expect(sent==10);
        two.Unregister(port);
        PostTo(child);
        Record(sent);Record(part.taps);Expect(sent==10&&part.taps==4);
    }
    void Arguments(){
        sent=0;
        var value=EventArg.Create<int>();
        var plus=EventCallback.Create<NavigationSubmitEvent,int>((e,k)=>sent+=k,value,CallbackOptions.TrickleDown);
        var fixedValue=EventCallback.Create<NavigationSubmitEvent>(e=>sent+=8);
        var group=new EventCallbackGroup(new EventCallbackDefinition[]{plus,fixedValue});
        Expect(!group.IsRegistered(port));
        value.Register(port,3);
        group.Register(port);
        Expect(group.IsRegistered(port));
        PostTo(port);
        Record(sent);Expect(sent==11);
        group.Unregister(port);
        Expect(!group.IsRegistered(port));
        Expect(value.Unregister(port));
        Expect(!value.Unregister(port));
        PostTo(port);Record(sent);Expect(sent==11);
        var h=EventCallback.Create<NavigationSubmitEvent>(e=>sent+=16,CallbackOptions.Removable);
        h.Register(port);
        port.RegisterCallback<NavigationSubmitEvent>(e=>sent+=1,CallbackOptions.Once);
        PostTo(port);Record(sent);Expect(sent==28);
        port.UnregisterAllRemovableCallbacks();
        PostTo(port);Record(sent);Expect(sent==28);
    }
    struct Credits{
        public int raw;
        public int writes;
        public Credits(int amount,int changes){raw=amount;writes=changes;}
    }
    sealed class Amount : Unity.Properties.Property<Credits,int>{
        public Amount(){AddAttribute(new TooltipAttribute("balance"));}
        public override string Name=>"amount";
        public override bool IsReadOnly=>false;
        public override int GetValue(ref Credits c)=>c.raw/2;
        public override void SetValue(ref Credits c,int v){
            c=new Credits(v*2,c.writes+1);
        }
    }
    sealed class Edits : Unity.Properties.Property<Credits,int>{
        public override string Name=>"edits";
        public override bool IsReadOnly=>true;
        public override int GetValue(ref Credits c)=>c.writes;
        public override void SetValue(ref Credits c,int v)=>throw new NotSupportedException();
    }
    sealed class Wallet : Unity.Properties.ContainerPropertyBag<Credits>{
        public Wallet(){AddProperty(new Amount());AddProperty(new Edits());}
    }
    void Computed(){
        var wallet=new Wallet();
        Unity.Properties.PropertyBag.Register(wallet);
        var c=new Credits(42,0);
        Expect(Unity.Properties.PropertyBag.Exists<Credits>());
        Expect(Unity.Properties.PropertyBag.GetPropertyBag(typeof(Credits))==wallet);
        var path=new Unity.Properties.PropertyPath("amount");
        var count=new Unity.Properties.PropertyPath("edits");
        int v=-1;
        Expect(Unity.Properties.PropertyContainer.TryGetValue(ref c,path,out v)&&v==21);
        Record(v);
        Expect(Unity.Properties.PropertyContainer.TrySetValue(ref c,path,35));
        Record(c.writes);Record(c.raw);
        Expect(c.writes==1&&c.raw==70);
        Expect(Unity.Properties.PropertyContainer.TryGetValue(ref c,count,out v)&&v==1);
        Expect(!Unity.Properties.PropertyContainer.TryGetValue(ref c,new Unity.Properties.PropertyPath("raw"),out v));
        var p=Unity.Properties.PropertyBag.GetPropertyBag<Credits>();
        int i=0;
        foreach(var def in p.GetProperties(ref c)){
            Text(def.Name);Record(def.IsReadOnly?1:0);
            Expect(def.DeclaredValueType()==typeof(int));
            Record((int)def.GetValue(ref c));
            if(!def.IsReadOnly){
                Expect(def.HasAttribute<TooltipAttribute>());
                var tip=def.GetAttribute<TooltipAttribute>();
                Expect(tip!=null&&tip.tooltip=="balance");
                def.SetValue(ref c,(object)23);
            }
            i++;
        }
        Record(i);Record(c.writes);Record(c.raw);
        Expect(i==2&&c.writes==2&&c.raw==46);
        Expect(wallet.TryGetProperty(ref c,"amount",out var price));
        Expect((int)price.GetValue(ref c)==23);
        Expect(!wallet.TryGetProperty(ref c,"raw",out var ignored)&&ignored==null);
    }
    class SlowReader : MemoryStream{
        public int Reads;
        public SlowReader(byte[] raw):base(raw){}
        public override int Read(byte[] bytes,int offset,int count){
            Reads++;
            return base.Read(bytes,offset,Math.Min(11,count));
        }
    }
    void Unpack(bool gzip,string data){
        using var raw=new SlowReader(Convert.FromBase64String(data));
        using Stream reader=gzip?(Stream)new GZipStream(raw,CompressionMode.Decompress,true):
            new DeflateStream(raw,CompressionMode.Decompress,true);
        Expect(reader.CanRead&&!reader.CanSeek&&!reader.CanWrite);
        var buf=new byte[1031];
        buf[0]=211;buf[1030]=239;
        int at=0;
        for(int n;(n=reader.Read(buf,1,1029))>0;){
            int sum=0;
            for(int i=1;i<=n;i++,at++){
                if(buf[i]!=(((at*19)^(at>>3))&15))throw new Exception("payload differs at "+at);
                sum+=buf[i];
            }
            Record(n);Record(sum);
        }
        Record(at);
        Expect(buf[0]==211&&buf[1030]==239);
        Expect(at==13657&&raw.Reads>8&&reader.ReadByte()==-1);
        reader.Dispose();Expect(raw.CanRead);
    }
    void DynamicBlocks(){
        Unpack(true,"H4sIAAAAAAAAE+3NyQHAIAgAQRQvBKH/btNFXjsNjOiyqD7tlszl0dvwfLL9vL6H5dj9HV/tpY/W66wpdW1ohS2Vd49nG/u+1vd5qeNa6JqnVOataCvqTtG0uTTsbsl3dm/he7T0M7vw8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz//1/Eq8W+1k1AAA=");
    }
    void FixedBlocks(){
        Unpack(false,"Y2Bm4+ThZ2Ll5OJnYGXj5mFiZOHm42Vg5+bgZWJn4eRjYWfi5eBmY+Tl42ZhZOLnYGNl4OfiZGHm5+FkY2bg5eLg5mNkYefiZWRi5+DlY2bh4uRhZmPl4GdmYOXi52Fk4+HnYmVg5uNkZWPm4eRiZ+Dj5WBnYuThZmdh5OPmYGViGLV/1P5R+0ftH7V/1P5R+0ftH7V/1P5R+0ftH7V/1P5R+0ftH7V/1P5R+0ftH7V/1P5R+0ftH7V/1P5R+0ftH7V/1P5R+0ftH7V/1P5R+0ftH7V/1P5R+0ftH7V/1P5R+0ftH7V/1P5R+0ftH7V/1P5R+0ftp7f9AA==");
    }
    static byte[] Payload(int n){
        var b=new byte[n];
        uint s=412;
        for(int i=0;i<n;i++){s=unchecked(s*1664525+1013904223);b[i]=(byte)(s>>24);}
        return b;
    }
    void Compress(bool gzip){
        using var raw=new MemoryStream();
        using(Stream zip=gzip?(Stream)new GZipStream(raw,CompressionLevel.Fastest,true):
            new DeflateStream(raw,CompressionLevel.Optimal,true)){
            Expect(!zip.CanRead&&zip.CanWrite&&!zip.CanSeek);
            var source=Payload(10112);
            zip.Write(source,20,3010);
            zip.Flush();zip.Flush();
            zip.Write(source,3030,7021);
            zip.WriteByte(55);
        }
        Expect(raw.Length>9060&&raw.CanWrite);
        if(gzip){Record(raw.GetBuffer()[0]);Record(raw.GetBuffer()[1]);}
        raw.Position=0;
        using var sink=new MemoryStream();
        using(Stream unzip=gzip?(Stream)new GZipStream(raw,CompressionMode.Decompress):
            new DeflateStream(raw,CompressionMode.Decompress)){
            unzip.CopyTo(sink,383);
        }
        int total=(int)sink.Length;Record(total);
        Expect(total==10032&&!raw.CanRead);
        var expect=Payload(10112);var code=sink.ToArray();
        for(int i=0;i<total-1;i++)if(code[i]!=expect[i+20])throw new Exception("round trip at "+i);
        Record(code[0]);Record(code[103]);Record(code[total-2]);Record(code[total-1]);
        Expect(code[total-1]==55);
    }
    void Gzip(){Compress(true);}
    void Deflate(){Compress(false);}
    MemoryStream shelf;
    void CreateArchive(){
        shelf=new MemoryStream();
        using(var archive=new ZipArchive(shelf,ZipArchiveMode.Create,true)){
            var folder=archive.CreateEntry("levels/");
            var item=archive.CreateEntry("levels/start.txt",CompressionLevel.Fastest);
            item.LastWriteTime=new DateTimeOffset(2020,2,4,21,30,56,TimeSpan.Zero);
            item.ExternalAttributes=123;
            Text(item.FullName);Text(item.Name);
            using(var w=new BinaryWriter(item.Open())){w.Write("café 星");w.Write(93861);}
            var icon=archive.CreateEntry("图标.dat");
            using(var w=icon.Open()){w.WriteByte(42);w.WriteByte(60);}
        }
        Expect(shelf.Length>162);
    }
    void Entries(){
        shelf.Position=0;
        using(var archive=new ZipArchive(shelf,ZipArchiveMode.Read,true)){
            Record(archive.Entries.Count);Expect(archive.Entries.Count==3);
            long stored=0;
            foreach(var item in archive.Entries){
                stored+=item.CompressedLength;
                Record((int)item.Length);Text(item.FullName);Text(item.Name);
                Expect(item.Archive==archive);
            }
            Expect(stored>3&&archive.GetEntry("absent")==null);
            var target=archive.GetEntry("levels/start.txt");
            Record(target.ExternalAttributes);Expect(target.ExternalAttributes==123);
            Record(target.LastWriteTime.Year);Record(target.LastWriteTime.Second);
            using(var data=new BinaryReader(target.Open())){
                var value=data.ReadString();Text(value);Record(data.ReadInt32());
                Expect(value=="café 星");
            }
            using(var icon=archive.GetEntry("图标.dat").Open()){
                Expect(icon.ReadByte()==42&&icon.ReadByte()==60&&icon.ReadByte()==-1);
            }
        }
    }
    void EditArchive(){
        shelf.Position=0;
        using(var archive=new ZipArchive(shelf,ZipArchiveMode.Update,true)){
            archive.GetEntry("levels/").Delete();
            using(var image=archive.GetEntry("图标.dat").Open()){
                Expect(image.CanWrite&&image.CanSeek);image.Position=1;image.WriteByte(173);
            }
            archive.CreateEntry("next");
        }
        shelf.Position=0;
        using(var copy=new ZipArchive(shelf)){
            Expect(copy.Mode==ZipArchiveMode.Read&&copy.GetEntry("levels/")==null);
            Expect(copy.GetEntry("next").Length==0);
            using(var image=copy.GetEntry("图标.dat").Open()){
                Record(image.ReadByte());int id=image.ReadByte();Record(id);Expect(id==173);
            }
        }
        Expect(!shelf.CanRead);
    }
    VisualElement stage,shape;
    int drawn,inked,sequence,descendant,observed,visibleLetters,uvCount,indicesCount,bitmap,disabled,solidPhase;
    bool rightElement;
    float glyphTest,changed,alpha,channelW,move,normalZ;
    void Geometry(MeshGenerationContext ctx){
        ctx.AllocateTempMesh(ExtraVertexChannels.TexCoord2|ExtraVertexChannels.Normal,3,3,out UIMesh mesh);
        var v=mesh.vertices;
        var i=mesh.indices;
        var extra=mesh.uv2;
        var n=mesh.normal;
        for(int k=0;k<3;k++){
            i[k]=(ushort)k;
            v[k]=new Vertex{position=new Vector3(k==1?35:6,k==2?22:3,Vertex.nearZ),tint=new Color32(200,40,45,240)};
            extra[k]=new Vector4(1,2,k,12);
            n[k]=new Vector3(0,0,1);
        }
        ctx.DrawMesh(ref mesh,null,71);
        drawn++;
        sequence=0;
    }
    void Stamp(MeshModificationContext context){
        if(context.element!=shape)return;
        sequence=sequence*10+2;
        foreach(var d in context.draws){
            if(d.userData!=71)continue;
            rightElement=context.element==shape;
            solidPhase=10*(int)d.renderType+(int)d.phase;
            descendant=sequence;
            var a=d.vertices;
            var u=d.GetUv1(true);
            var uv=d.GetUv2(false);
            var n=d.GetNormal(false);
            var v=a[1];
            v.position.y+=7;
            a[1]=v;
            channelW=uv.Length>1?uv[1].w:-1;
            normalZ=n.Length>1?n[1].z:-1;
            disabled=d.GetUv3(false).Length;
            uvCount=u.Length;
            if(u.Length>0)u[0]=new Vector4(1,2,3,4);
            inked++;
        }
    }
    void Alter(MeshModificationContext context){
        sequence=sequence*10+1;
        foreach(var draw in context.draws){
            if(draw.userData!=71)continue;
            var v=draw.vertices[1];
            v.position.y+=8;
            var a=draw.vertices;
            a[1]=v;
            indicesCount=draw.indices.Length;
        }
    }
    void Inspect(MeshModificationContext context){
        foreach(var d in context.draws){
            if(d.userData!=71)continue;
            var v=d.vertices[d.indices[1]];
            changed=v.position.y;alpha=v.tint.a;
            var u=d.GetUv1(false);
            move=u.Length>0?u[0].w:-1;
            observed=sequence;
        }
    }
    void Titles(MeshModificationContext context){
        visibleLetters=bitmap=0;
        foreach(var d in context.draws){
            if(d.renderType!=RenderType.SdfText&&d.renderType!=RenderType.BitmapText)continue;
            bitmap++;
            var vertices=d.vertices;
            visibleLetters+=vertices.Length/4;
            for(int j=0;j<vertices.Length;j+=4){
                var start=vertices[j].position.y;
                for(int k=0;k<4;k++){
                    var v=vertices[j+k];
                    v.position.y+=3;
                    vertices[j+k]=v;
                }
                glyphTest=vertices[j].position.y-start;
            }
        }
    }
    void MeshSetup(){
        stage=new VisualElement();stage.style.width=160;stage.style.height=80;
        stage.style.position=Position.Absolute;stage.style.left=0;stage.style.top=0;
        doc.rootVisualElement.Add(stage);
        doc.panelSettings.extraVertexChannels=ExtraVertexChannels.TexCoord1|ExtraVertexChannels.TexCoord2|ExtraVertexChannels.Normal;
        shape=new VisualElement();shape.style.width=50;shape.style.height=32;
        stage.Add(shape);
        shape.generateVisualContent+=Geometry;
        stage.AddMeshModifier(Stamp,true,0);
        shape.AddMeshModifier(Inspect,false,10);
        shape.AddMeshModifier(Alter,false,-10);
        var title=new Label("LEVEL");title.style.height=32;
        stage.Add(title);
        title.AddMeshModifier(Titles);
    }
    void MeshRead(){
        Record(drawn>0?1:0);Record(inked>0?1:0);
        Record(rightElement?1:0);Record(solidPhase);
        Record(descendant);Record(observed);Record(changed);Record(alpha);
        Record(indicesCount);Record(uvCount);Record(channelW);Record(normalZ);Record(move);Record(disabled);
        Record(visibleLetters);Record(bitmap);Record(glyphTest);
        Expect(drawn>0&&inked>0&&rightElement&&solidPhase==2);
        Expect(descendant==12&&observed==12&&changed==18&&alpha==240);
        Expect(indicesCount==3&&uvCount==3&&channelW==12&&normalZ==1&&move==4&&disabled==0);
        Expect(visibleLetters==5&&bitmap==1&&Mathf.Abs(glyphTest-3)<.0001f);
        stage.RemoveMeshModifier(Stamp);
        shape.MarkDirtyRepaint();
        drawn=inked=0;
    }
    void MeshClear(){
        Record(drawn>0?1:0);Record(inked);Record(observed);Record(changed);Record(move);
        Expect(drawn>0&&inked==0&&observed==1&&changed==11&&move==-1);
        shape.ClearMeshModifiers();
        observed=drawn=0;
        shape.MarkDirtyRepaint();
    }
    void MeshFinish(){
        Record(observed);Record(drawn>0?1:0);Expect(drawn>0&&observed==0);stage.RemoveFromHierarchy();
    }
    void TableKeys(){
        var manual=new UnityEngine.GUID(0x76543210,0xfedcba98,0x01234567,0x89abcdef);
        Text(manual.ToString());Expect(!manual.Empty());
        foreach(var t in new[]{"0123456789abcdeffedcba9876543210","D5EDEF31F303452F843A8F76634CD5C1",
            "4315cdb7-c652-4e30-a651-d2555ec2eee5","19","",new string('0',32),
            "1234567890123456789012345678901z","123456789012345678901234567890123"}){
            var g=new UnityEngine.GUID(t);
            var valid=UnityEngine.GUID.TryParse(t,out var parsed);
            var written=manual;
            Expect(valid==written.ParseExact(t)&&parsed.Equals(written)&&parsed==g);
            Expect(valid==!g.Empty());
            Record(g.GetHashCode()&65535);Record(g.GetHashCode()>>16);
            Record(g.CompareTo(manual));Text(g.ToString());
        }
        Expect(new UnityEngine.GUID(manual.ToString())==manual);
    }
    sealed class Holder{
        public int total;
        public Holder(){total=10;}
    }
    void Stores(){
        var map=new System.Collections.Concurrent.ConcurrentDictionary<string,int>(3,4,StringComparer.OrdinalIgnoreCase);
        Expect(map.IsEmpty&&map.TryAdd("Ore",7)&&!map.TryAdd("ore",1));
        var keys=map.Keys;
        var values=map.Values;
        Record(map.GetOrAdd("ore",9));
        Record(map.GetOrAdd("Bolt",(k,i)=>k.Length+i,5));
        Record(map.GetOrAdd("Wire",k=>{map[k]=19;return 11;}));
        Expect(map.Count==3&&map["wire"]==19&&map.ContainsKey("BOLT"));
        Expect(keys.Count==1&&values.Count==1);
        bool again=true;
        Record(map.AddOrUpdate("Ore",k=>10,(k,p)=>{
            if(again){map[k]=20;again=false;}
            return p+15;
        }));
        Record(map.AddOrUpdate("Bolt",0,(k,p)=>p*2));
        Record(map.AddOrUpdate("Cup",(k,i)=>i+1,(k,p,i)=>p+i,8));
        Record(map.AddOrUpdate("cup",(k,i)=>i+1,(k,p,i)=>p+i,8));
        Expect(map["Ore"]==35&&map["bolt"]==18&&map["cup"]==17);
        Expect(!map.TryUpdate("Cup",0,3)&&map.TryUpdate("cup",8,17));
        Expect(map.TryRemove("Wire",out int wire)&&wire==19);
        Expect(!map.TryRemove("wire",out wire)&&wire==0);
        Expect(map.TryGetValue("cup",out int i)&&i==8);
        var copy=new System.Collections.Concurrent.ConcurrentDictionary<string,int>(map.ToArray(),StringComparer.OrdinalIgnoreCase);
        map.Clear();
        int sum=0;foreach(var pair in copy)sum+=pair.Value;
        Record(sum);Expect(map.IsEmpty&&sum==61);
        var funcs=new System.Collections.Concurrent.ConcurrentDictionary<int,Func<int,int>>();
        var f=funcs.GetOrAdd(7,n=>n*3);
        Expect(f(2)==6);
    }
    void Pooling(){
        var first=UnityEngine.Pool.GenericPool<Holder>.Get();
        Expect(first.total==10);first.total=43;
        UnityEngine.Pool.GenericPool<Holder>.Release(first);
        using(UnityEngine.Pool.GenericPool<Holder>.Get(out Holder second)){
            Record(second.total);
            Expect(ReferenceEquals(first,second)&&second.total==43);
        }
        var third=UnityEngine.Pool.GenericPool<Holder>.Get();
        Expect(ReferenceEquals(third,first));
        UnityEngine.Pool.GenericPool<Holder>.Release(third);
    }
    sealed class Reader : Unity.Properties.IPropertyBagVisitor,Unity.Properties.IPropertyVisitor{
        public int total;
        public void Visit<T>(Unity.Properties.IPropertyBag<T> bag,ref T c){
            foreach(var property in bag.GetProperties(ref c))total+=(int)property.GetValue(ref c);
        }
        public void Visit<T,V>(Unity.Properties.Property<T,V> property,ref T c){
            int amount=(int)(object)property.GetValue(ref c);
            property.SetValue(ref c,(V)(object)(amount+7));
        }
    }
    void Visit(){
        var walk=new Reader();
        var c=new Credits(20,8);
        Expect(Unity.Properties.PropertyContainer.TryAccept(walk,ref c));
        Expect(walk.total==18);
        var path=new Unity.Properties.PropertyPath("amount");
        Expect(Unity.Properties.PropertyContainer.TryAccept(walk,ref c,path,out var status));
        Record((int)status);Record(c.raw);Record(c.writes);
        Expect(c.raw==34&&c.writes==9);
        object boxed=c;
        Unity.Properties.PropertyContainer.Accept(walk,ref boxed);
        Record(walk.total);Expect(walk.total==44);
    }
    sealed class Units : IFormatProvider,ICustomFormatter,IFormattable{
        public object GetFormat(Type t)=>t==typeof(ICustomFormatter)?this:null;
        public string Format(string fmt,object input,IFormatProvider p)=>fmt+"-"+input;
        public string ToString(string fmt,IFormatProvider p)=>"units("+fmt+")";
    }
    int Adjust(int input)=>input+4;
    void FormatCalls(){
        Func<int,int> fn=Adjust;
        var m=fn.Method;
        Text(m.Name);
        Expect(m.Name=="Adjust"&&!m.IsStatic&&m.DeclaringType==typeof(AccessorTrial)&&m.ReturnType==typeof(int));
        Expect((int)m.Invoke(this,new object[]{5})==9);
        IFormatProvider provider=System.Globalization.CultureInfo.InvariantCulture;
        Expect(provider.GetFormat(typeof(System.Globalization.NumberFormatInfo))!=null);
        IFormattable count=1203;
        Text(count.ToString("N2",provider));
        Expect(count.ToString("D6",provider)=="001203");
        IConvertible amount=11;
        Record((int)amount.GetTypeCode());Record((float)amount.ToDecimal(provider));
        Expect(amount.ToInt32(provider)==11);
        provider=new Units();
        var formatter=(ICustomFormatter)provider.GetFormat(typeof(ICustomFormatter));
        Text(formatter.Format("count",3,provider));
        Text(((IFormattable)provider).ToString("m",provider));
        var map=new Dictionary<int,string>{{2,"a"},{5,"b"}};
        object items=map;
        Expect(items is System.Collections.IDictionary);
        System.Collections.IDictionary d=map;
        Expect(d[4]==null&&d["a"]==null);
        d[2]="c";d.Add(7,"g");
        int sum=0;
        foreach(System.Collections.DictionaryEntry item in d){
            sum+=(int)item.Key+((string)item.Value).Length;
        }
        Record(sum);Expect(sum==17&&map[2]=="c");
        var it=d.GetEnumerator();
        Expect(it.MoveNext()&&it.Key.Equals(it.Entry.Key)&&it.Value.Equals(it.Entry.Value));
    }
    void Strings(){
        var invariant=System.Globalization.CultureInfo.InvariantCulture;
        var a=Unity.SmartStrings.Smart.Format(invariant,"{0:plural(en):{} gem|{} gems}",new object[]{2});
        var b=Unity.SmartStrings.Smart.Format("Order {0} / {1}","AB",18);
        Text(a);Text(b);
        Expect(a=="2 gems"&&b=="Order AB / 18");
        var scores=new Dictionary<string,object>{{"tier",9},{"stock",1}};
        var c=Unity.SmartStrings.Smart.Format("{0.tier}:{0.stock:plural(en):one|many}",scores);
        Text(c);Expect(c=="9:one");
    }
    void MathFamilies(){
        decimal a=-12345.255m;
        var f=System.Globalization.CultureInfo.InvariantCulture;
        Expect(Math.Abs(a)==12345.255m&&Math.Sign(a)==-1);
        Expect(Math.Min(a,-12345.25m)==a&&Math.Max(a,-12345.25m)!=a);
        Expect(Math.Clamp(a,-9.23m,10m)==-9.23m);
        Expect(Math.Truncate(a)==-12345m&&Math.Ceiling(a)==-12345m&&Math.Floor(a)==-12346m);
        Expect(Math.Round(a,2)==-12345.26m&&Math.Round(-3.5m,MidpointRounding.AwayFromZero)==-4m);
        Expect(Math.Round(-2.355,2,MidpointRounding.AwayFromZero)==-2.36);
        Expect(MathF.Round(-2.25f,1,MidpointRounding.AwayFromZero)==-2.3f);
        long high=9100034567890888771L;
        Expect(Math.Abs(-high)==high&&Math.Sign(high)==1);
        Expect(Math.Clamp(high,high-8,high-4)==high-4&&Math.Max(high,high-1)==high&&Math.Min(high,high-1)==high-1);
        ulong large=ulong.MaxValue-37;
        Expect(Math.Min(large,1UL)==1UL&&Math.Max(large,1UL)==large);
        Expect(Math.BigMul(2147483647,2147483647)==4611686014132420609L);
        var q=Math.DivRem(-high,101L,out var r);
        Expect(r<0&&q*101+r==-high);
        Expect(Math.DivRem(-7,4,out var rem)==-1&&rem==-3);
        Expect(Math.IEEERemainder(7,2)==-1&&MathF.IEEERemainder(-5,2)==-1);
        Expect(Math.Round(Math.Cbrt(27),4)==3&&MathF.Round(MathF.Asinh(MathF.Sinh(0.4f)),4)==.4f);
        bool caught=false;
        try{Math.Abs(long.MinValue);}catch(OverflowException){caught=true;}
        Expect(caught);caught=false;
        try{Math.Abs(int.MinValue);}catch(OverflowException){caught=true;}
        Expect(caught);caught=false;
        try{Math.Sign(double.NaN);}catch(ArithmeticException){caught=true;}
        Expect(caught);caught=false;
        try{MathF.Round(1.01f,7);}catch(ArgumentOutOfRangeException){caught=true;}
        Expect(caught);
        Text(q.ToString(f));Text(r.ToString(f));
    }
    public LocalizedString heading;
    LocalizedString dynamicLabel;
    Label own;
    int updates,localeCount;
    string message;
    void Heard(string value){message=value;updates++;}
    void LocaleChanged(Locale value){localeCount++;}
    void Locales(){
        var set=LocalizationSettings.Instance;
        Expect(set&&set.ProjectLocale.Code=="en"&&set.AvailableLocales.Count==3&&set.IsInitialized);
        Expect(LocalizationSettings.SelectedLocale.Code=="en");
        Expect(set.GetLocale("FR").FallbackCode=="en");
        Text(heading.GetLocalizedString());
        Expect(!heading.IsEmpty&&heading.GetLocalizedString()=="Maps");
        Expect(heading.TableEntryReference.KeyId==896277910590963713L);
        var t=LocalizationSettings.ResourceDatabase.GetTable("Workshop",set.ProjectLocale);
        Expect(t!=null&&t.SharedData.GetId("header")==896277910590963712L);
        Expect(t.GetEntry("header").SharedEntry.Key=="header");
        Text(t.SharedData.GetKey(896277910590963713L));Record(t.Entries.Count);
        Expect(t.GetEntry<StringEntry>("adjacent").Value=="Maps");
        Expect(t.GetEntry<StringEntry>("count").SharedEntry.IsSmart);
        dynamicLabel=new LocalizedString();
        dynamicLabel.SetReference("Workshop","header");
        dynamicLabel.StringChanged+=Heard;
        Expect(message=="Workshop"&&updates==1);
        LocalizationSettings.SelectedLocaleChanged+=LocaleChanged;
        own=new Label("...");
        doc.rootVisualElement.Add(own);
        own.SetBinding("text",dynamicLabel);
        LocalizationSettings.SelectedLocale=set.GetLocale("fr");
        LocalizationSettings.SelectedLocale=set.GetLocale("fr");
        Expect(localeCount==1);
    }
    void LocaleFlip(){
        Text(message);Record(updates);
        Text(own.text);
        Expect(updates==2&&message=="Atelier"&&own.text=="Atelier");
        var authored=doc.rootVisualElement.Q<Label>("language");
        Text(authored.text);
        Expect(authored.text=="Atelier");
        Expect(heading.GetLocalizedString()=="Cartes");
        var phrase=new LocalizedString();
        phrase.SetReference("Workshop","count");
        Text(phrase.GetLocalizedString(1));Text(phrase.GetLocalizedString(4));
        Expect(phrase.GetLocalizedString(4)=="4 pièces");
        var jp=LocalizationSettings.Instance.GetLocale("ja");
        heading.LocaleOverride=jp.Identifier;
        Expect(heading.GetLocalizedString()=="地図");
        phrase.LocaleOverride="ja";
        Expect(phrase.GetLocalizedString(5)=="5枚");
        LocalizationSettings.SelectedLocale=jp;
        Expect(localeCount==2);
    }
    void LocaleFallback(){
        Expect(own.text=="工房"&&message=="工房"&&updates==3);
        var authored=doc.rootVisualElement.Q<Label>("language");
        Expect(authored.text=="工房");
        var item=new LocalizedString();
        item.SetReference("Workshop","missing");
        Text(item.GetLocalizedString());
        Expect(item.GetLocalizedString()=="Only English");
        item.EnableFallback=false;
        Expect(string.IsNullOrEmpty(item.GetLocalizedString()));
        item.EnableFallback=true;
        item.SetReference("Workshop","item");
        Expect(item.GetLocalizedString()=="Sac");
        var db=LocalizationSettings.ResourceDatabase;
        var fr=LocalizationSettings.Instance.GetLocale("fr");
        var entry=db.GetEntryAsync("Workshop","header",fr,default,true).GetAwaiter().GetResult();
        Expect(entry is StringEntry greeting&&greeting.Value=="Atelier");
        var table=db.GetTableAsync("Workshop",fr,default).GetAwaiter().GetResult();
        Expect(table.LocaleIdentifier.Code=="fr");
        Text(db.GetLocalizedStringAsync("Workshop","count",fr,new object[]{4},default,true,null).GetAwaiter().GetResult());
        Text(dynamicLabel.GetLocalizedStringAsync().GetAwaiter().GetResult());
        dynamicLabel.StringChanged-=Heard;
        LocalizationSettings.SelectedLocaleChanged-=LocaleChanged;
        own.ClearBinding("text");authored.ClearBinding("text");
        own.text="Closed";authored.text="Closed";
        LocalizationSettings.SelectedLocale=LocalizationSettings.Instance.ProjectLocale;
    }
    void LocaleStop(){
        Expect(message=="工房"&&updates==3&&localeCount==2);
        Expect(own.text=="Closed"&&doc.rootVisualElement.Q<Label>("language").text=="Closed");
        Expect(dynamicLabel.GetLocalizedString()=="Workshop");
        Text(heading.GetLocalizedString());
    }
    public LocalizedString inventory;
    void Variables(){
        var g=inventory.LocalVariables;
        Expect(g.Count==1&&g.ContainsName("amount"));
        Expect(g.TryGetValue("amount",out var entry));
        var variable=(Unity.SmartStrings.PersistentVariables.IntVariable)entry;
        Expect(variable.Value==7);
        own.SetBinding("text",inventory);
        Text(inventory.GetLocalizedString());
        Expect(inventory.GetLocalizedString()=="7 keys");
        variable.Value=1;inventory.RefreshString();
    }
    void VariableSwap(){
        Text(own.text);
        Expect(own.text=="1 key");
        LocalizationSettings.SelectedLocale=LocalizationSettings.Instance.GetLocale("fr");
        inventory.LocalVariables.TryGetValue("amount",out var n);
        ((Unity.SmartStrings.PersistentVariables.IntVariable)n).Value=8;
        inventory.RefreshString();
    }
    void VariableRead(){
        Text(own.text);
        Expect(own.text=="8 clés");
        own.ClearBinding("text");
        LocalizationSettings.SelectedLocale=LocalizationSettings.Instance.ProjectLocale;
    }
    void Channels(){
        var stereo=new float[18];
        var view=new ChannelBuffer(stereo.AsSpan(1,16),2);
        Expect(view.channelCount==2&&view.frameCount==8);
        for(int i=0;i<view.frameCount;i++){
            view[0,i]=i*.0625f;
            view[1,i]=-.01f*i;
        }
        Record(view[0,7]);Record(view[1,7]);Record(stereo[1]);Record(stereo[2]);Record(stereo[16]);
        Expect(stereo[15]==view[0,7]&&stereo[16]==view[1,7]);
        view.Clear();
        foreach(float y in stereo)Expect(y==0);
        var format=new AudioFormat(AudioSpeakerMode.Stereo,48000,128);
        Expect(format.channelCount==2&&format.speakerMode==AudioSpeakerMode.Stereo&&format.sampleRate==48000&&format.bufferFrameCount==128);
        GeneratorInstance.Result ok=128;
        Expect(ok.processedFrames==128&&!ok.isFinished()&&!ok.isLoading()&&!ok.didLoadFail());
        var done=GeneratorInstance.Result.Finished(3);
        Expect(done.processedFrames==3&&done.isFinished());
    }
    void AudioMessages(){
        const int frames=128;
        var format=new AudioFormat(AudioSpeakerMode.Stereo,48000,frames);
        var mix=ControlContext.CreateManualControlContext(format);
        var synth=ScriptableObject.CreateInstance<ToneGenerator>();
        try{
            var context=mix.context;
            var instance=((IAudioGenerator)synth).CreateInstance(context,format,default(GeneratorInstance.CreationParameters));
            ProcessorInstance proc=instance;
            Expect(context.Exists(proc)&&context.IsGenerator<ToneGenerator.Voice,ToneGenerator.Control>(proc));
            Expect(proc!=default&&instance!=default);
            var configuration=context.GetConfiguration(instance);
            Record(configuration.setup.sampleRate);
            Record((int)configuration.setup.speakerMode);
            Expect(!configuration.isFinite&&!configuration.isRealtime&&!configuration.length.HasValue);
            ulong tick=0;
            var data=new float[frames*2];
            var final=new float[frames*2];
            var step=new ToneGenerator.Step{value=.0625f,cycle=5};
            var gate=new ToneGenerator.Gate{reset=2};
            for(int part=0;part<6;part++){
                if(part==1||part==3){
                    Expect(context.SendMessage(proc,ref step)==ProcessorInstance.Response.Handled);
                    step.value=.125f;
                }
                if(part==4)Expect(context.SendMessage(proc,ref gate)==ProcessorInstance.Response.Handled);
                mix.Update();
                var block=mix.BeginMix(tick);Expect(block.HasValue);
                var rt=block.Value;
                var audio=new ChannelBuffer(data,2);
                audio.Clear();
                var result=rt.Process(instance,audio,default);
                mix.EndMix(new ChannelBuffer(final,2));
                Expect(result.processedFrames==frames);
                for(int sample=0;sample<frames;sample++){
                    Expect(data[2*sample]==-data[2*sample+1]);
                    Record(data[2*sample]);Record(data[2*sample+1]);
                }
                Record(final[1]);Record(final[2]);
                tick+=frames;
            }
            context.Destroy(instance);
        }finally{
            UnityEngine.Object.Destroy(synth);
            mix.Dispose();
        }
    }
    VisualElement clockNode;
    IVisualElementScheduledItem repeating;
    int hits, stops, oneShot, cancelled;
    bool timerDeltas=true;
    void OnClock(TimerState state){
        timerDeltas &= state.now>=state.start && state.now-state.start==state.deltaTime;
        TimerState copy=state;
        timerDeltas &= copy==state && copy.Equals(state) && copy.GetHashCode()==state.GetHashCode();
        hits++;
    }
    void TimerSetup(){
        clockNode=new VisualElement();
        repeating=clockNode.schedule.Execute(OnClock).Every(0).Until(()=>{stops++;return hits>=2;});
        var paused=clockNode.schedule.Execute(()=>cancelled++).StartingIn(0);
        paused.Pause();
        paused.StartingIn(0);
        Expect(!paused.isActive);
        Expect(repeating.isActive&&repeating.element==clockNode);
        Expect(hits==0&&stops==0);
        doc.rootVisualElement.Add(clockNode);
        clockNode.schedule.Execute(()=>oneShot++).ExecuteLater(0);
    }
    void TimerPending(){Expect(cancelled==0);}
    void TimerRepeat(){Expect(cancelled==0);}
    void TimerDone(){
        Record(hits);Record(stops);Record(oneShot);Record(cancelled);
        Expect(hits==2&&stops==2&&oneShot==1&&cancelled==0&&timerDeltas);
        Expect(!repeating.isActive);
        clockNode.RemoveFromHierarchy();
        repeating.Resume();
        Expect(repeating.isActive);
    }
    void TimerDetach(){Expect(hits==2&&repeating.isActive);}
    void TimerAttach(){
        Expect(hits==2&&stops==2);
        doc.rootVisualElement.Add(clockNode);
    }
    void TimerWait(){Expect(cancelled==0);}
    void TimerEnd(){
        Record(hits);Record(stops);Record(oneShot);Record(cancelled);
        Expect(hits==3&&stops==3&&oneShot==1&&cancelled==0&&!repeating.isActive&&timerDeltas);
        clockNode.RemoveFromHierarchy();
        clockNode=null;repeating=null;
    }
    VisualElement swatch;
    void GradientValues(){
        var a=BackgroundGradientStop.Percent(Color.red,0);
        var b=BackgroundGradientStop.Pixels(new Color(0,.5f,1,.75f),13.5f);
        var c=BackgroundGradientStop.Percent(Color.green,1);
        var stops=new[]{a,b,c};
        var g=BackgroundGradient.Linear(Mathf.PI*.5f,stops);
        var x=Background.FromGradient(g);
        Expect(!g.IsEmpty()&&!x.IsEmpty()&&x.GetSelectedImage()==null);
        Expect(x.gradient==g&&x.gradient.Equals((object)g));
        Expect(g.stops.Length==3&&g.stops[0]==a&&g.stops[1]==b&&g.stops[2]!=a);
        Expect(g.stops[2].positionIsPercent&&!g.stops[1].positionIsPercent);
        Expect(a.Equals((object)stops[0])&&a.GetHashCode()==stops[0].GetHashCode());
        Expect(x.gradient.position==new Vector2(.5f,.5f));
        var twin=Background.FromGradient(BackgroundGradient.Linear(Mathf.PI*.5f,new[]{a,b,c}));
        Expect(x.Equals(twin)&&x.GetHashCode()==twin.GetHashCode());
        var style=new StyleBackground(twin);
        Expect(style==new StyleBackground(x)&&style.value.gradient.stops[1].color==b.color);
        var other=x.gradient;
        other.angle=.75f;
        Expect(x.gradient!=other);
        Record((float)g.type); Record(g.angle); Record(g.stops[1].position);
        Text(x.ToString()); Text(b.ToString());
        swatch=new VisualElement();
        swatch.style.width=126;swatch.style.height=54;
        swatch.style.backgroundImage=twin;
        swatch.style.boxShadow=new BoxShadow{offset=new Vector2(-2,4),color=Color.red,blurRadius=3,spreadRadius=-1};
        swatch.style.letterSpacing=2;
        swatch.style.zIndex=-3;
        doc.rootVisualElement.Add(swatch);
    }
    void SurfaceStyles(){
        var a=swatch.resolvedStyle;
        var b=swatch.style;
        var value=b.boxShadow.value;
        Expect(a.boxShadow==value&&!value.inset);
        Expect(a.zIndex.value==-3&&a.zIndex.keyword==StyleKeyword.Undefined);
        Expect(a.letterSpacing==2&&b.letterSpacing.value.value==2);
        Expect(a.backgroundImage==b.backgroundImage.value);
        Record(value.offset.x);Record(value.offset.y);Record(value.blurRadius);Record(value.spreadRadius);
        Text(value.ToString());
        var next=BackgroundGradient.Radial(b.backgroundImage.value.gradient.stops);
        next.position=new Vector2(.25f,.75f);
        next.shape=BackgroundGradientShape.Circle;
        next.size=BackgroundGradientSize.ClosestSide;
        var s=Background.FromGradient(next);
        Expect(s.gradient==next&&s.gradient!=a.backgroundImage.gradient);
        b.backgroundImage=s;
        b.zIndex=0;
        value.inset=true;
        var shadow=new StyleBoxShadow(value);
        Expect(shadow!=b.boxShadow&&shadow.value.inset);
        b.boxShadow=shadow;
        b.letterSpacing=StyleKeyword.Null;
        Record((float)b.boxShadow.keyword); Record((float)b.letterSpacing.keyword);
        Text(next.ToString());
    }
    void SurfaceReset(){
        var a=swatch.resolvedStyle;
        var b=swatch.style;
        Expect(a.boxShadow.inset&&a.zIndex.value==0&&a.zIndex.keyword==StyleKeyword.Undefined);
        Expect(a.backgroundImage.gradient.position==new Vector2(.25f,.75f));
        Record((float)a.backgroundImage.gradient.shape);Record((float)a.backgroundImage.gradient.size);
        Record(a.letterSpacing);
        b.backgroundImage=StyleKeyword.Null;
        b.zIndex=StyleKeyword.Null;
        b.boxShadow=StyleKeyword.Null;
        Expect(b.boxShadow.keyword==StyleKeyword.Null&&b.backgroundImage.keyword==StyleKeyword.Null);
    }
    void SurfaceDefault(){
        var a=swatch.resolvedStyle;
        Expect(a.backgroundImage.IsEmpty()&&a.boxShadow==default(BoxShadow));
        Expect(a.zIndex.keyword==StyleKeyword.Auto);
        Record((float)a.zIndex.keyword);
        swatch.RemoveFromHierarchy();
    }
    VisualElement gallery;
    readonly VisualElement[] cards=new VisualElement[5];
    void GridSetup(){
        var span=GridLine.Span(2);
        var neg=GridLine.AtLine(-2);
        Expect(span.span==2&&span.line==0&&span.isSpan&&neg.isLine&&neg.line==-2);
        Expect(GridLine.Auto.isAuto&&GridLine.Auto!=span&&GridLine.Auto==default(GridLine));
        Expect(GridLine.AtLine(int.MinValue).line==-100000);
        Text(span.ToString());Text(neg.ToString());
        var line=new StyleGridLine(span);
        Expect(line.keyword==StyleKeyword.Undefined&&line.value==span);
        line.keyword=StyleKeyword.Null;Expect(line.value.isAuto);
        var px=GridTrackSize.Pixels(40);
        var fr=GridTrackSize.Fraction(1);
        var range=GridTrackSize.Minmax(px,fr);
        var max=GridTrackSize.FitContent(90,GridTrackSizeUnit.Pixel);
        var fill=GridTrackSize.RepeatAutoFill(range);
        var fit=GridTrackSize.RepeatAutoFit(range);
        Expect(max.isFitContent&&range.isMinmax&&fill.isAutoFill&&fit.isAutoFit);
        Expect(fit!=fill&&px==GridTrackSize.Pixels(40));
        Expect(range.minValue==40&&range.maxValue==1&&fr.maxUnit==GridTrackSizeUnit.Fraction);
        foreach(var item in new[]{GridTrackSize.Auto(),px,fr,range,max,fill,fit,GridTrackSize.Percent(50),GridTrackSize.MinContent(),GridTrackSize.MaxContent()}){
            Text(item.ToString()); Record(item.minValue);Record((float)item.minUnit);
            Record(item.maxValue);Record((float)item.maxUnit);
        }
        gallery=new VisualElement();
        var s=gallery.style;
        s.display=DisplayStyle.Grid;s.position=Position.Absolute;
        s.width=360;s.height=240;s.columnGap=6;s.rowGap=7;
        s.gridTemplateColumns=new List<GridTrackSize>{fr,fr,fr};
        s.gridAutoRows=new List<GridTrackSize>{GridTrackSize.Pixels(45)};
        s.gridAutoFlow=GridAutoFlow.RowDense;
        for(int i=0;i<cards.Length;i++){
            var card=cards[i]=new VisualElement();
            if(i<2)card.style.gridColumnStart=span;
            if(i==2)card.style.gridRowStart=span;
            gallery.Add(card);
        }
        doc.rootVisualElement.Add(gallery);
    }
    void RecordGrid(VisualElement parent){
        var a=parent.resolvedStyle;
        Record((float)a.gridAutoFlow);Record((float)a.justifyItems);
        foreach(float value in a.gridTemplateColumns)Record(value);
        foreach(float value in a.gridTemplateRows)Record(value);
        for(int i=0;i<cards.Length;i++){
            var r=cards[i].layout;
            Record(r.x);Record(r.y);Record(r.width);Record(r.height);
            Record(cards[i].resolvedStyle.gridColumnStart.span);
        }
    }
    void GridLayout(){
        Expect(cards[0].resolvedStyle.gridColumnStart.span==2);
        Expect(gallery.style.gridTemplateColumns.value.Count==3);
        Expect(gallery.resolvedStyle.gridAutoFlow==GridAutoFlow.RowDense);
        RecordGrid(gallery);
        var s=gallery.style;
        s.gridTemplateColumns=new List<GridTrackSize>{
            GridTrackSize.Minmax(GridTrackSize.Pixels(160),GridTrackSize.Fraction(1)),GridTrackSize.Fraction(2),GridTrackSize.Percent(25)};
        s.gridAutoFlow=GridAutoFlow.Row;
        cards[0].style.gridColumnStart=StyleKeyword.Null;
        cards[1].style.gridColumnStart=1;cards[1].style.gridColumnEnd=3;cards[1].style.gridRowStart=2;
        cards[3].style.gridColumnStart=-2;cards[3].style.gridRowStart=1;
        cards[3].style.justifySelf=Align.Center;cards[3].style.width=24;
        Expect(cards[3].style.gridColumnStart.value.line==-2);
    }
    void GridReplacement(){
        Expect(cards[0].resolvedStyle.gridColumnStart.isAuto);
        Expect(cards[3].resolvedStyle.justifySelf==Align.Center);
        RecordGrid(gallery);
        gallery.RemoveFromHierarchy();
    }
    public StyleSheet palette;
    void StyleSheetSetup(){
        gallery=new VisualElement();
        gallery.styleSheets.Add(palette);
        gallery.AddToClassList("catalog");
        for(int i=0;i<cards.Length;i++){
            var card=cards[i]=new VisualElement();
            if(i<2)card.AddToClassList("wide");
            if(i==2)card.AddToClassList("tall");
            gallery.Add(card);
        }
        doc.rootVisualElement.Add(gallery);
    }
    void SampleTheme(VisualElement root){
        var s=root.resolvedStyle;
        var g=s.backgroundImage.gradient;
        Expect(!g.IsEmpty()&&g.stops.Length==3);
        Record((float)g.type);Record(g.angle);
        Text(g.ToString());
        var b=s.boxShadow;
        Record(b.offset.x); Record(b.offset.y);
        Record(b.spreadRadius); Record(b.blurRadius); Record(b.inset?1:0);
        Record(b.color.a);
        Record(cards[2].resolvedStyle.letterSpacing);
        Record((int)cards[2].resolvedStyle.zIndex.keyword);
        Record((int)cards[0].resolvedStyle.zIndex.keyword);
        Record(cards[2].resolvedStyle.zIndex.value);
        RecordGrid(root);
    }
    void StyleSheetFirst(){
        SampleTheme(gallery);
        gallery.AddToClassList("night");
        cards[1].RemoveFromClassList("wide");
    }
    void StyleSheetSecond(){
        SampleTheme(gallery);
        gallery.styleSheets.Remove(palette);
    }
    void StyleSheetClear(){
        Expect(gallery.resolvedStyle.backgroundImage.IsEmpty());
        Expect(gallery.resolvedStyle.boxShadow==default(BoxShadow));
        Expect(cards[0].resolvedStyle.gridColumnStart.isAuto);
        Expect(cards[2].resolvedStyle.zIndex.keyword==StyleKeyword.Auto);
        gallery.RemoveFromHierarchy();
    }
    struct MixerState {
        public int serial;
        public float level;
    }
    struct FilterBank {
        public Unity.Collections.FixedList512Bytes<MixerState> channels;
        public Unity.Collections.FixedString32Bytes label;
    }
    static FilterBank bank;
    void FixedRecords(){
        bank=default;
        Expect(bank.channels.IsEmpty&&bank.channels.Length==0);
        Record(bank.channels.Capacity);Record(bank.label.Capacity);
        bank.label="right";
        Expect(!bank.label.IsEmpty&&bank.label.Length==5);
        for(int i=0;i<12;i++)
            bank.channels.Add(new MixerState{serial=i,level=(i-5)*.125f});
        var byValue=bank.channels;
        for(int p=0;p<8;p++){
            for(int n=0;n<bank.channels.Length;n++){
                ref var ch=ref bank.channels.ElementAt(n);
                Expect(ch.serial==n);
                ch.level=Unity.Mathematics.math.min(.98f,Unity.Mathematics.math.max(-.98f,
                    Unity.Mathematics.math.tanh(ch.level*1.3f)));
                Record(ch.level);
            }
        }
        ref var first=ref bank.channels.ElementAt(0);
        first.serial=-4;
        Expect(bank.channels[0].serial==-4&&byValue[0].serial==0);
        Expect(byValue[1].level==-.5f&&bank.channels[1].level!=-.5f);
        for(int i=0;i<bank.label.Length;i++)Record(bank.label[i]);
        Record(Unity.Mathematics.math.min(first.level,float.NaN));
        Record(Unity.Mathematics.math.max(float.NaN,first.level));
        Record(Unity.Mathematics.math.exp2(2f));
        Record(Unity.Mathematics.math.frac(-.25f));
    }
    int rangeNotices,sliderNotices;
    MinMaxSlider band;
    Slider voltage;
    SliderInt turns;
    void RecordLimits(bool record=true){
        Record(band.lowLimit);Record(band.highLimit);Record(band.range);
        Record(band.minValue);Record(band.maxValue);Record(band.value.x);Record(band.value.y);
        Record(rangeNotices);
    }
    void ChangedRange(ChangeEvent<Vector2> change){
        rangeNotices++;
        Record(change.previousValue.x);Record(change.previousValue.y);
        Record(change.newValue.x);Record(change.newValue.y);
    }
    void ChangedVoltage(ChangeEvent<float> change){
        sliderNotices++;
        Record(change.previousValue);Record(change.newValue);
    }
    void Ranges(){
        var root=doc.rootVisualElement;
        band=new MinMaxSlider("Band",20,80,0,100);
        root.Add(band);
        band.RegisterValueChangedCallback(ChangedRange);
        RecordLimits();
        band.minValue=90;RecordLimits();
        band.highLimit=70;RecordLimits();
        band.SetValueWithoutNotify(new Vector2(-5,37));RecordLimits();
        band.value=new Vector2(59,2);RecordLimits();
        band.maxValue=-80;RecordLimits();
        band.lowLimit=-30;band.value=new Vector2(-6,55);RecordLimits();
        band.highLimit=34;RecordLimits();
        try{band.lowLimit=40;Record(0);}catch(ArgumentException){Record(1);}
        try{band.highLimit=-40;Record(0);}catch(ArgumentException){Record(1);}
        RecordLimits();
        Expect(band.lowLimit==-30&&band.highLimit==34);
        voltage=new Slider("Voltage",-2,6);
        turns=new SliderInt("Turns",20,0,SliderDirection.Vertical,2.6f);
        root.Add(voltage);root.Add(turns);
        voltage.RegisterValueChangedCallback(ChangedVoltage);
        Record(voltage.value);Record(turns.value);Record(turns.pageSize);
        Record(voltage.fill?1:0);Record(turns.inverted?1:0);
        voltage.value=.375f;
        voltage.fill=true;voltage.showInputField=true;
        turns.inverted=true;turns.value=12;turns.showInputField=true;
        turns.pageSize=4.6f;
    }
    void EditableRanges(){
        var real=voltage.Q<TextField>("unity-text-field");
        var whole=turns.Q<TextField>("unity-text-field");
        Expect(real!=null&&whole!=null);
        Text(real.value);Text(whole.value);
        Record(voltage.showInputField?1:0);Record(voltage.fill?1:0);Record(turns.inverted?1:0);
        Record(turns.pageSize);Record((int)turns.direction);
        real.value="3.75";
        Record(voltage.value);Text(real.value);Record(sliderNotices);
        whole.value="47";Record(turns.value);Text(whole.value);
        voltage.SetValueWithoutNotify(-1.5f);Text(real.value);Record(sliderNotices);
        voltage.lowValue=.25f;Record(voltage.value);Text(real.value);Record(sliderNotices);
        turns.SetValueWithoutNotify(12);turns.lowValue=10;Record(turns.value);Text(whole.value);
        voltage.showInputField=false;
        Expect(voltage.Q<TextField>("unity-text-field")==null);
        voltage.UnregisterValueChangedCallback(ChangedVoltage);
        band.UnregisterValueChangedCallback(ChangedRange);
        voltage.RemoveFromHierarchy();turns.RemoveFromHierarchy();band.RemoveFromHierarchy();
    }
    ListView decks;
    List<int> ordered;
    int madeHead,madeFoot,madeNone;
    int addedIndices,removedIndices,movedIndices,newSizes;
    VisualElement ListHeader(){
        madeHead++;
        var entry=new Label("Decks"){name="deck-title"};
        entry.style.height=32;return entry;
    }
    VisualElement ListFooter(){
        madeFoot++;
        var entry=new Button(){text="Shuffle",name="deck-footer"};
        entry.style.height=28;return entry;
    }
    VisualElement ListEmpty(){
        madeNone++;
        return new Label("Out of cards"){name="empty-deck"};
    }
    void ListAdded(IEnumerable<int> ids){
        addedIndices++;
        Record(decks.itemsSource.Count);
        foreach(int i in ids)Record(i);
    }
    void ListRemoved(IEnumerable<int> ids){
        removedIndices++;
        Record(decks.itemsSource.Count);
        foreach(int i in ids)Record(i);
    }
    void ListMoved(int previous,int next){
        movedIndices++;
        Record(previous);Record(next);
    }
    void ListSize()=>newSizes++;
    void Deck(int stage){
        Record(stage);Record(decks.itemsSource.Count);
        for(int i=0;i<decks.itemsSource.Count;i++)Record((int)decks.itemsSource[i]);
        Record(madeHead);Record(madeFoot);Record(madeNone);
        Record(addedIndices);Record(removedIndices);Record(newSizes);Record(movedIndices);
        Record(decks.Q<VisualElement>("empty-deck")!=null?1:0);
        Record(decks.Q<VisualElement>("deck-footer")!=null?1:0);
        Record(decks.Q<VisualElement>("deck-title")!=null?1:0);
    }
    void CollectionControls(){
        ordered=new List<int>{1,2,3,4,5};
        decks=new ListView(ordered,24);
        decks.style.width=460;decks.style.height=200;
        decks.headerTitle="Cards";decks.makeHeader=ListHeader;decks.makeFooter=ListFooter;decks.makeNoneElement=ListEmpty;
        decks.itemsAdded+=ListAdded;decks.itemsRemoved+=ListRemoved;decks.itemIndexChanged+=ListMoved;
        decks.viewController.itemsSourceSizeChanged+=ListSize;
        doc.rootVisualElement.Add(decks);
        Deck(0);
    }
    void CollectionEdits(){
        Deck(1);
        Expect(decks.makeHeader!=null&&decks.makeFooter!=null&&decks.makeNoneElement!=null);
        var controller=decks.viewController;
        controller.AddItems(2);Deck(2);
        controller.Move(1,4);Deck(3);
        decks.selectedIndex=2;Record((int)decks.selectedItem);
        controller.RemoveItems(new List<int>{4,2,3});Deck(4);
        Expect(ReferenceEquals(ordered,decks.itemsSource));
        controller.ClearItems();Deck(5);
        decks.RefreshItems();
    }
    void CollectionArrays(){
        Deck(6);
        var original=new[]{7,8};
        decks.itemsSource=original;
        var controller=decks.viewController;
        controller.AddItems(2);Deck(7);
        Expect(original.Length==2&&!ReferenceEquals(original,decks.itemsSource));
        controller.RemoveItems(new List<int>{0,1,2,3});Deck(8);
        controller.AddItems(1);Deck(9);
        Expect(decks.itemsSource is int[]&&((int[])decks.itemsSource)[0]==0);
        decks.makeHeader=null;decks.makeFooter=null;decks.makeNoneElement=null;
        decks.allowAdd=false;decks.allowRemove=true;decks.showBoundCollectionSize=false;
        decks.showFoldoutHeader=true;decks.showAddRemoveFooter=true;
        Text(decks.headerTitle);Record(decks.allowAdd?1:0);Record(decks.allowRemove?1:0);
    }
    void CollectionClose(){
        Deck(10);
        Expect(decks.showFoldoutHeader&&decks.showAddRemoveFooter&&!decks.showBoundCollectionSize);
        decks.itemsAdded-=ListAdded;decks.itemsRemoved-=ListRemoved;decks.itemIndexChanged-=ListMoved;
        decks.viewController.itemsSourceSizeChanged-=ListSize;
        decks.RemoveFromHierarchy();
    }
    void PanelSize(){Screen.SetResolution(640,480,false);}
    void PanelCamera(){
        Expect(Screen.width==640&&Screen.height==480);
        var root=doc.rootVisualElement;
        var runtime=doc.runtimePanel;
        Expect(runtime!=null&&runtime==root.panel&&runtime.panelSettings==doc.panelSettings);
        Expect(runtime.focusController!=null&&runtime.focusController==root.focusController);
        var picked=runtime.selectableGameObject;
        runtime.selectableGameObject=gameObject;
        Expect(runtime.selectableGameObject==gameObject);
        runtime.selectableGameObject=picked;
        var view=Camera.main;
        Expect(view!=null);
        float aspect=view.aspect;
        var rot=view.transform.rotation;
        var rect=view.rect;
        view.rect=new Rect(.08f,.12f,.81f,.72f);
        view.aspect=1.25f;
        Vector2 span=RuntimePanelUtils.ScreenToPanel(runtime,new Vector2(Screen.width,Screen.height));
        Expect(span.x>0&&span.y>0);
        foreach(float roll in new[]{0,33,145}){
            view.transform.rotation=Quaternion.Euler(0,0,roll);
            var corner=new Vector3(-.6f,.75f,4);
            var size=new Vector2(1.4f,.73f);
            var projected=RuntimePanelUtils.CameraTransformWorldToPanel(runtime,corner,view);
            var bounds=RuntimePanelUtils.CameraTransformWorldToPanelRect(runtime,corner,size,view);
            Expect(Vector2.Distance(projected,bounds.position)<.001f);
            var screen=view.WorldToScreenPoint(corner);
            var expected=RuntimePanelUtils.ScreenToPanel(runtime,new Vector2(screen.x,Screen.height-screen.y));
            Expect(Vector2.Distance(projected,expected)<.01f);
            Record(Mathf.RoundToInt(bounds.x/span.x*10000));
            Record(Mathf.RoundToInt(bounds.y/span.y*10000));
            Record(Mathf.RoundToInt(bounds.width/span.x*10000));
            Record(Mathf.RoundToInt(bounds.height/span.y*10000));
        }
        view.transform.rotation=rot;
        view.rect=rect;
        view.aspect=aspect;
    }
    enum WeatherMode
    {
        SoftRain=15,
        [InspectorName("Sand in the air")] Dusty=111,
        [Obsolete("Use SoftRain")] CloudBurst=3,
        LightWind=-4,
        MorningSun=22
    }
    void WeatherChoices(){
        var settings=doc.rootVisualElement;
        var popup=new EnumField("Weather",WeatherMode.SoftRain);
        Record(popup.value==null?1:0);Text(popup.label);Text(popup.text);
        Expect((WeatherMode)popup.value==WeatherMode.SoftRain);
        settings.Add(popup);
        int changes=0;
        popup.RegisterValueChangedCallback(e=>{
            changes++;
            Record(e.previousValue==null?-300:(int)(WeatherMode)e.previousValue);
            Record(e.newValue==null?-300:(int)(WeatherMode)e.newValue);
        });
        popup.value=WeatherMode.SoftRain;
        popup.value=WeatherMode.Dusty;
        Text(popup.text);Record(changes);
        popup.SetValueWithoutNotify(WeatherMode.LightWind);
        Text(popup.text);Record(changes);
        Expect(changes==1&&(WeatherMode)popup.value==WeatherMode.LightWind);
        popup.value=(WeatherMode)3;
        Text(popup.text);Record(changes);
        popup.Init((WeatherMode)3,true);
        Text(popup.text);Record(changes);
        popup.value=(WeatherMode)99;
        Text(popup.text);Record(changes);
        popup.Init(WeatherMode.MorningSun);
        Record((int)(WeatherMode)popup.value);Text(popup.text);Record(changes);
        popup.RemoveFromHierarchy();
        var mode=new EnumField();
        Text(mode.text);Record(mode.value==null?1:0);
        mode.Init(WeatherMode.SoftRain);
        Text(mode.text);Text(mode.label);
        try{mode.Init(null);Record(0);}catch(ArgumentNullException){Record(1);}
    }
    public class CountField:BaseField<int>{
        public int writes;
        public readonly Label output;
        public CountField():this(new Label("Zero")){}
        CountField(Label display):base("Items",display){
            output=display;
        }
        public override void SetValueWithoutNotify(int next){
            writes++;
            base.SetValueWithoutNotify(next);
            output.text="Count "+value;
        }
        public int Fetch()=>rawValue;
    }
    void CustomField(){
        var item=new CountField();
        Expect(item.output!=null);
        Text(item.label);Text(item.output.text);Record(item.value);
        int callbacks=0;
        item.RegisterValueChangedCallback(evt=>{callbacks++;Record(evt.previousValue);Record(evt.newValue);});
        int Add(int n){Record(10+n);return n+3;}
        int Times(int n){Record(100+n);return n*2;}
        item.onValidateValue+=Add;
        item.onValidateValue+=Times;
        item.value=4;
        Record(item.writes);Record(callbacks);Record(item.value);Text(item.output.text);
        Expect(item.value==14&&callbacks==0);
        doc.rootVisualElement.Add(item);
        BaseField<int> entry=item;
        entry.value=5;
        Record(item.writes);Record(callbacks);Record(item.value);Text(item.output.text);
        Expect(item.Fetch()==16&&callbacks==1);
        using(item.IgnoreValidation()){
            item.SetValueWithoutNotify(7);
            using(item.IgnoreValidation())item.value=8;
            entry.value=9;
        }
        Record(item.value);Record(item.writes);Record(callbacks);
        item.onValidateValue-=Add;
        item.value=12;
        Record(item.value);Record(item.writes);Record(callbacks);
        INotifyValueChanged<int> api=entry;
        api.SetValueWithoutNotify(14);
        Text(item.output.text);Record(item.value);Record(callbacks);Record(item.writes);
        Expect(item.value==28&&item.output.text=="Count 28");
        item.RemoveFromHierarchy();
    }
    void FieldRules(){
        var slider=new SliderInt("Delay",0,9);
        doc.rootVisualElement.Add(slider);
        int signals=0;
        slider.RegisterValueChangedCallback(e=>{Record(e.previousValue);Record(e.newValue);signals++;});
        int First(int n){Record(n+20);return n+3;}
        int Last(int n){Record(n+40);return n+4;}
        int Remove(int n){slider.onValidateValue-=Last;return n-1;}
        slider.onValidateValue+=First;
        slider.onValidateValue+=Remove;
        slider.onValidateValue+=Last;
        slider.value=1;Record(slider.value);Record(signals);
        slider.value=3;Record(slider.value);Record(signals);
        slider.value=80;Record(slider.value);Record(signals);
        slider.SetValueWithoutNotify(-1);Record(slider.value);Record(signals);
        var textEntry=new TextField("Name");
        textEntry.onValidateValue+=name=>name.Trim();
        textEntry.value="  Winter  ";
        Text(textEntry.value);
        slider.RemoveFromHierarchy();
    }
    void AuthoredFields(){
        var tree=asset.Instantiate();
        var heat=tree.Q<Test.Panel.HeatMeter>("oven");
        var field=tree.Q<EnumField>("setting");
        Expect(heat!=null&&field!=null);
        Text(field.label);Text(field.text);
        Record((int)(Test.Panel.OvenMode)field.value);
        Text(heat.label);Text(heat.line.text);Record(heat.updates);
        Expect(heat.value==191&&heat.label=="Oven"&&heat.line.text=="Heat 191");
        Expect((Test.Panel.OvenMode)field.value==Test.Panel.OvenMode.Warm);
        field.value=Test.Panel.OvenMode.Bake;
        heat.value=500;
        Text(field.text);Text(heat.label);Text(heat.line.text);Record(heat.updates);
        Expect(heat.value==450);
    }
    public VisualTreeAsset card;
    TemplateContainer overlay;
    ProgressBar battery;
    Label SharedTitle(ProgressBar bar)=>bar.Q<Label>(className:"unity-progress-bar__title");
    void PrepareCard(){
        overlay=card.Instantiate();
        overlay.style.width=400;
        overlay.style.height=200;
        overlay.style.position=Position.Absolute;
        doc.rootVisualElement.Add(overlay);
        battery=overlay.Q<ProgressBar>("battery");
        var readout=battery.Q<Label>("charge");
        Expect(readout!=null&&readout.text=="Active");
        Text(battery.title);Text(SharedTitle(battery).text);
        Record(battery.value);Record(battery.lowValue);Record(battery.highValue);
        Expect(battery.value==30&&battery.title=="Power");
        battery.title="Charging";
        readout.text="Ready";
        var bar=new ProgressBar{title="Heat",lowValue=-5,highValue=55,value=25};
        Text(SharedTitle(bar).text);Record(bar.value);
        Expect(bar.Q<VisualElement>(className:"unity-progress-bar__progress")!=null);
        SharedTitle(bar).text="Limit";
        Text(bar.title);
    }
    void ReadCard(VisualElement e){
        var r=e.layout;
        Record(r.x);Record(r.y);Record(r.width);Record(r.height);
        Expect(r.width>0&&r.height>0);
    }
    void MeasureCard(){
        ReadCard(overlay.Q("overlay"));
        ReadCard(overlay.Q("plane"));
        ReadCard(battery);
        Text(SharedTitle(battery).text);
        Expect(battery.Q<Label>("charge").text=="Ready");
        overlay.style.width=280;overlay.style.height=120;
        battery.SetValueWithoutNotify(50);battery.title="Half";
    }
    void ResizeCard(){
        ReadCard(overlay.Q("overlay"));
        ReadCard(overlay.Q("plane"));
        Expect(overlay.Q("plane").layout.width==210);
        Text(battery.title);Record(battery.value);
        overlay.RemoveFromHierarchy();
    }
    public void Update(){
        if(complete||failure!=null)return;
        try{
            switch(phase){
                case 0: QueuedLanguage();break;
                case 1: StartLanguage();break;
                case 2: ReadLanguage();break;
                case 3: Properties();break;
                case 4: Listeners();break;
                case 5: Templates();break;
                case 6: Cloning();break;
                case 7: Attached();break;
                case 8: Posted();break;
                case 9: Overrides();break;
                case 10: Components();break;
                case 11: ComponentEdits();break;
                case 12: ReplaceComponent();break;
                case 13: RemoveComponent();break;
                case 14: Definitions();break;
                case 15: Arguments();break;
                case 16: Computed();break;
                case 17: DynamicBlocks();break;
                case 18: FixedBlocks();break;
                case 19: Gzip();break;
                case 20: Deflate();break;
                case 21: CreateArchive();break;
                case 22: Entries();break;
                case 23: EditArchive();break;
                case 24: MeshSetup();break;
                case 25: MeshRead();break;
                case 26: MeshClear();break;
                case 27: MeshFinish();break;
                case 28: TableKeys();break;
                case 29: Stores();break;
                case 30: Pooling();break;
                case 31: Visit();break;
                case 32: FormatCalls();break;
                case 33: Strings();break;
                case 34: MathFamilies();break;
                case 35: Locales();break;
                case 36: LocaleFlip();break;
                case 37: LocaleFallback();break;
                case 38: LocaleStop();break;
                case 39: Variables();break;
                case 40: VariableSwap();break;
                case 41: VariableRead();break;
                case 42: Channels();break;
                case 43: AudioMessages();break;
                case 44: TimerSetup();break;
                case 45: TimerPending();break;
                case 46: TimerRepeat();break;
                case 47: TimerDone();break;
                case 48: TimerDetach();break;
                case 49: TimerAttach();break;
                case 50: TimerWait();break;
                case 51: TimerEnd();break;
                case 52: GradientValues();break;
                case 53: SurfaceStyles();break;
                case 54: SurfaceReset();break;
                case 55: SurfaceDefault();break;
                case 56: GridSetup();break;
                case 57: GridLayout();break;
                case 58: GridReplacement();break;
                case 59: StyleSheetSetup();break;
                case 60: StyleSheetFirst();break;
                case 61: StyleSheetSecond();break;
                case 62: StyleSheetClear();break;
                case 63: FixedRecords();break;
                case 64: Ranges();break;
                case 65: EditableRanges();break;
                case 66: CollectionControls();break;
                case 67: CollectionEdits();break;
                case 68: CollectionArrays();break;
                case 69: CollectionClose();break;
                case 70: PanelSize();break;
                case 71: PanelCamera();break;
                case 72: WeatherChoices();break;
                case 73: CustomField();break;
                case 74: FieldRules();break;
                case 75: AuthoredFields();break;
                case 76: PrepareCard();break;
                case 77: MeasureCard();break;
                case 78: ResizeCard();break;
                default:throw new InvalidOperationException();
            }
            phaseChecks[phase]=checks;phaseValues[phase]=count;
            complete=++phase==79;
        }catch(Exception e){failure=e.ToString();Debug.LogError(failure);}
    }
}
