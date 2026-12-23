using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Xml;
using System.Xml.Serialization;
using Newtonsoft.Json.Linq;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        readonly HashSet<Assembly> generatedXml = new HashSet<Assembly>();
        readonly HashSet<Type> xmlRoots = new HashSet<Type>();
        bool xmlConstruct,xmlRead,xmlWrite,xmlLinked,xmlVariable,xmlProbe;
        void DiscoverSerializers(List<Instruction> il)
        {
            for(int i=0;i<il.Count;i++){
                if(il[i].operand is not MethodBase method||
                    !(method.DeclaringType==typeof(XmlSerializer)&&method.IsConstructor||
                      method.DeclaringType==typeof(XmlSerializerFactory)&&method.Name=="CreateSerializer"))continue;
                var p=method.GetParameters();
                if(p.Length==0||p[0].ParameterType!=typeof(Type))continue;
                if(p.Length==1&&i>=2&&il[i-1].operand is MethodInfo source&&
                    source.DeclaringType==typeof(Type)&&source.Name=="GetTypeFromHandle"&&
                    il[i-2].code=="ldtoken"&&il[i-2].operand is Type root&&!root.ContainsGenericParameters)
                    xmlRoots.Add(PlayerType(root));
                else xmlVariable=true;
            }
        }

        string SerializerCall(MethodBase method,bool ctor,string self,string[] args)
        {
            var t=method.DeclaringType;
            if(t!=typeof(XmlSerializer)&&t!=typeof(XmlSerializerFactory))return null;
            string name=method.Name;
            typeRequests.Add("$xml");
            UsesValueContracts=true;
            string subject=ctor?"null":self;
            string Call(string op)=>"R.call('System.Xml.Serialization.XmlSerializer',"+Quote(op)+","+subject+",["+string.Join(",",args)+"])";
            if(ctor&&t==typeof(XmlSerializerFactory))return "({$type:'System.Xml.Serialization.XmlSerializerFactory'})";
            if((ctor&&t==typeof(XmlSerializer)||name=="CreateSerializer")&&
               (args.Length==1||args.Length==2&&method.GetParameters()[1].ParameterType==typeof(XmlRootAttribute))&&
               method.GetParameters()[0].ParameterType==typeof(Type)){
                xmlConstruct=true;
                return Call("CreateSerializer");
            }
            if(name=="Serialize"||name=="Deserialize"){
                if(name=="Serialize")xmlWrite=true;else xmlRead=true;
                if(args.Length==(name=="Deserialize"?3:5))return Call(name);
                return "R.run("+Id(method)+",["+self+","+string.Join(",",args)+"])";
            }
            if(name=="CanDeserialize"){xmlProbe=true;return Call(name);}
            if(name.StartsWith("add_",StringComparison.Ordinal)||name.StartsWith("remove_",StringComparison.Ordinal))
                return "R.run("+Id(method)+",["+self+","+args[0]+"])";
            throw new NotSupportedException("XML serializer needs a retained player mapping. "+method);
        }

        // Use the installed Mono profile's own mapping and code generator
        // while building. Compile its completed reader and writer IL through
        // the same pipeline as the player. No code generation on the Lens.
        void LinkSerializers()
        {
            if(xmlLinked||!xmlConstruct&&!xmlRead&&!xmlWrite)return;
            xmlLinked=true;
            const BindingFlags hidden=BindingFlags.NonPublic|BindingFlags.Instance;
            var api=new JObject();
            var records=new JObject();
            types["$xmlCodecs"]=api;
            api["records"]=records;
            if(xmlVariable){
                foreach(var candidate in typeLiterals.Concat(receivers).Where(t=>t.IsVisible&&!t.IsAbstract&&
                    !t.ContainsGenericParameters&&scripts.Contains(t.Assembly)))
                    if(CustomAttributeData.GetCustomAttributes(candidate).Any(a=>a.AttributeType==typeof(XmlTypeAttribute)||
                       a.AttributeType==typeof(XmlRootAttribute)))xmlRoots.Add(PlayerType(candidate));
                report.Warn("PS377","XmlSerializer","Dynamic XML roots need a retained mapping. Construct a serializer with typeof or use XmlRoot on each linked player class.");
            }
            if(xmlRoots.Count==0)return;
            try{
                var roots=xmlRoots.OrderBy(Descriptor,StringComparer.Ordinal).ToArray();
                var generated=XmlSerializer.FromTypes(roots);
                for(int i=0;i<roots.Length;i++){
                    var owner=roots[i];
                    var type=generated[i].GetType();
                    if(!type.Assembly.IsDynamic)throw new NotSupportedException("The editor must supply managed XML readers and writers.");
                    generatedXml.Add(type.Assembly);
                    var importer=new XmlReflectionImporter();
                    var mapping=importer.ImportTypeMapping(owner);
                    var row=new JObject{{"element",mapping.ElementName},{"ns",mapping.Namespace??""}};
                    records[Descriptor(owner)]=row;
                    void RegisterCodec(bool writing){
                        var helper=type.GetMethods(hidden|BindingFlags.DeclaredOnly).Single(m=>m.Name==(writing?"Serialize":"Deserialize"));
                        var method=Read(helper,helper.GetMethodBody()).Select(p=>p.operand).OfType<MethodInfo>().Single(m=>
                            m.DeclaringType.Assembly==type.Assembly&&m.Name.StartsWith(writing?"Write":"Read",StringComparison.Ordinal));
                        var codec=method.DeclaringType;
                        Observe(codec);
                        var ctor=codec.GetConstructor(Type.EmptyTypes)??throw new NotSupportedException(codec.Name+" requires a constructor");
                        var init=codec.BaseType.GetMethods(hidden).Single(m=>m.Name=="Init"&&m.GetParameters().Length==(writing?5:4));
                        row[writing?"write":"read"]=new JObject{
                            {"type",TypeKey(codec)},{"ctor",Id(ctor)},{"init",Id(init)},{"invoke",Id(method)}
                        };
                    }
                    if(xmlProbe)row["probe"]=Id(type.GetMethod("CanDeserialize",new[]{typeof(XmlReader)}));
                    if(xmlWrite)RegisterCodec(true);
                    if(xmlRead)RegisterCodec(false);
                }
                if(xmlWrite){
                    api["flush"]=VirtualSlot(typeof(XmlWriter).GetMethod("Flush",Type.EmptyTypes));
                    var ns=typeof(XmlSerializerNamespaces);
                    api["defaults"]=Id(ns.GetConstructor(Type.EmptyTypes));
                    api["add"]=Id(ns.GetMethod("AddInternal",hidden));
                    api["count"]=Id(typeof(XmlSerializerNamespaces).GetProperty("Count").GetMethod);
                }
            }catch(Exception e){report.Error("PS210","XmlSerializer","Cannot compile XML mapping. "+e.GetBaseException().Message);}
        }
    }
}
