using System;
using System.Reflection;
using UnityEngine;

[AttributeUsage(AttributeTargets.Class|AttributeTargets.Field,Inherited=true,AllowMultiple=true)]
public sealed class LabelSpecAttribute : Attribute
{
    public static int created;
    public string label;
    public Type resource;
    public int priority;
    public int[] range;
    public int Sort {get;set;}
    public LabelSpecAttribute(string value,Type resourceType){
        label=value;
        resource=resourceType;
        created++;
    }
}

[LabelSpec("base",typeof(string),priority=8)]
public class RecordBase
{
    public int id=4;
    protected int code=17;
    private int secret=18;
    public int PrivateValue=>secret;
    public static int group=80;
}

[LabelSpec("entry",typeof(RuntimeRecord),priority=6,Sort=3,range=new[]{2,5})]
public sealed class RecordEntry : RecordBase
{
    [LabelSpec("target",typeof(int),Sort=14)]
    public string target;
    public readonly int initial=7;
    public const int Limit=93;
    [NonSerialized] public int counter;
    public Vector3 pose;
    public RecordEntry():this(2){}
    public RecordEntry(int n){counter=n;target="n";}
    public RecordEntry(string name){counter=1;target=name;}
}

public sealed class RuntimeRecord : ScriptableObject
{
    public int value=19;
    public void OnEnable(){value++;}
}

public sealed class MetadataTrial : MonoBehaviour
{
    [Flags] public enum Channel : byte {Empty,Front=1,Rear=2,Both=3,Aux=128}
    public enum Code : short {Missing=-4,Ready=1,Complete=9}
    public enum Alternate : int {Idle=0,Beta=7,Alias=7,Done=13}
    [Flags] public enum Wide : ulong {None=0,Low=1,High=1UL<<63,All=ulong.MaxValue}
    sealed class Gate {private Gate(){}}
    public bool complete;
    public string failure;
    public int checks,count;
    public float[] samples=new float[2048];

    void Check(bool ok,string reason){
        if(!ok)throw new Exception(reason);
        checks++;
    }
    void Add(int n){samples[count++]=n;}
    void Text(string s){
        Add(s==null?-1:s.Length);
        if(s!=null)foreach(char c in s)Add(c);
    }
    void Enums(){
        Type t=typeof(Channel);
        var names=Enum.GetNames(t);
        Check(names.Length==5&&names[0]=="Empty"&&names[4]=="Aux","names");
        foreach(string n in names)Text(n);
        names[0]="changed";
        Check(t.GetEnumNames()[0]=="Empty","fresh names");
        var values=(Channel[])Enum.GetValues(t);
        Check(values.Length==5&&values[2]==Channel.Rear,"values");
        foreach(Channel item in values)Add((int)item);
        foreach(Code item in typeof(Code).GetEnumValues())Add((int)item);
        foreach(var name in typeof(Alternate).GetEnumNames())Text(name);
        Text(Enum.GetName(typeof(Alternate),7));
        Check(Enum.GetName(t,(byte)3)=="Both"&&t.GetEnumName(Channel.Front)=="Front","name");
        Check(Enum.GetUnderlyingType(t)==typeof(byte)&&t.GetEnumUnderlyingType()==typeof(byte),"underlying");
        var mask=Enum.Parse<Channel>("Front, Aux");
        Check(mask==(Channel.Front|Channel.Aux)&&mask.HasFlag(Channel.Aux),"mask");
        Check(Enum.TryParse(" rear ",true,out Channel parsed)&&parsed==Channel.Rear,"case");
        Check(!Enum.TryParse("REAR",out parsed)&&parsed==Channel.Empty,"case strict");
        Check(!Enum.TryParse("256",out parsed)&&!Enum.TryParse("-1",out parsed),"width");
        Check(Enum.TryParse(typeof(Code),"-4",out object o)&&(Code)o==Code.Missing,"non generic");
        Check(!Enum.TryParse(t,"Bad",true,out o)&&o==null,"invalid");
        Check((Code)Enum.Parse(typeof(Code),"complete",true)==Code.Complete,"non generic parse");
        Check(Enum.IsDefined(t,"Both")&&!Enum.IsDefined(t,mask)&&t.IsEnumDefined((byte)1),"defined");
        Check((Channel)Enum.ToObject(t,385)==mask,"narrow");
        Check((Code)Enum.ToObject(typeof(Code),65532)==Code.Missing,"signed narrow");
        foreach(var f in new[]{"D","X","G","F"}){
            Text(Enum.Format(t,mask,f));
            Text(Code.Missing.ToString(f));
        }
        Check(mask.CompareTo(Channel.Front)>0&&mask.GetTypeCode()==TypeCode.Byte,"compare");
        Check(Enum.TryParse("18446744073709551615",out Wide wide)&&wide==Wide.All,"full width");
        Check(!Enum.TryParse("18446744073709551616",out wide),"overflow");
        var ends=Wide.High|Wide.Low;
        Text(ends.ToString());
        Text(Enum.Format(typeof(Wide),ends,"x"));
        Text(Enum.Format(typeof(Wide),ends,"D"));
        Check(Enum.Parse<Wide>("High,Low")==ends&&ends.HasFlag(Wide.High),"wide flags");
        try{Enum.Parse<Code>("65537");Check(false,"out of range");}catch(OverflowException){checks++;}
        try{Enum.Parse<Channel>("Aux,");Check(false,"missing");}catch(ArgumentException){checks++;}
    }
    void Members(){
        var t=typeof(RecordEntry);
        var binding=BindingFlags.Public|BindingFlags.Instance;
        var fields=t.GetFields(binding);
        Check(fields.Length==5,"inherited public fields");
        var v=(RecordEntry)Activator.CreateInstance(t);
        foreach(var f in fields){
            Text(f.Name);
            Add(f.IsPublic?1:0);
            Add(f.IsInitOnly?1:0);
            Add(f.IsNotSerialized?1:0);
            Check(f.ReflectedType==t&&f.MetadataToken>0&&f.MemberType==MemberTypes.Field,"identity");
        }
        var declared=t.GetFields(binding|BindingFlags.DeclaredOnly);
        Check(declared.Length==4,"declared");
        var key=t.GetField("ID",binding|BindingFlags.IgnoreCase);
        Check(key!=null&&key.FieldType==typeof(int)&&key.DeclaringType==typeof(RecordBase),"base");
        Check((int)key.GetValue(v)==4&&v.PrivateValue==18,"initial");
        key.SetValue(v,75);
        Check(v.id==75,"write");
        var group=t.GetField("group",BindingFlags.Public|BindingFlags.Static|BindingFlags.FlattenHierarchy);
        Check(group!=null&&group.IsStatic&&(int)group.GetValue(null)==80,"static");
        group.SetValue(null,112);
        Check(RecordBase.group==112,"static write");
        Check(t.GetField("secret",BindingFlags.NonPublic|BindingFlags.Instance)==null,"private not inherited");
        var hidden=typeof(RecordBase).GetField("secret",BindingFlags.NonPublic|BindingFlags.Instance);
        Check(hidden.IsPrivate&&(int)hidden.GetValue(v)==18,"private");
        hidden.SetValue(v,39);
        Add(v.PrivateValue);
        var limit=t.GetField("Limit");
        Check(limit.IsLiteral&&(int)limit.GetRawConstantValue()==93,"constant");
        var pose=t.GetField("pose");
        pose.SetValue(v,new Vector3(5,6,7));
        Add((int)((Vector3)pose.GetValue(v)).z);
        try{key.GetValue(null);Check(false,"target");}catch(TargetException){checks++;}
        try{key.SetValue(v,"bad");Check(false,"type");}catch(ArgumentException){checks++;}
        Check(key==t.GetField("id")&&key!=group,"stable descriptors");
        var n=(RecordEntry)Activator.CreateInstance(t,new object[]{99});
        var m=(RecordEntry)Activator.CreateInstance(t,new object[]{"custom"});
        Check(n.counter==99&&m.target=="custom"&&v.counter==2,"overloads");
        Check(Activator.CreateInstance(typeof(Gate),true) is Gate,"nonpublic");
        try{Activator.CreateInstance(typeof(Gate));Check(false,"constructor");}catch(MissingMethodException){checks++;}
        Check((int)Activator.CreateInstance(typeof(int))==0,"empty value");
        LabelSpecAttribute.created=0;
        Check(t.IsDefined(typeof(LabelSpecAttribute),false)&&LabelSpecAttribute.created==0,"metadata");
        var tags=(LabelSpecAttribute[])t.GetCustomAttributes(typeof(LabelSpecAttribute),true);
        Check(tags.Length==2&&LabelSpecAttribute.created==2,"attributes");
        foreach(var label in tags){Text(label.label);Add(label.priority);Add(label.Sort);}
        var direct=t.GetCustomAttribute<LabelSpecAttribute>(false);
        Check(direct.label=="entry"&&direct.Sort==3&&direct.range[1]==5&&direct.resource==typeof(RuntimeRecord),"arguments");
        direct.range[0]=100;
        Check(t.GetCustomAttribute<LabelSpecAttribute>(false).range[0]==2,"fresh");
        var entry=t.GetField("target").GetCustomAttribute<LabelSpecAttribute>();
        Check(entry.label=="target"&&entry.resource==typeof(int)&&entry.Sort==14,"field attributes");
        var asset=(RuntimeRecord)ScriptableObject.CreateInstance(direct.resource);
        Check(asset.value==20,"runtime scriptable object");
        Add(asset.value);
        Destroy(asset);
    }
    void Start(){
        try{
            Enums();
            Members();
            complete=true;
        }catch(Exception e){failure=e.Message;}
    }
}
