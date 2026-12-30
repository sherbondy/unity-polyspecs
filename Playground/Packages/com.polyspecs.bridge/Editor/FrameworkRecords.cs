using System;
using System.Linq;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        bool dynamicLambdas;

        void RetainExpressionFactory(Type d)
        {
            if(types["$expressions"]?[Descriptor(d)]!=null)return;
            var fn=typeof(System.Linq.Expressions.Expression<>).MakeGenericType(d);
            var creator=fn.GetMethod("Create",System.Reflection.BindingFlags.Static|System.Reflection.BindingFlags.NonPublic);
            if(creator==null)throw new NotSupportedException("Missing expression factory for "+TypeKey(d));
            typeLiterals.Add(d);
            typeLiterals.Add(fn);
            reflectionQueries.Add("Invoke");
            dynamicTypeLookup=UsesValueContracts=true;
            Observe(fn);
            types["$expressions"]??=new Newtonsoft.Json.Linq.JObject();
            types["$expressions"][Descriptor(d)]=Id(creator);
        }

        void LinkExpressionFactories()
        {
            // Expression.Lambda(Type, ...) and the overloads that infer a
            // delegate signature close Expression<T>.Create at runtime.
            // Include reachable closed delegates even when there is no
            // Lambda<T> call in any of the input assemblies.
            if(!dynamicLambdas)return;
            var delegates=typeLiterals.Concat(runtimeSources).Concat(runtimeTargets).Concat(reflectedTypes)
                .Where(t=>!t.ContainsGenericParameters&&t.BaseType==typeof(MulticastDelegate))
                .Distinct().OrderBy(Descriptor,StringComparer.Ordinal).ToArray();
            foreach(var d in delegates){
                var invoke=d.GetMethod("Invoke");
                if(invoke!=null&&ReflectedShape(invoke))RetainExpressionFactory(d);
            }
        }

        bool needsSites;
        int RetainSite(Type target)
        {
            var site=typeof(System.Runtime.CompilerServices.CallSite<>).MakeGenericType(target);
            var wrapper=typeof(LensSite<>).MakeGenericType(target);
            UsesValueContracts=UsesCollections=UsesExpressions=dynamicTypeLookup=true;
            typeRequests.Add("IsAssignableFrom");
            runtimeSources.Add(site);
            runtimeTargets.Add(typeof(System.Runtime.CompilerServices.CallSite));
            typeLiterals.Add(target);
            reflectionQueries.Add("Invoke");
            var id=Id(wrapper.GetMethod("Create"));
            types["$sites"]??=new Newtonsoft.Json.Linq.JObject();
            types["$sites"][Descriptor(target)]=id;
            return id;
        }

        void LinkSiteFactories()
        {
            if(!needsSites)return;
            foreach(var target in typeLiterals.Concat(runtimeSources).Where(t=>!t.ContainsGenericParameters&&
                typeof(MulticastDelegate).IsAssignableFrom(t)).Distinct().OrderBy(Descriptor,StringComparer.Ordinal).ToArray()){
                var invoke=target.GetMethod("Invoke");
                if(invoke==null||!ReflectedShape(invoke))continue;
                var args=invoke.GetParameters();
                if(args.Length>0&&args[0].ParameterType==typeof(System.Runtime.CompilerServices.CallSite))RetainSite(target);
            }
        }

        bool bindDelegate;
        Type emittingOwner;
        void LinkDelegateSignatures()
        {
            if(!bindDelegate)return;
            var table=new Newtonsoft.Json.Linq.JObject();
            types["$bindDelegates"]=table;
            foreach(var t in typeLiterals.Concat(runtimeSources).Concat(runtimeTargets).Concat(reflectedTypes)
                .Where(t=>typeof(MulticastDelegate).IsAssignableFrom(t)&&!t.ContainsGenericParameters)
                .Distinct().OrderBy(Descriptor,StringComparer.Ordinal).ToArray()){
                var invoke=t.GetMethod("Invoke");
                if(invoke==null)continue;
                var parameters=invoke.GetParameters();
                table[Descriptor(t)]=new Newtonsoft.Json.Linq.JObject{
                    {"args",new Newtonsoft.Json.Linq.JArray(parameters.Select(p=>RuntimeKey(p.ParameterType)))},
                    {"returns",RuntimeKey(invoke.ReturnType)},{"type",RuntimeKey(t)}
                };
                memberRoots.Add(invoke.ReturnType);
                foreach(var p in parameters)memberRoots.Add(p.ParameterType);
            }
        }
        string DelegateFactory(System.Reflection.MethodBase method,string self,string[] args)
        {
            bindDelegate=delegateMetadata=UsesValueContracts=dynamicTypeLookup=true;
            typeRequests.Add("IsAssignableFrom");
            typeRequests.Add("get_IsValueType");
            typeRequests.Add("get_BaseType");
            var p=method.GetParameters();
            bool direct=method.DeclaringType==typeof(System.Reflection.MethodInfo);
            string mode=direct?"method":p[1].ParameterType==typeof(System.Reflection.MethodInfo)?"open":
                p[2].ParameterType==typeof(string)?p[1].ParameterType==typeof(Type)?"static":"instance":"closed";
            return "R.call('System.Reflection.MethodInfo','CreateDelegate',"+(direct?self:"null")+",["+
                string.Join(",",args)+"],"+Quote(mode)+")";
        }

        bool reportedXmlTrust,reportedDataFormat;
        string FrameworkCall(System.Reflection.MethodBase method,bool ctor,string self,string[] args)
        {
            var t=method.DeclaringType;
            var name=method.Name;
            if(t.FullName=="System.Linq.Expressions.Compiler.DelegateHelpers"&&name=="MakeNewCustomDelegate"){
                // The Mono fallback normally emits IL for by-reference or
                // high-arity signatures. Only precompiled player delegates
                // with the exact signature can be used on a Lens.
                UsesExpressions=UsesValueContracts=dynamicTypeLookup=true;
                reflectionQueries.Add("Invoke");
                return "R.call('System.Linq.Expressions.Expression','customDelegate',null,["+args[0]+"])";
            }
            if(t==typeof(System.Reflection.IntrospectionExtensions)&&name=="GetTypeInfo")
                return "("+args[0]+"??(()=>{throw R.exception('type','System.ArgumentNullException')})())";
            if(t==typeof(System.Reflection.TypeInfo)){
                UsesValueContracts=true;
                if(name=="AsType")return self;
                if(name=="get_ImplementedInterfaces"){
                    typeRequests.Add("GetInterfaces");
                    return "R.boxes.typeArray(R.call('System.Type','GetInterfaces',R.boxes.typeKey("+self+"),[]))";
                }
            }
            if(t.IsGenericType&&t.GetGenericTypeDefinition()==typeof(System.Runtime.CompilerServices.CallSite<>)){
                if(name=="Create"){
                    return "R.run("+RetainSite(t.GetGenericArguments()[0])+",["+args[0]+"])";
                }
                if(name=="get_Update")return "("+self+").$update";
            }
            if(t==typeof(System.Runtime.CompilerServices.CallSite)&&name=="Create"){
                needsSites=UsesValueContracts=UsesExpressions=dynamicTypeLookup=true;
                return "R.call('System.Linq.Expressions.Expression','createSite',null,["+string.Join(",",args)+"])";
            }
            if(t==typeof(System.Runtime.CompilerServices.CallSite)&&name=="get_Binder")return "("+self+").$binder";
            if(t.IsGenericType&&t.GetGenericTypeDefinition()==typeof(LensSite<>)){
                var target=t.GetGenericArguments()[0];
                var site=typeof(System.Runtime.CompilerServices.CallSite<>).MakeGenericType(target);
                if(name=="Allocate")
                    return "R.call('System.Linq.Expressions.Expression','site',null,["+string.Join(",",args)+"],["+
                        Quote(Descriptor(target))+","+Quote(Descriptor(site))+","+Id(t.GetMethod("Invoke"))+"])";
                if(name=="InvokeBound")
                    return "R.call('System.Linq.Expressions.Expression','bound',null,["+string.Join(",",args)+"],"+Quote(Descriptor(target))+")";
            }
            if(t.Namespace=="System.Linq.Expressions"&&name=="Compile"&&
               (args.Length==0||args.Length==1&&method.GetParameters()[0].ParameterType==typeof(bool))){
                var call=typeof(LensLambda).GetMethod("Compile");
                UsesValueContracts=UsesExpressions=UsesCollections=dynamicTypeLookup=true;
                return "R.run("+Id(call)+",["+self+"])";
            }
            if(t==typeof(LensLambda)&&name=="Bind"){
                UsesValueContracts=UsesExpressions=UsesCollections=dynamicTypeLookup=true;
                var invoke=Id(t.GetMethod("Invoke"));
                return "R.call('System.Linq.Expressions.LambdaExpression','compile',"+args[0]+",["+args[1]+"],"+invoke+")";
            }

            if(t==typeof(System.Linq.Expressions.Expression)){
                if(name=="Lambda"&&method.IsGenericMethod){
                    RetainExpressionFactory(method.GetGenericArguments()[0]);
                }
                if(name=="Lambda"&&!method.IsGenericMethod)dynamicLambdas=true;
                if(name=="CreateLambda"){
                    return "R.call('System.Linq.Expressions.Expression','factory',null,["+string.Join(",",args)+"])";
                }
            }
            if((t==typeof(Delegate)||t==typeof(System.Reflection.MethodInfo))&&name=="CreateDelegate")
                return DelegateFactory(method,self,args);
            if(t==typeof(System.Xml.Serialization.XmlSerializer)||t==typeof(System.Xml.Serialization.XmlSerializerFactory))
                return SerializerCall(method,ctor,self,args);
            if(t.Assembly==typeof(System.Xml.XmlReader).Assembly){
                // Formatting Mono's message currently calls its code
                // generator. The original serializer still performs the
                // type test and exception wrapping at the same IL sites.
                if(t==typeof(System.Xml.Serialization.XmlSerializationWriter)&&name=="CreateUnknownTypeException"&&
                   method.GetParameters()[0].ParameterType==typeof(Type))
                    return "R.exception('Unexpected XML type '+R.boxes.typeKey("+args[0]+")+'. Retain the type with XmlInclude.','System.InvalidOperationException')";
                if(t.FullName=="System.Xml.Serialization.XmlSerializationGeneratedCode"&&name=="Init")
                    return "("+args[0]+"==null?void 0:(()=>{throw R.exception('XML dynamic assembly unavailable','System.NotSupportedException')})())";
                if(t.FullName=="System.Xml.Serialization.Configuration.XmlSerializerSection"&&name=="get_CheckDeserializeAdvances")return "0";
            }
            if(t.FullName=="System.Configuration.ConfigurationManager"&&name=="GetSection"&&
               emittingOwner==typeof(System.Xml.Serialization.XmlSerializationReader))return "null";
            if(t.IsGenericType&&t.GetGenericTypeDefinition()==typeof(System.Runtime.CompilerServices.ConditionalWeakTable<,>)&&
                name=="GetOrCreateValue"){
                var value=t.GetGenericArguments()[1];
                string factory=value.IsAbstract||value.GetConstructor(Type.EmptyTypes)==null?
                    "{throw R.exception('No default constructor','System.MissingMethodException')}":
                    "("+Activate(value)+")";
                return "R.call('System.Runtime.CompilerServices.ConditionalWeakTable`2','GetOrCreateValue',"+self+",["+args[0]+"],()=>"+factory+")";
            }
            if(t.FullName=="System.RuntimeType"&&name is "op_Equality" or "op_Inequality")
                return "(+("+args[0]+(name=="op_Equality"?"===":"!==")+args[1]+"))";
            if(t.FullName=="System.Reflection.RtFieldInfo"&&name=="UnsafeGetValue")
                return "R.call('System.Reflection.FieldInfo','GetValue',"+self+",["+args[0]+"])";
            if(t==typeof(System.Reflection.AssemblyName)){
                UsesValueContracts=true;
                typeRequests.Add("$assemblies");
                if(name=="get_CultureInfo"||name=="set_CultureName"||name==".ctor"&&args.Length==1){
                    ClockCall(typeof(System.Globalization.CultureInfo),"GetCultures");
                }
                if(name=="get_Version"||name=="set_Version"){
                    var version=typeof(Version);
                    Observe(version);
                    var id=name=="get_Version"?Id(version.GetConstructor(new[]{typeof(int),typeof(int),typeof(int),typeof(int)})):
                        Id(version.GetMethod("ToString",Type.EmptyTypes));
                    return "R.call('System.Reflection.AssemblyName',"+Quote(name)+","+self+",["+string.Join(",",args)+"],"+id+")";
                }
            }
            if(t==typeof(System.Runtime.Serialization.FormatterServices)&&name is "GetUninitializedObject" or "GetSafeUninitializedObject"||
                t==typeof(System.Runtime.CompilerServices.RuntimeHelpers)&&name=="GetUninitializedObject"){
                UsesValueContracts=true;
                typeRequests.Add("$uninitialized");
                return "R.call('System.Type','uninitialized',null,[R.boxes.typeKey("+args[0]+")])";
            }
            if(t==typeof(System.Reflection.TargetInvocationException)&&args.Length==1&&method.GetParameters()[0].ParameterType==typeof(Exception)){
                return "R.call('System.Reflection.TargetInvocationException','.ctor',"+self+
                    ",['Exception has been thrown by the target of an invocation.',"+args[0]+"])";
            }
            if(t.FullName=="Unity.ThrowStub"&&t.Assembly==typeof(Enumerable).Assembly&&name=="ThrowNotSupportedException")
                return "R.run("+Id(method)+",[])";
            // DataSet ships a legacy remoting path in the same methods as
            // its portable XML path. A Lens never instantiates formatter
            // types from a payload, or loads remote assemblies. Keep direct
            // BinaryFormatter calls as export errors.
            if(t.FullName=="System.Runtime.Serialization.Formatters.Binary.BinaryFormatter"&&
               t.Assembly==typeof(object).Assembly&&emittingOwner?.Assembly==typeof(System.Data.DataSet).Assembly&&
               name is ".ctor" or "Serialize" or "Deserialize"){
                if(!reportedDataFormat){
                    reportedDataFormat=true;
                    report.Warn("PS378","System.Data","The Lens supports the XML remoting format. BinaryFormatter remoting throws PlatformNotSupportedException.");
                }
                return "(()=>{throw R.exception('BinaryFormatter remoting is unavailable on a Lens','System.PlatformNotSupportedException')})()";
            }
            // XmlDocument.set_XmlResolver demands full trust only for a
            // non-null resolver. Keep its managed catch and null path. No
            // unrestricted OS or network permission can be granted.
            if(emittingOwner==typeof(System.Xml.XmlDocument)&&t.Assembly==typeof(object).Assembly&&
               (t.FullName=="System.Security.NamedPermissionSet"&&name==".ctor"||
                t.FullName=="System.Security.PermissionSet"&&name=="Demand")){
                if(!reportedXmlTrust){
                    reportedXmlTrust=true;
                    report.Warn("PS379","XmlDocument","Use a null XmlResolver. Assigning a non-null resolver demands full trust and throws SecurityException on a Lens.");
                }
                return "(()=>{throw R.exception('Full trust is unavailable on a Lens','System.Security.SecurityException')})()";
            }
            // Several Mono constructors have identical arity but reverse the
            // message and name positions, or take an optional inner exception.
            // Bind the signature here. A null second argument cannot resolve it.
            bool detail=t==typeof(ObjectDisposedException)||t==typeof(ArgumentException)||
                t==typeof(ArgumentNullException)||t==typeof(ArgumentOutOfRangeException);
            if(detail&&name==".ctor"&&method.IsPublic){
                var signature=method.GetParameters();
                if(signature.Any(p=>p.ParameterType==typeof(object)))ObjectSlot("ToString");
                bool inner=signature.Length>0&&signature.Last().ParameterType==typeof(Exception);
                return "R.call("+Quote(TypeKey(t))+",'.ctor',"+(ctor?"null":self)+",["+
                    string.Join(",",args)+"],"+(inner?"'inner'":"'detail'")+")";
            }
            if(detail&&name is "get_ParamName" or "get_ObjectName" or "get_ActualValue" or "get_Message")
                return "R.call("+Quote(TypeKey(t))+","+Quote(name)+","+self+",[])";
            if((detail||t==typeof(System.Runtime.InteropServices.ExternalException)||t==typeof(SystemException)||t==typeof(Exception))&&
               name==".ctor"&&args.Length==2&&method.GetParameters()[0].ParameterType==typeof(System.Runtime.Serialization.SerializationInfo)){
                UsesValueContracts=true;
                var record=typeof(System.Runtime.Serialization.SerializationInfo);
                var getString=Id(record.GetMethod("GetString"));
                var getInt=Id(record.GetMethod("GetInt32"));
                var getObject=Id(record.GetMethod("GetValue"));
                return "R.call("+Quote(TypeKey(t))+",'deserialize',"+self+",["+args[0]+"],["+getString+","+getInt+","+getObject+"])";
            }
            if((t==typeof(System.Runtime.InteropServices.ExternalException)&&name=="get_ErrorCode")||
               t==typeof(Exception)&&name is "get_HResult" or "set_HResult" or "get_HelpLink" or "set_HelpLink" or "set_Source")
                return "R.call("+Quote(TypeKey(t))+","+Quote(name)+","+self+",["+string.Join(",",args)+"])";
            if((t==typeof(Exception)||detail)&&name=="GetObjectData"){
                UsesValueContracts=true;
                var add=typeof(System.Runtime.Serialization.SerializationInfo).GetMethod("AddValue",
                    new[]{typeof(string),typeof(object),typeof(Type)});
                return "R.call("+Quote(TypeKey(t))+",'GetObjectData',"+self+",["+args[0]+"],"+Id(add)+")";
            }
            if(t.FullName=="System.Runtime.Remoting.RemotingServices"&&t.Assembly==typeof(object).Assembly){
                // There are no transparent or cross-domain proxies in the
                // Lens execution model. Retain the CLR exception for a
                // real-proxy request on an ordinary object.
                if(name=="IsTransparentProxy")return "0";
                if(name=="GetRealProxy"||name=="ProxyCheckCast"&&emittingOwner==typeof(System.Runtime.Serialization.SerializationInfo))
                    return "(()=>{throw R.exception('The object is not a transparent proxy','System.Runtime.Remoting.RemotingException')})()";
            }
            if(t.Assembly==typeof(System.Diagnostics.Trace).Assembly){
                if(t.FullName=="System.Diagnostics.DiagnosticsConfiguration"){
                    // There are no .config files or system-wide switches on a
                    // Lens. Let Mono construct its default listener collection.
                    if(name=="get_SystemDiagnosticsSection"||name=="get_SwitchSettings")return "null";
                    if(name=="get_AutoFlush"||name=="IsInitializing")return "0";
                    if(name=="get_IndentSize")return "4";
                    if(name=="get_UseGlobalLock"||name=="IsInitialized"||name=="CanInitialize")return "1";
                }
                if(t==typeof(System.Diagnostics.Switch)){
                    if(name=="InitializeWithStatus"){
                        var change=t.GetMethod("OnValueChanged",System.Reflection.BindingFlags.Instance|System.Reflection.BindingFlags.NonPublic);
                        string slot=Target(change,"s",true);
                        return "((s)=>{if(s.initialized||s.initializing)return 0;s.initializing=1;try{s.switchValueString=s.defaultValue;R.run("+
                            slot+",[s]);s.initialized=1;return 1}finally{s.initializing=0}})(R.get("+self+"))";
                    }
                }
                if(t==typeof(System.Diagnostics.DefaultTraceListener)&&name is "WriteDebugString" or "WriteMonoTrace")
                    return "R.call('Debug','Log',null,["+args[0]+"])";
                if(t==typeof(System.Diagnostics.Process)&&emittingOwner==typeof(System.Diagnostics.TraceEventCache)){
                    // Process diagnostics describe the single Lens instance.
                    if(name=="GetCurrentProcess")return "({$type:'System.Diagnostics.Process'})";
                    if(name=="get_Id")return "1";
                    if(name=="get_ProcessName")return "(R.doc.host?.productName||'Lens')";
                }
            }
            if(t==typeof(System.Diagnostics.Debugger)&&name=="IsLogging")return "0";
            // Switch only compares this value with its last sweep marker.
            // Sweep weak switch handles on every registration when the VM
            // cannot notify managed code of a GC generation boundary.
            if(t==typeof(GC)&&name=="CollectionCount"&&emittingOwner==typeof(System.Diagnostics.Switch))
                return "(R.traceSweep=((R.traceSweep||0)+1)|0)";
            if(t.FullName=="System.Runtime.Remoting.Messaging.CallContext"&&t.Assembly==typeof(object).Assembly&&
                name is "LogicalGetData" or "LogicalSetData" or "FreeNamedDataSlot"){
                UsesScheduling=true;
                return "R.scheduling.namedLocal("+Quote(name)+","+string.Join(",",args)+")";
            }
            if(t==typeof(System.Runtime.InteropServices.Marshal)&&name=="IsComObject")
                return "("+args[0]+"==null?(()=>{throw R.exception('Object is required','System.ArgumentNullException')})():0)";
            if(t==typeof(System.Runtime.InteropServices.ExternalException)&&args.Length==2&&method.GetParameters()[1].ParameterType==typeof(int))
                return "Object.assign(R.call('System.Runtime.InteropServices.ExternalException','.ctor',"+self+",["+args[0]+"]),{hResult:"+args[1]+"})";
            if(t.Assembly==typeof(System.Xml.XmlDocument).Assembly&&t.FullName=="System.Xml.Serialization.Configuration.XmlSerializerSection"&&name=="get_TempFilesLocation")return "null";
            if(t==typeof(MemoryExtensions)&&name=="EqualsOrdinal"){
                UsesSpans=true;
                return "R.spans.equalsOrdinal("+string.Join(",",args)+")";
            }
            if(t==typeof(System.Globalization.DateTimeFormatInfo)&&name is "get_FullTimeSpanPositivePattern" or "get_FullTimeSpanNegativePattern"){
                UsesCivilTime=UsesInt64=needsDatePatterns=true;
                return "R.civil.call('System.Globalization.DateTimeFormatInfo',"+Quote(name)+","+self+",[])";
            }
            if(t==typeof(TimeSpan)&&name is "Parse" or "ParseExact" or "TryParse" or "TryParseExact"){
                UsesScheduling=UsesInt64=UsesCivilTime=UsesValueContracts=needsDatePatterns=true;
                return "R.run("+Id(method)+",["+string.Join(",",args)+"])";
            }
            if(t==typeof(AppDomain)&&name is "GetData" or "SetData"&&args.Length<=2){
                dynamicTypeLookup=UsesValueContracts=true;
                return "R.call('System.AppDomain',"+Quote(name)+","+self+",["+string.Join(",",args)+"])";
            }
            if(t==typeof(System.Threading.Thread)){
                // The task scheduler runs every continuation to completion
                // on one JavaScript agent. No parallel writes can pass this
                // point and there is no sibling hardware thread to yield to.
                if(name=="MemoryBarrier")return "R.step()";
                if(name=="Yield")return "0";
                if(name=="SpinWait")return "R.step()";
                if(name=="Sleep"&&emittingOwner==typeof(System.Threading.ReaderWriterLockSlim))
                    return "(()=>{throw R.exception('A contended lock cannot block the Lens thread','System.Threading.LockRecursionException')})()";
            }
            if(t==typeof(System.Threading.ReaderWriterLock)){
                if(ctor)return "({$type:'System.Threading.ReaderWriterLock',reads:0,writes:0,sequence:0})";
                if(name is "AcquireWriterLock" or "AcquireReaderLock" or "ReleaseWriterLock" or "ReleaseReaderLock" or
                    "get_IsReaderLockHeld" or "get_IsWriterLockHeld" or "get_WriterSeqNum" or "AnyWritersSince"){
                    UsesScheduling=true;
                    var timeout=args.Length==0?"-1":args[0];
                    if(method.GetParameters().FirstOrDefault()?.ParameterType==typeof(TimeSpan)){
                        UsesInt64=true;
                        timeout="R.call('System.TimeSpan','get_TotalMilliseconds',"+timeout+",[])";
                    }
                    return "R.scheduling.readerWriter("+Quote(name)+","+self+","+timeout+")";
                }
            }
            // Abstract codec bases contain no native storage in a Lens.
            // An IL subclass owns all encoder state and its override table.
            if(!ctor&&name==".ctor"&&args.Length==0&&(t==typeof(System.Text.Decoder)||
                t==typeof(System.Text.Encoder)||t==typeof(System.Text.Encoding)||
                t==typeof(System.Text.EncoderFallback)||t==typeof(System.Text.DecoderFallback)))return "void 0";
            if(t.Assembly==typeof(System.Xml.XmlDocument).Assembly){
                if(t.FullName=="System.Xml.XmlConfiguration.XmlReaderSection"&&name=="get_CollapseWhiteSpaceIntoEmptyString")return "0";
                // Lenses have no app.config or implicit external entity
                // resolver. Opening a URL requires explicit game networking.
                if(t.FullName=="System.Xml.XmlConfiguration.XmlReaderSection"&&name=="get_ProhibitDefaultUrlResolver")return "1";
                if(t.FullName=="System.Xml.XmlDownloadManager"&&(name=="GetStream"||name=="GetStreamAsync"))
                    return "(()=>{throw R.exception('External XML resources require an explicit application resolver','System.Xml.XmlException')})()";
            }
            if(ModuleName(t.Assembly)=="System.Data"&&t.FullName=="System.Data.Common.ADP"&&name=="WrongType")
                return "R.exception('Incompatible data type '+R.boxes.typeKey("+args[0]+"),'System.ArgumentException')";
            return null;
        }

        static bool FrameworkRecord(Type type)
        {
            if (type.IsPrimitive || type.IsEnum || type.IsArray || type.IsByRef || type.IsPointer ||
                typeof(Delegate).IsAssignableFrom(type)) return false;
            var owner = type;
            while (owner.IsNested) owner = owner.DeclaringType;
            if (owner.IsGenericType) owner = owner.GetGenericTypeDefinition();
            // Keep the installed framework's defaults, comparer behavior,
            // exception paths and handling of custom dictionary interfaces.
            if(owner==typeof(System.Collections.Generic.CollectionExtensions))return true;
            if(owner.Assembly==typeof(System.Collections.ObjectModel.ObservableCollection<>).Assembly&&
                owner.FullName=="System.Collections.ObjectModel.EventArgsCache")return true;
            if(owner==typeof(System.Collections.ObjectModel.ObservableCollection<>)||
                owner==typeof(System.Collections.ObjectModel.ReadOnlyObservableCollection<>)||
                owner==typeof(System.Collections.ObjectModel.ReadOnlyDictionary<,>))return true;
            if(owner==typeof(LensLambda)||owner==typeof(LensSite<>)||owner==typeof(System.Runtime.CompilerServices.CallSite<>))return true;
            switch (ModuleName(owner.Assembly))
            {
                case "System.Xml.Linq":
                    return true;
                case "System.Data":
                    return true;
                case "System.Xml":
                    return owner.FullName is not ("System.Xml.Serialization.XmlSerializer" or "System.Xml.Serialization.XmlSerializerFactory");
                case "System.Core":
                    return owner.Namespace is "System.Linq.Expressions" or "System.Dynamic.Utils"||owner.FullName is "System.Runtime.CompilerServices.TrueReadOnlyCollection`1" or "System.Runtime.CompilerServices.ReadOnlyCollectionBuilder`1" or "System.Runtime.CompilerServices.RuntimeOps"||owner.Namespace=="System.Dynamic"||owner.FullName=="System.Linq.Expressions.Compiler.DelegateHelpers"||owner.FullName is "System.Runtime.CompilerServices.CallSiteBinder" or "System.Dynamic.Utils.ContractUtils" or "System.Dynamic.Utils.Error"||owner.FullName is "System.Threading.ReaderWriterLockSlim" or "System.Threading.ReaderWriterCount" or "SR";
                case "System.Numerics":
                    return owner.Namespace is "System.Numerics" or "System.Globalization" or "System.Text" || owner.Name is "SR" or "<PrivateImplementationDetails>";
                case "System":
                    return owner.FullName is "System.InvariantComparer" or "System.ComponentModel.Design.CheckoutException" or "System.Collections.Specialized.BitVector32"||owner.Namespace=="System.Diagnostics"&&owner.Name is "BooleanSwitch" or "TraceSwitch" or "Switch" or "Trace" or "TraceInternal" or "TraceListener" or "TraceEventCache" or "TraceListenerCollection" or "TraceFilter" or "DefaultTraceListener" or "TraceEventType" or "TraceOptions" or "TraceLevel" or "CorrelationManager" or "SourceFilter" or "EventTypeFilter"||owner.Namespace is "System.ComponentModel"||owner.Namespace=="System.ComponentModel.Design"&&owner.IsInterface||owner.FullName is "System.Collections.Specialized.OrderedDictionary" or "System.Collections.Specialized.IOrderedDictionary" or "System.Collections.Specialized.StringDictionary" or "System.SecurityUtils" or "System.ComponentModel.Design.ITypeResolutionService" || owner.Name=="<PrivateImplementationDetails>"||owner.FullName is "System.Text.StringBuilderCache" or
                        "System.Collections.Specialized.NotifyCollectionChangedEventArgs" or
                        "System.Collections.Specialized.ReadOnlyList" or "System.ComponentModel.Design.Serialization.InstanceDescriptor" or
                        "System.ComponentModel.ListChangedEventArgs" or "System.ComponentModel.PropertyChangedEventArgs" or
                        "System.ComponentModel.PropertyChangingEventArgs" or "System.ComponentModel.TypeConverter";
                case "Microsoft.CSharp":
                    return owner.Namespace?.StartsWith("Microsoft.CSharp.RuntimeBinder",StringComparison.Ordinal)==true||
                        owner.FullName is "SR" or "<PrivateImplementationDetails>";
                case "mscorlib":
                    return owner==typeof(System.Reflection.RuntimeReflectionExtensions)||owner.FullName is "System.Marvin" or "System.Collections.CaseInsensitiveComparer" or "System.Collections.IHashCodeProvider" or "System.Collections.CaseInsensitiveHashCodeProvider"||owner==typeof(Version)||owner.Namespace=="System.Diagnostics.Tracing" || owner.FullName is "System.Runtime.Serialization.StreamingContext" or "System.Collections.CompatibleComparer" or "System.Collections.ReadOnlyCollectionBase" or "System.UnitySerializationHolder" or "<PrivateImplementationDetails>" or "Unity.UnitySerializationHolder" or "System.SystemException"||owner.FullName is "System.DateTimeParse" or "System.DateTimeFormat" or "System.Globalization.TimeSpanParse" or "System.Globalization.TimeSpanFormat" or "System.Collections.BitArray" or "System.Collections.Queue" or "System.Collections.Stack" or
                        "System.Collections.CollectionBase" or "Unity.ThrowStub" or "System.DBNull" or "System.Text.StringBuilderCache" or "System.Text.ValueStringBuilder" or
                        "System.Collections.ObjectModel.KeyedCollection`2" or
                        "System.Runtime.Serialization.FormatterConverter" or "System.Runtime.Serialization.SerializationBinder" or
                        "System.Runtime.Serialization.SerializationEntry" or "System.Runtime.Serialization.SerializationInfo" or
                        "System.Runtime.Serialization.SerializationInfoEnumerator" or "System.Runtime.Serialization.IFormatterConverter";
                default: return false;
            }
        }
    }
}
