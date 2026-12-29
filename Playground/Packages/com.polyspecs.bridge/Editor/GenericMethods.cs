using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        readonly Dictionary<MethodInfo,JObject> methodDefinitions=new Dictionary<MethodInfo,JObject>();
        readonly HashSet<MethodInfo> closedMethods=new HashSet<MethodInfo>();
        readonly List<Type[]> methodArguments=new List<Type[]>();

        // Only retain complete concrete argument lists. Building a Cartesian
        // product of every type name would root unrelated methods in games.
        readonly Dictionary<string,HashSet<Type>> siteSignatures=new Dictionary<string,HashSet<Type>>(StringComparer.Ordinal);
        bool DiscoverSites(List<Instruction> il)
        {
            // A DLR site carries the statically known argument types in its
            // delegate signature, even when the receiver itself is dynamic.
            var signatures=il.Where(i=>i.operand is MethodInfo {Name:"Invoke"} call&&
                typeof(MulticastDelegate).IsAssignableFrom(call.DeclaringType)&&
                call.GetParameters().FirstOrDefault()?.ParameterType==typeof(System.Runtime.CompilerServices.CallSite))
                .Select(i=>((MethodInfo)i.operand).DeclaringType).Distinct().ToArray();
            if(signatures.Length==0)return false;
            foreach(var token in il)
                if(token.code=="ldstr"&&token.operand is string name){
                    if(!siteSignatures.TryGetValue(name,out var set))siteSignatures[name]=set=new HashSet<Type>();
                    set.UnionWith(signatures);
                }
            return true;
        }

        IEnumerable<Type[]> SiteArguments(MethodInfo method)
        {
            if(!siteSignatures.TryGetValue(method.Name,out var sites))yield break;
            var parameters=method.GetParameters();
            var open=method.GetGenericArguments();
            foreach(var site in sites.OrderBy(Descriptor,StringComparer.Ordinal)){
                var arguments=site.GetMethod("Invoke").GetParameters();
                if(arguments.Length!=parameters.Length+2)continue;
                var closed=new Type[open.Length];
                bool Match(Type pattern,Type value){
                    if(value.ContainsGenericParameters||value.IsPointer||value.IsByRefLike)return false;
                    if(!pattern.ContainsGenericParameters)return true;
                    if(pattern.IsGenericParameter){
                        int index=Array.IndexOf(open,pattern);
                        if(index<0||value.IsByRef||closed[index]!=null&&closed[index]!=value)return false;
                        closed[index]=value;
                        return true;
                    }
                    if(pattern.HasElementType)return value.HasElementType&&Match(pattern.GetElementType(),value.GetElementType());
                    if(!pattern.IsGenericType)return false;
                    var family=pattern.GetGenericTypeDefinition();
                    var candidate=value;
                    if(pattern.IsInterface&&(!value.IsGenericType||value.GetGenericTypeDefinition()!=family))
                        candidate=value.GetInterfaces().FirstOrDefault(t=>t.IsGenericType&&t.GetGenericTypeDefinition()==family);
                    while(candidate!=null&&(!candidate.IsGenericType||candidate.GetGenericTypeDefinition()!=family))candidate=candidate.BaseType;
                    if(candidate==null)return false;
                    var parts=pattern.GetGenericArguments();var sources=candidate.GetGenericArguments();
                    for(int k=0;k<parts.Length;k++)if(!Match(parts[k],sources[k]))return false;
                    return true;
                }
                bool complete=true;
                for(int i=0;i<parameters.Length;i++)complete&=Match(parameters[i].ParameterType,arguments[i+2].ParameterType);
                if(complete&&closed.All(t=>t!=null))yield return closed;
            }
        }

        void DiscoverGenericMethods(List<Instruction> il)
        {
            if(!DiscoverSites(il)&&!il.Any(i=>i.operand is MethodInfo m&&m.Name=="MakeGenericMethod"&&m.DeclaringType==typeof(MethodInfo)))return;
            static int Number(Instruction i)
            {
                if(i.code=="ldc.i4"&&i.operand!=null)return Convert.ToInt32(i.operand);
                return i.code.StartsWith("ldc.i4.",StringComparison.Ordinal)&&int.TryParse(i.code.Substring(7),out int n)?n:-1;
            }
            for(int i=1;i<il.Count;i++){
                if(il[i].code!="newarr"||il[i].operand is not Type t||t!=typeof(Type))continue;
                int n=Number(il[i-1]);
                if(n<=0||n>(il.Count-i-1)/5)continue;
                var args=new List<Type>();
                for(int k=0;k<n;k++){
                    int start=i+1+k*5;
                    if(il[start].code!="dup"||Number(il[start+1])!=k||
                        il[start+2].code!="ldtoken"||il[start+2].operand is not Type arg||
                        arg.IsPointer||arg.IsByRef||arg.IsByRefLike||arg==typeof(void)||arg.ContainsGenericParameters||
                        il[start+3].operand is not MethodInfo convert||convert.DeclaringType!=typeof(Type)||
                        convert.Name!="GetTypeFromHandle"||il[start+4].code!="stelem.ref")break;
                    args.Add(PlayerType(arg));
                }
                if(args.Count==n&&!methodArguments.Any(group=>group.SequenceEqual(args)))
                    methodArguments.Add(args.ToArray());
            }
        }

        // Reflecting serializers, UI models and service containers construct
        // types from a small set of shapes. Preserve correlated arguments
        // (K,V) as a unit. Never multiply every type name by every other name.
        readonly Dictionary<Type,HashSet<Type>> reflectedFactories=new Dictionary<Type,HashSet<Type>>();
        readonly HashSet<Type> concreteTokens=new HashSet<Type>();
        readonly HashSet<Type> contractShapes=new HashSet<Type>();
        readonly HashSet<string> nameParts=new HashSet<string>(StringComparer.Ordinal);

        void DiscoverFactories(List<Instruction> body)
        {
            foreach(var step in body){
                if(step.code=="ldtoken"&&step.operand is Type type&&!type.ContainsGenericParameters)
                    concreteTokens.Add(PlayerType(type));
            }
            if(body.Any(i=>i.operand is MethodInfo m&&m.DeclaringType==typeof(Type)&&m.Name=="GetMethod")&&
               body.Any(i=>i.operand is MethodInfo m&&m.DeclaringType==typeof(string)&&m.Name=="Concat")){
                foreach(var step in body)
                    if(step.code=="ldstr"&&step.operand is string text&&text.Length>0&&text.All(c=>char.IsLetterOrDigit(c)||c=='_'))
                        nameParts.Add(text);
            }
            if(!body.Any(i=>i.operand is MethodInfo m&&m.DeclaringType==typeof(Type)&&m.Name=="MakeGenericType"))return;
            var forms=body.Where(i=>i.code=="ldtoken"&&i.operand is Type t&&t.IsGenericTypeDefinition)
                .Select(i=>PlayerType((Type)i.operand)).Distinct().ToArray();
            foreach(var source in forms){
                if(!reflectedFactories.TryGetValue(source,out var targets))
                    reflectedFactories[source]=targets=new HashSet<Type>();
                foreach(var target in forms)
                    if(target.GetGenericArguments().Length==source.GetGenericArguments().Length&&
                       (scripts.Contains(target.Assembly)||CollectionFamily(target)))
                        targets.Add(target);
            }
        }

        bool ComposedName(MethodInfo method)
        {
            if(nameParts.Count==0)return false;
            foreach(var text in nameParts){
                string key=method.Name;
                if(key.Length<=text.Length)continue;
                if(key.StartsWith(text,StringComparison.Ordinal))key=key.Substring(text.Length);
                else if(key.EndsWith(text,StringComparison.Ordinal))key=key.Substring(0,key.Length-text.Length);
                else continue;
                if(method.DeclaringType.GetMember(key,MemberTypes.Property|MemberTypes.Field,AllMembers).Length!=0)return true;
            }
            return false;
        }

        void LinkFactoryShapes()
        {
            if(reflectedFactories.Count==0)return;
            var shapes=new Queue<Type>(concreteTokens);
            var seen=new HashSet<Type>();
            while(shapes.Count>0){
                var t=shapes.Dequeue();
                if(!seen.Add(t)||t.IsPointer||t.IsByRef||t.IsByRefLike||t.ContainsGenericParameters||t==typeof(void))continue;
                if(t.IsArray){
                    var element=t.GetElementType();
                    if(!element.IsPointer&&!element.IsByRefLike){
                        shapes.Enqueue(element);
                        if(reflectedFactories.ContainsKey(typeof(List<>)))
                            shapes.Enqueue(typeof(List<>).MakeGenericType(element));
                    }
                }
                if(t.IsGenericType){
                    var args=t.GetGenericArguments();
                    foreach(var arg in args)shapes.Enqueue(arg);
                    if(reflectedFactories.TryGetValue(t.GetGenericTypeDefinition(),out var targets)){
                        if(t.IsInterface||CollectionFactory(t))typeLiterals.Add(t);
                        foreach(var target in targets.OrderBy(Descriptor,StringComparer.Ordinal)){
                            Type closed;
                            try{closed=target.MakeGenericType(args);}catch(ArgumentException){continue;}
                            typeLiterals.Add(closed);
                        }
                    }
                }
                if(!scripts.Contains(t.Assembly)||t.IsEnum||typeof(Delegate).IsAssignableFrom(t))continue;
                if(!contractShapes.Add(t)&&!concreteTokens.Contains(t))continue;
                typeLiterals.Add(t);
                // Only follow declarations the program actually queries.
                if(!concreteTokens.Contains(t))continue;
                if(reflectFields)foreach(var f in t.GetFields(Instance))
                    if(f.IsPublic||f.CustomAttributes.Any())shapes.Enqueue(PlayerType(f.FieldType));
                if(reflectProperties)foreach(var p in t.GetProperties(Instance))
                    if(p.GetGetMethod()!=null||p.GetSetMethod()!=null||p.CustomAttributes.Any())shapes.Enqueue(PlayerType(p.PropertyType));
            }
        }

        readonly HashSet<MethodBase> methodLiterals=new HashSet<MethodBase>();
        string MethodToken(MethodBase source)
        {
            // A native call keeps its original binding, while ldtoken
            // refers to the declaration in the reflected player image.
            var method=PlayerMethod(source);
            if(method.DeclaringType!=null&&PlayerType(method.DeclaringType)!=method.DeclaringType)
                method=PlayerMethod(source,true);
            var owner=method.DeclaringType;
            if(owner==null||owner.ContainsGenericParameters||method.ContainsGenericParameters||
               method is MethodInfo m&&!ReflectedShape(m))
                throw new NotSupportedException("Open or pointer method handle: "+method.Name);
            memberRoots.Add(owner);
            typeLiterals.Add(owner);
            typeRequests.Add("$members");
            dynamicTypeLookup=UsesValueContracts=queryParameters=true;
            var generic="null";
            if(method is MethodInfo fn&&fn.IsGenericMethod){
                var types=fn.GetGenericArguments();
                if(!methodArguments.Any(group=>group.SequenceEqual(types)))methodArguments.Add(types);
                foreach(var type in types)memberRoots.Add(type);
                generic=new JArray(types.Select(Descriptor)).ToString(Newtonsoft.Json.Formatting.None);
                method=fn.GetGenericMethodDefinition();
            }
            if(method.IsConstructor)reflectConstructors=constructorLookup=true;
            methodLiterals.Add(method);
            return "({$type:'System.RuntimeMethodHandle',$struct:true,owner:"+Quote(Descriptor(owner))+
                ",token:"+method.MetadataToken+",ctor:"+(method.IsConstructor?"true":"false")+",generic:"+generic+"})";
        }

        // A method handle or a named property on a framework type must
        // call the exact same overload as a statically bound instruction.
        // Do not pull every overload of every engine class into a game
        // just because one object used reflection.
        void NamedBindings(Type type,JArray methods)
        {
            if(!typeLiterals.Contains(type)||type.ContainsGenericParameters)return;
            bool body=FrameworkRecord(type);
            if(!bindings.TryGetValue(TypeKey(type),out var available)&&!body)return;
            var names=body?null:new HashSet<string>(available.Split(' '),StringComparer.Ordinal);
            foreach(var method in type.GetMethods(BindingFlags.Static|BindingFlags.Instance|
                BindingFlags.Public|BindingFlags.DeclaredOnly).OrderBy(m=>m.MetadataToken)){
                if(!ReflectedShape(method))continue;
                bool direct=reflectionQueries.Contains(method.Name)||
                    (PropertyAccessor(method)&&method.Name.Length>4&&
                     (propertyQueries.Contains(method.Name.Substring(4))||literalNames.Contains(method.Name.Substring(4))));
                if(!direct&&(!listMembers||!literalNames.Contains(method.Name)))continue;
                if(!reflected.Add(method))continue;
                bool executable=!method.IsGenericMethod&&(body?direct&&!method.IsAbstract:names.Contains(method.Name));
                if(!body&&executable)Target(method,"null",false);
                methods.Add(MethodDescriptor(method,executable));
            }
        }

        void LiteralMethods(Type type,JArray methods)
        {
            foreach(var info in methodLiterals.OfType<MethodInfo>().Where(m=>m.DeclaringType==type)
                .OrderBy(m=>m.MetadataToken)){
                if(!reflected.Add(info))continue;
                if(!info.IsAbstract&&!info.IsGenericMethodDefinition&&!Compiles(type))Target(info,"null",false);
                methods.Add(MethodDescriptor(info));
            }
        }

        static bool ReflectedShape(MethodInfo method)
        {
            if(method.ReturnType.IsByRef)return false;
            static bool Supported(Type t){
                if(t.IsByRef)t=t.GetElementType();
                return !t.IsByRefLike&&!t.IsPointer;
            }
            return Supported(method.ReturnType)&&method.GetParameters().All(p=>Supported(p.ParameterType));
        }

        JObject MethodDescriptor(MethodInfo m,bool executable=true)
        {
            var parameters=m.GetParameters();
            var row=new JObject{
                {"name",m.Name},{"token",m.MetadataToken},{"flags",(m.IsPublic?16:32)|(m.IsStatic?8:4)},
                {"convention",(int)m.CallingConvention},{"returns",Descriptor(m.ReturnType)},
                {"args",new JArray(parameters.Select(p=>Descriptor(p.ParameterType)))}
            };
            foreach(var p in parameters)memberRoots.Add(p.ParameterType);
            memberRoots.Add(m.ReturnType);
            if(m.IsGenericMethod){
                var args=m.GetGenericArguments();
                foreach(var t in args)memberRoots.Add(t);
                row["generic"]=new JArray(args.Select(Descriptor));
                row["arity"]=args.Length;
                if(m.IsGenericMethodDefinition){
                    row["definitions"]=new JArray();
                    if(executable||FrameworkRecord(m.DeclaringType))methodDefinitions.Add(m,row);
                }
            }
            if(executable&&(!m.IsAbstract||forwarded.Contains(m))&&!m.ContainsGenericParameters){
                var owner=m.DeclaringType;
                if(!forwarded.Contains(m)){
                    EnsureInitializer(owner);
                    if(!m.IsStatic)Observe(owner);
                }
                if(typeof(MulticastDelegate).IsAssignableFrom(owner)&&m.Name=="Invoke")
                    row["delegate"]=true;
                else row["id"]=Id(m);
                if(m.ReturnType!=typeof(void))row["result"]=ValueShape(m.ReturnType);
                row["params"]=new JArray(parameters.Select(p=>{
                    var shape=ValueShape(p.ParameterType);
                    if(p.ParameterType.IsByRef)shape.Add(p.IsOut?2:1);
                    return shape;
                }));
            }
            SignatureFacts(m,row);
            if(m.IsVirtual){
                var slot=m.GetBaseDefinition();
                row["dispatch"]=Descriptor(slot.DeclaringType)+"#"+slot.MetadataToken;
            }
            return row;
        }

        void LinkGenericMethods()
        {
            if(methodDefinitions.Count==0)return;
            var calls=methods.OfType<MethodInfo>().Where(m=>m.IsGenericMethod&&!m.ContainsGenericParameters)
                .ToLookup(m=>m.GetGenericMethodDefinition());
            foreach(var pair in methodDefinitions){
                var definition=pair.Key;
                int count=definition.GetGenericArguments().Length;
                void Record(MethodInfo method){
                    if(!closedMethods.Add(method)||!ReflectedShape(method))return;
                    // Closing a reflected engine method must use the same
                    // call path as taking its method group. A native entry
                    // can lack IL or contain a desktop-only wrapper.
                    if(!method.IsAbstract){
                        if(!Compiles(method.DeclaringType)&&
                            bindings.TryGetValue(TypeKey(method.DeclaringType),out var names)&&
                            names.Split(' ').Contains(method.Name))
                            Target(method,"null",false);
                        else if(ManagedBody(method)==null)return;
                    }
                    ((JArray)pair.Value["definitions"]).Add(MethodDescriptor(method));
                }
                foreach(var existing in calls[definition])Record(existing);
                foreach(var args in methodArguments.Concat(SiteArguments(definition))){
                    if(args.Length!=count)continue;
                    MethodInfo method;
                    try{method=definition.MakeGenericMethod(args);}
                    catch(ArgumentException){
                        var rejected=(JArray)(pair.Value["rejected"]??=new JArray());
                        var tuple=new JArray(args.Select(Descriptor));
                        if(!rejected.Any(item=>JToken.DeepEquals(item,tuple)))rejected.Add(tuple);
                        continue;
                    }
                    Record(method);
                }
            }
        }
    }
}
