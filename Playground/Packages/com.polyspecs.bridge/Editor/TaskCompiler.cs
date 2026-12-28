using System;
using System.Linq;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Threading.Tasks;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal bool UsesTasks {get;private set;}
        internal bool UsesAwaitables {get;private set;}
        bool warnedTaskWorkers;
        internal bool UsesWorkQueue {get;private set;}
        bool warnedWait;
        void WorkQueueCall(Type t,string name,MethodBase method)
        {
            if(t.Namespace!="System.Threading")return;
            bool handles=typeof(System.Threading.WaitHandle).IsAssignableFrom(t)||
                t==typeof(System.Threading.ManualResetEventSlim)||t==typeof(System.Threading.CountdownEvent);
            bool worker=t==typeof(System.Threading.Thread)&&
                name is ".ctor" or "Start" or "Join" or "SetData" or "GetData" or "AllocateDataSlot" or
                    "AllocateNamedDataSlot" or "GetNamedDataSlot" or "FreeNamedDataSlot";
            bool threadLocal=t.IsGenericType&&t.GetGenericTypeDefinition()==typeof(System.Threading.ThreadLocal<>);
            if(!worker&&!threadLocal&&!handles&&t!=typeof(System.Threading.ThreadPool)&&t!=typeof(System.Threading.RegisteredWaitHandle)&&
                t!=typeof(System.Threading.Timer)&&!(t==typeof(System.Threading.CancellationToken)&&name=="get_WaitHandle"))return;
            UsesScheduling=UsesWorkQueue=true;
            if(method.GetParameters().Any(p=>p.ParameterType==typeof(TimeSpan)||p.ParameterType==typeof(long)))UsesInt64=true;
            if(t==typeof(System.Threading.Timer)&&name=="DisposeAsync")TaskEnvironment();
            if(!warnedTaskWorkers&&(worker||t==typeof(System.Threading.ThreadPool)||t==typeof(System.Threading.Timer))){
                report.Warn("PS338",t.Name+"."+name,"Worker delegates run cooperatively. A join can run queued work inline. Keep the work bounded. OS threads, preemption, stack sizing and scheduling priorities are unavailable.");
                warnedTaskWorkers=true;
            }
            if(!warnedWait&&(handles&&name.StartsWith("Wait",StringComparison.Ordinal)||name=="SignalAndWait"||
                handles&&method.IsConstructor&&method.GetParameters().Any(p=>p.ParameterType==typeof(string)))){
                report.Warn("PS338",t.Name+"."+name,"Wait handles are local to one Lens. Poll with zero timeout or await a completion. An unsatisfied synchronous wait cannot block the script thread. Named operating-system handles are unavailable.");
                warnedWait=true;
            }
        }


        static bool StandardBuilder(Type t)
        {
            var type=t.IsGenericType?t.GetGenericTypeDefinition():t;
            return type.DeclaringType==typeof(UnityEngine.Awaitable)&&type.Name.StartsWith("AwaitableAsyncMethodBuilder",StringComparison.Ordinal)||
                type==typeof(AsyncTaskMethodBuilder)||type==typeof(AsyncTaskMethodBuilder<>)||
                type==typeof(AsyncVoidMethodBuilder)||type==typeof(AsyncValueTaskMethodBuilder)||
                type==typeof(AsyncValueTaskMethodBuilder<>)||type==typeof(AsyncIteratorMethodBuilder);
        }

        MethodInfo InterfaceImplementation(Type value,Type contract,string method)
        {
            if(!contract.IsAssignableFrom(value))
                throw new NotSupportedException(value+" does not implement "+contract+".");
            var map=value.GetInterfaceMap(contract);
            for(int i=0;i<map.InterfaceMethods.Length;i++)
                if(map.InterfaceMethods[i].Name==method)return map.TargetMethods[i];
            throw new NotSupportedException("No concrete "+method+" on "+value+".");
        }

        // The configured framework wrappers intentionally carry their
        // closed element type. Resolve the interface at each operation so
        // explicit implementations and boxed enumerators work as usual.
        string AsyncStreamCall(MethodBase m,Type t,string name,string self,string[] args)
        {
            string Slot(Type contract,string member)
            {
                var method=contract.GetMethod(member);
                managedInterfaces.Add(method);
                return VirtualSlot(method).ToString();
            }
            string options="null";
            if(t==typeof(TaskAsyncEnumerableExtensions)){
                var source=m.GetParameters()[0].ParameterType;
                if(source==typeof(IAsyncDisposable))
                    options="["+Slot(source,"DisposeAsync")+"]";
                else{
                    var cursor=source.GetMethod("GetAsyncEnumerator").ReturnType;
                    options="["+Slot(typeof(IAsyncDisposable),"DisposeAsync")+","+
                        Slot(source,"GetAsyncEnumerator")+","+Slot(cursor,"MoveNextAsync")+","+
                        Slot(cursor,"get_Current")+"]";
                }
            }
            return "R.tasks.stream("+Quote(name)+","+self+",["+string.Join(",",args)+"],"+options+")";
        }

        // Resolve the concrete async state machine and awaiter from the
        // closed IL instantiation. The continuation is a normal managed
        // Action. A user-defined awaiter still executes its own method.
        string TaskCall(MethodBase m,Type t,string type,string name,string self,string[] args)
        {
            if(t==typeof(IAsyncResult)&&m is MethodInfo prop&&name!="get_AsyncWaitHandle"){
                UsesScheduling=UsesTasks=UsesCollections=true;
                return "R.tasks.asyncResult("+self+","+Quote(name)+","+VirtualSlot(prop)+")";
            }
            bool engine=t.Assembly==typeof(UnityEngine.Awaitable).Assembly&&
                (type.StartsWith("Awaitable",StringComparison.Ordinal)||type=="MainThreadAwaitable"||
                 type=="BackgroundThreadAwaitable"||type=="AsyncOperationAwaitableExtensions");
            if(!engine&&t.Namespace!="System.Threading.Tasks"&&t.Namespace!="System.Threading.Tasks.Sources"&&
                t.Namespace!="System.Runtime.CompilerServices"&&
                t!=typeof(AggregateException))return null;
            if(!bindings.TryGetValue(type,out var members)||!members.Split(' ').Contains(name))return null;
            bool stream=t==typeof(TaskAsyncEnumerableExtensions)||t==typeof(ConfiguredAsyncDisposable)||
                t.IsGenericType&&(t.GetGenericTypeDefinition()==typeof(ConfiguredCancelableAsyncEnumerable<>)||
                t.GetGenericTypeDefinition()==typeof(ConfiguredCancelableAsyncEnumerable<>.Enumerator));
            if(!stream&&t.Namespace=="System.Runtime.CompilerServices"&&!t.Name.Contains("Await")&&!StandardBuilder(t))return null;
            // TaskExtensions lives in System.Core on some Unity profiles.
            // Prefer the actual player body for any compiled package type.
            if(Compiles(t))return null;
            UsesScheduling=true;
            if(engine)UsesAwaitables=true;
            else UsesTasks=UsesCollections=true;
            if(stream)return AsyncStreamCall(m,t,name,self,args);
            if(StandardBuilder(t)&&(name=="Start"||name=="MoveNext"||name=="AwaitOnCompleted"||name=="AwaitUnsafeOnCompleted")){
                var types=m.GetGenericArguments();
                var state=types.Last();
                var move=InterfaceImplementation(state,typeof(IAsyncStateMachine),"MoveNext");
                if(!Compiles(state))throw new NotSupportedException("The async state machine needs a managed player body.");
                Observe(state);
                int id=Id(move);
                string receiver=state.IsValueType?args.Last():"R.get("+args.Last()+")";
                if(name=="Start"||name=="MoveNext")return "R.scheduling.machine("+id+","+receiver+")";
                var awaiter=types[0];
                var onCompleted=name=="AwaitUnsafeOnCompleted"?
                    InterfaceImplementation(awaiter,typeof(ICriticalNotifyCompletion),"UnsafeOnCompleted"):
                    InterfaceImplementation(awaiter,typeof(INotifyCompletion),"OnCompleted");
                var resumeOnContext=awaiter.Namespace=="System.Runtime.CompilerServices"&&!awaiter.Name.Contains("Configured");
                var callback="R.scheduling.continuation("+id+","+receiver+","+(resumeOnContext?"true":"false")+")";
                var target=awaiter.IsValueType?args[0]:"R.get("+args[0]+")";
                return TranslateCall(onCompleted,false,target,new[]{callback});
            }
            if(engine){
                if(name=="BackgroundThreadAsync")
                    report.Warn("PS338",type+"."+name,"BackgroundThreadAsync resumes cooperatively. Work remains on the Lens script thread.");
                if(name=="FromAsyncOperation"||type=="AsyncOperationAwaitableExtensions")UsesScenes=true;
                var expr="R.awaits.call("+Quote(type)+","+Quote(name)+","+self+",["+string.Join(",",args)+"])";
                var ret=m is MethodInfo mi?mi.ReturnType:t;
                return ret.IsGenericType&&!ret.IsValueType&&ret.Namespace=="UnityEngine"?TypeTag(ret,expr):expr;
            }
            if((name=="Run"||name=="StartNew"||name=="Start"||name.StartsWith("Continue",StringComparison.Ordinal)||name=="FromAsync"||name==".ctor"&&typeof(Task).IsAssignableFrom(t))&&!warnedTaskWorkers){
                report.Warn("PS338",type+"."+name,"Task delegates run cooperatively on the Lens script thread. Avoid blocking waits, parallel work and thread-affine libraries.");
                warnedTaskWorkers=true;
            }
            var parameters=m.GetParameters();
            if(parameters.Any(p=>p.ParameterType==typeof(TimeSpan)))UsesInt64=true;
            var parts=string.Join(",",parameters.Select(p=>TypeKey(p.ParameterType)));
            bool flatten=name=="Run"&&parameters.Length>0&&typeof(Task).IsAssignableFrom(
                parameters[0].ParameterType.GetMethod("Invoke")?.ReturnType);
            bool value=t.IsGenericType||m.IsGenericMethod;
            var result=m is MethodInfo method?method.ReturnType:t;
            if(name=="StartNew"||name.StartsWith("Continue",StringComparison.Ordinal)||name=="FromAsync"||name=="Run")
                value=result.IsGenericType;
            var options=(value?1:0)|(flatten?2:0);
            var blank=t.IsGenericType&&t.GetGenericTypeDefinition()==typeof(ValueTask<>)
                ?","+Default(t.GetGenericArguments()[0]):"";
            if(parameters.Length==2&&parameters[0].ParameterType.Namespace=="System.Threading.Tasks.Sources"&&
                name==".ctor"){
                var source=parameters[0].ParameterType;
                var slots=new[]{"GetStatus","GetResult","OnCompleted"}.Select(n=>{
                    var contract=source.GetMethod(n);
                    if(contract==null)throw new NotSupportedException("Missing value task source contract "+n);
                    managedInterfaces.Add(contract);
                    return VirtualSlot(contract);
                }).ToArray();
                if(blank.Length==0)blank=",null";
                blank+=",["+string.Join(",",slots)+"]";
            }
            if(name=="FromAsync"){
                var slot=VirtualSlot(typeof(IAsyncResult).GetMethod("get_IsCompleted"));
                blank=",null,["+slot+"]";
            }
            if(name=="get_Factory")blank=","+Quote(RuntimeKey(result));
            var call="R.tasks.call("+Quote(type)+","+Quote(name)+","+self+",["+string.Join(",",args)+"],"+
                Quote(parts)+","+options+blank+")";
            // These native generic families share implementations. Retain the
            // exact closed type for CLR casts and reference-array stores.
            if(result.IsGenericType&&result.Namespace=="System.Threading.Tasks"&&!result.IsValueType)
                return TypeTag(result,call);
            if(result.IsArray)return TypeTag(result,call);
            return call;
        }
    }
}
