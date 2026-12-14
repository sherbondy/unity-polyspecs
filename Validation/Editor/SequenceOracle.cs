using System;
using System.IO;
using System.Reflection;
using System.Linq;
using System.Collections.Generic;
using Unity.Mathematics;
using Newtonsoft.Json;
using Rng = Unity.Mathematics.Random;

// Exhaust public draw overloads and compare each output and post-draw state.
// Only simple values go to disk. No reflection or CLR dependency in the Lens.
var methods=typeof(Rng).GetMethods(BindingFlags.Public|BindingFlags.Instance|BindingFlags.DeclaredOnly)
    .Where(m=>m.Name.StartsWith("Next",StringComparison.Ordinal)).OrderBy(m=>m.MetadataToken).ToArray();
var records=new List<object>();
object Pack(object item){
    if(item is bool b)return b?1:0;
    if(item.GetType().IsPrimitive)return item;
    return item.GetType().GetFields(BindingFlags.Public|BindingFlags.Instance).ToDictionary(f=>f.Name,f=>Pack(f.GetValue(item)));
}
object Param(Type t,bool lower,int band){
    if(t==typeof(int))return lower?(band%3==0?int.MinValue+band:-3891):(band%3==2?0:int.MaxValue-band);
    if(t==typeof(uint))return lower?(uint)(band*173):(uint.MaxValue-(uint)band);
    if(t==typeof(float))return lower?-17.33f+band*.01f:34.7f+band*.41f;
    if(t==typeof(double))return lower?-142.923543+band*.34:77.931+band*.14;
    var result=Activator.CreateInstance(t);
    int lane=0;
    foreach(var field in t.GetFields(BindingFlags.Public|BindingFlags.Instance))
        field.SetValue(result,Param(field.FieldType,lower,band+lane++));
    return result;
}
uint[] special={1u,uint.MaxValue,0x80000000u,0x6e624eb7u,17914u,0x327d73au};
int combinations=0;
for(int i=0;i<128;i++){
    uint start=(uint)(i<special.Length?special[i]:i*3769313u);
    string source=i%2==1?"CreateFromIndex":".ctor";
    if(i==1)source=".ctor";
    if(i==7)start=0;
    if(i==9)start=uint.MaxValue-1;
    var rng=source==".ctor"?new Rng(start):Rng.CreateFromIndex(start);
    var init=rng.state;
    var steps=new List<object>();
    foreach(var method in methods){
        var args=method.GetParameters().Select(p=>Param(p.ParameterType,p.Name=="min",i)).ToArray();
        object target=rng;
        var result=method.Invoke(target,args);
        rng=(Rng)target;
        steps.Add(new object[]{method.Name,method.ReturnType.Name,args.Select(Pack).ToArray(),Pack(result),rng.state});
        combinations++;
    }
    records.Add(new object[]{source,start,init,steps});
}
Directory.CreateDirectory("Builds/Tests");
File.WriteAllText("Builds/Tests/random.json",JsonConvert.SerializeObject(records));
return new{streams=records.Count,overloads=methods.Length,draws=combinations};
