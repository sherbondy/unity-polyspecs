using System;
using UnityEngine;
using System.Collections.Generic;
using System.Reflection;
using Unity.Properties;
[assembly: GeneratePropertyBagsForAssembly]

[GeneratePropertyBag]
public partial class DaybookCatalog
{
    [SerializeField] int quantity = 18;
    [CreateProperty] public int Label { get => quantity-1; set => quantity=value+1; }
    [NonSerialized] public int skip = 7;
    [DontCreateProperty] public int hidden = 3;
}
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class DaybookTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[8];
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

    [AttributeUsage(AttributeTargets.Property | AttributeTargets.Field)]
    sealed class CodeAttribute : Attribute
    {
        public readonly int value;
        public CodeAttribute(int value) => this.value = value;
    }
    [GeneratePropertyBag]
    public partial class Inventory
    {
        [SerializeField] int total = 18;
        [CreateProperty,Code(62)] public int amount { get => total; set => total = Math.Max(0,value); }
        [CreateProperty(ReadOnly=true)] public int ceiling = 80;
        public readonly int capacity = 40;
        public int[] counts = new[] {2,3,7};
        public List<int> prices = new List<int> { 2, 4, 8 };
        public int Read() => total;
    }
    public struct Line
    {
        public int units;
        public int sum { get => units*2; set => units = value/2; }
    }
    void Start()
    {
        var record = new Inventory();
        var field = new ReflectedMemberProperty<Inventory,int>(
            typeof(Inventory).GetField("total",BindingFlags.NonPublic|BindingFlags.Instance),"stock");
        var amount = new ReflectedMemberProperty<Inventory,int>(
            typeof(Inventory).GetProperty("amount"),"amount");
        var ceiling = new ReflectedMemberProperty<Inventory,int>(
            typeof(Inventory).GetField("ceiling"),"ceiling");
        var capacity = new ReflectedMemberProperty<Inventory,int>(
            typeof(Inventory).GetField("capacity"),"capacity");
        Note(field.Name=="stock"); Note(field.IsReadOnly); Note(amount.IsReadOnly);
        Note(ceiling.IsReadOnly); Note(capacity.IsReadOnly);
        Note(field.GetValue(ref record));
        field.SetValue(ref record,22);
        Note(record.Read()); Note(amount.GetValue(ref record));
        amount.SetValue(ref record,-3);
        Note(record.Read()); Note(field.GetValue(ref record));
        Note(amount.HasAttribute<CodeAttribute>());
        Note(amount.GetAttribute<CodeAttribute>().value);
        int exceptions = 0;
        try { capacity.SetValue(ref record,15); }
        catch(InvalidOperationException) { exceptions++; }
        try { ceiling.SetValue(ref record,16); }
        catch(InvalidOperationException) { exceptions++; }
        Note(exceptions); Note(record.capacity); Note(record.ceiling);
        Check(record.amount==0 && record.capacity==40,"Read only");
        End();

        var entry = new Line { units=15 };
        var units = new ReflectedMemberProperty<Line,int>(typeof(Line).GetField("units"),"Quantity");
        var sum = new ReflectedMemberProperty<Line,int>(typeof(Line).GetProperty("sum"),"Total");
        Note(units.GetValue(ref entry)); Note(sum.GetValue(ref entry));
        units.SetValue(ref entry,25); Note(entry.units);
        sum.SetValue(ref entry,101); Note(entry.units); Note(sum.GetValue(ref entry));
        Check(entry.units==50,"Ref mutation");
        End();

        var bag=PropertyBag.GetPropertyBag<Inventory>();
        Note(bag!=null);
        int size=0;
        foreach(var property in bag.GetProperties(ref record)){
            ++size;
            Note(property.IsReadOnly);
            Note(property.Name=="amount");
            if(property.Name=="amount")property.SetValue(ref record,42);
        }
        Note(size); Note(record.Read());
        Check(record.Read()==42,"Property registration");
        End();

        PropertyBag.RegisterArray<int>();
        PropertyBag.RegisterList<int>();
        var seq=record.prices;
        var list=PropertyBag.GetPropertyBag<List<int>>();
        Note(PropertyBag.Exists<List<int>>());
        Note(list is IIndexedProperties<List<int>>);
        int index=0;
        foreach(var property in list.GetProperties(ref seq)){
            Note(((IListElementProperty)property).Index);
            Note(property.Name==index.ToString());
            Note(property.IsReadOnly);
            int current=(int)property.GetValue(ref seq);
            Note(current);
            property.SetValue(ref seq,current+13);
            Note(seq[index++]);
        }
        var values=record.counts;
        var array=PropertyBag.GetPropertyBag<int[]>();
        index=0;
        foreach(var property in array.GetProperties(ref values)){
            Note(property.IsReadOnly);
            Note((int)property.GetValue(ref values));
            property.SetValue(ref values,++index);
        }
        foreach(var value in values)Note(value);
        Check(seq[2]==21,"List update");
        End();

        PropertyBag.RegisterHashSet<int>();
        PropertyBag.RegisterDictionary<string,int>();
        var lookup=new Dictionary<string,int>{{"light",2},{"shade",4}};
        var items=new HashSet<int>{5,8,11};
        foreach(var property in PropertyBag.GetPropertyBag<Dictionary<string,int>>().GetProperties(ref lookup)){
            var pair=(KeyValuePair<string,int>)property.GetValue(ref lookup);
            Note(property.Name==pair.Key); Note(pair.Value);
            Note(property.IsReadOnly);
            Note(((IDictionaryElementProperty<string>)property).Key==pair.Key);
        }
        foreach(var property in PropertyBag.GetPropertyBag<HashSet<int>>().GetProperties(ref items)){
            Note(property.IsReadOnly); Note(((ISetElementProperty<int>)property).Key);
            Note((int)property.GetValue(ref items));
        }
        Check(lookup.Count==2 && items.Count==3,"Registered collections");
        End();

        var indexed=(IIndexedProperties<List<int>>)list;
        Note(indexed.TryGetProperty(ref seq,-1,out var invalid));
        Note(invalid==null);
        Note(indexed.TryGetProperty(ref seq,seq.Count,out invalid));
        Note(invalid==null);
        Note(indexed.TryGetProperty(ref seq,1,out var slot));
        Note((int)slot.GetValue(ref seq));
        slot.SetValue(ref seq,71);
        var another=new List<int>{ 40,50,60 };
        Note((int)slot.GetValue(ref another));
        Note(slot is IProperty<List<int>>);
        Note((object)slot is IProperty<List<string>>);
        Note((object)slot is Property<List<int>,int>);
        Note((object)slot is Property<List<int>,short>);
        Note((object)list is IIndexedProperties<List<string>>);
        Check(seq[1]==71&&another[1]==50,"Index aliases");
        End();

        var keyed=(IKeyedProperties<Dictionary<string,int>,object>)PropertyBag.GetPropertyBag<Dictionary<string,int>>();
        Note((object)keyed is IKeyedProperties<Dictionary<string,int>,string>);
        var named=new Dictionary<string,int>(StringComparer.OrdinalIgnoreCase){{"BREAD",77}};
        Note(keyed.TryGetProperty(ref named,"missing",out var missing));
        Note(missing==null);
        if(keyed.TryGetProperty(ref named,"bread",out var hit)){
            var pair=(KeyValuePair<string,int>)hit.GetValue(ref named);
            Note(pair.Key=="bread");Note(pair.Value);
            Note(hit.Name=="bread");
            Note((object)hit is IDictionaryElementProperty<string>);
            Note((object)hit is IDictionaryElementProperty<int>);
            hit.SetValue(ref named,new KeyValuePair<string,int>("Bread",78));
        }
        Note(named.Count);Note(named["BREAD"]);
        var set=(IKeyedProperties<HashSet<int>,object>)PropertyBag.GetPropertyBag<HashSet<int>>();
        Note(set.TryGetProperty(ref items,11,out var eleven));
        Note(set.TryGetProperty(ref items,12,out var absent));
        int errors=0;
        try { set.TryGetProperty(ref items,"wrong",out _); } catch(InvalidCastException) { errors++; }
        if(eleven!=null){
            Note(((ISetElementProperty<int>)eleven).Key);
            try { eleven.SetValue(ref items,10); } catch(InvalidOperationException) { errors++; }
        }
        Note(errors);
        Check(items.Count==3,"Set lookup");
        End();

        var generated=new DaybookCatalog();
        var catalog=PropertyBag.GetPropertyBag<DaybookCatalog>();
        Note(catalog!=null);
        foreach(var property in catalog.GetProperties(ref generated)){
            Note(property.Name=="quantity");Note(property.Name=="Label");
            Note(property.IsReadOnly);
            if(property.Name=="Label")property.SetValue(ref generated,9);
        }
        Note(generated.Label);
        foreach(var property in bag.GetProperties(ref record)){
            if(property.Name!="amount")continue;
            Note(property.HasAttribute<CodeAttribute>());
            var flag=property.GetAttribute<CodeAttribute>();
            Note(flag?.value??-1);
            Note(flag!=null&&ReferenceEquals(flag,property.GetAttribute<CodeAttribute>()));
        }
        Check(generated.Label==9,"Generated accessors");
        End(); complete=true;
    }
}
