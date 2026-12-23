using System;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        // Run Unity's own ZipArchive, entry streams, GZipStream and
        // DeflateStream. Only the adapter around Mono's zlib handle and
        // pinned byte buffers needs a host implementation on SPECS.
        static bool CompressionRecord(Type t)
        {
            if(t.Namespace!="System.IO.Compression")return false;
            if(t.Assembly==typeof(System.IO.Compression.ZipArchive).Assembly)return true;
            for(;t!=null;t=t.DeclaringType){
                if(t==typeof(System.IO.Compression.DeflateStream)||t==typeof(System.IO.Compression.GZipStream)||
                   t.Assembly==typeof(System.IO.Compression.DeflateStream).Assembly&&t.Name=="DeflateStreamNative")
                    return true;
            }
            return false;
        }

        static bool CompressionBody(MethodBase m)
        {
            var t=m.DeclaringType;
            if(t==typeof(System.IO.Compression.DeflateStream))
                return m.Name is "ReadInternal" or "WriteInternal" or "BeginRead" or "BeginWrite" or "EndRead" or "EndWrite";
            return t.FullName=="System.IO.Compression.DeflateStreamNative"&&CompressionRecord(t)&&
                (m.IsStatic?m.Name=="Create":m.Name is "Dispose" or "Flush");
        }

        internal Newtonsoft.Json.Linq.JArray CompressionSlots {get;private set;}
        string CompressionMethod(MethodBase method)
        {
            if(!CompressionBody(method))return null;
            string name=method.Name;
            if(name.StartsWith("Begin",StringComparison.Ordinal)||name.StartsWith("End",StringComparison.Ordinal))
                return StreamScheduler(method);
            if(CompressionSlots==null){
                int Slot(string n)=>VirtualSlot(typeof(Stream).GetMethod(n,new[]{typeof(byte[]),typeof(int),typeof(int)}));
                CompressionSlots=new Newtonsoft.Json.Linq.JArray(Slot("Read"),Slot("Write"));
            }
            var args=method.GetParameters();
            int size=name=="Dispose"?1:name=="Flush"?0:3;
            if(args.Length!=size||name.EndsWith("Internal",StringComparison.Ordinal)&&args[0].ParameterType!=typeof(byte[]))
                throw new NotSupportedException("Unexpected Unity stream method "+method);
            return "function(R,a){R.step();return R.compression("+Quote(name)+",a);}";
        }

        internal bool UsesFileStreams {get;private set;}
        static bool FileMethod(MethodBase m)
        {
            if(m.DeclaringType!=typeof(File)||!m.IsStatic)return false;
            var name=m.Name;
            return name.StartsWith("Open",StringComparison.Ordinal)||name.StartsWith("Create",StringComparison.Ordinal)||
                name.Contains("Lines")||name=="AppendText"||name.EndsWith("Async",StringComparison.Ordinal)||
                name.Contains("Text")&&m.GetParameters().Any(p=>p.ParameterType==typeof(Encoding))||
                !m.IsPublic&&ManagedBody(m)!=null;
        }

        static bool HostStreamMethod(MethodBase m)=>TransportMethod(m)||CompressionBody(m)||
            m.DeclaringType==typeof(FileStream)&&!m.IsStatic||
            m.DeclaringType==typeof(Stream)&&m.Name is "BeginEndReadAsync" or "BeginEndWriteAsync" or
                "BeginRead" or "EndRead" or "BeginWrite" or "EndWrite";

        static bool FilePathConstructor(Type[] pars)
        {
            if(pars.Length==7)return pars[0]==typeof(string)&&pars[1]==typeof(FileMode)&&
                pars[2]==typeof(FileAccess)&&pars[3]==typeof(FileShare)&&pars[4]==typeof(int)&&
                pars[5]==typeof(bool)&&(pars[6]==typeof(bool)||pars[6]==typeof(FileOptions));
            return pars.Length>=2&&pars.Length<=6&&pars[0]==typeof(string)&&
                (pars.Length<3||pars[2]==typeof(FileAccess))&&
                (pars.Length!=6||pars[5]==typeof(FileOptions)||pars[5]==typeof(bool));
        }
        string FileBody(MethodBase m)
        {
            if(m.DeclaringType!=typeof(FileStream)||m.IsStatic)return null;
            Storage??=new Newtonsoft.Json.Linq.JObject();
            UsesFileStreams=UsesInt64=true;
            var pars=m.GetParameters().Select(p=>p.ParameterType).ToArray();
            var name=m.Name;
            // The profile uses two internal constructors to control path
            // disclosure. Neither form passes an operating-system handle.
            if(m.IsConstructor&&pars.Length==7&&FilePathConstructor(pars)){
                var flag=pars[6]==typeof(bool)?"true":"false";
                var values=pars[6]==typeof(bool)?"a.slice(0,7)":"a.slice(0,6).concat(a[7])";
                return "function(R,a){R.step();return R.fileStreams.call('.ctor',"+values+","+flag+");}";
            }
            if(m.IsConstructor&&!FilePathConstructor(pars)||
                name is "get_Handle" or "get_SafeFileHandle")
                throw new NotSupportedException("Use game file paths. Lens storage has no OS file handles or file security descriptors.");
            if(name is "BeginRead" or "BeginWrite" or "EndRead" or "EndWrite" or "FlushAsync" or "ReadAsync" or "WriteAsync"){
                // Stream's default asynchronous path reaches the same virtual
                // byte I/O operations, including overrides in derived types.
                var method=typeof(Stream).GetMethod(name,pars);
                if(method!=null)return "function(R,a){R.step();return R.run("+Id(method)+",a);}";
            }
            if(!m.IsConstructor&&name is not ("get_CanRead" or "get_CanWrite" or "get_CanSeek" or "get_IsAsync" or
                "get_Name" or "get_Length" or "get_Position" or "set_Position" or "ReadByte" or "WriteByte" or "Read" or
                "Write" or "Seek" or "SetLength" or "Flush" or "Lock" or "Unlock" or "Dispose"))
                throw new NotSupportedException("Unsupported file stream operation "+name);
            return "function(R,a){R.step();return R.fileStreams.call("+Quote(name)+",a,"+
                (pars.Length==6&&pars[5]==typeof(bool)?"true":"false")+");}";
        }

        internal bool UsesLatin1 {get;private set;}
        internal static string Latin1BestFit()
        {
            // Read the installed player profile once. Store only deviations
            // from the normal question-mark fallback as code-unit pairs.
            var table=new char[65536];
            for(int i=0;i<table.Length;i++)table[i]=(char)i;
            byte[] bytes=Encoding.GetEncoding(28591).GetBytes(table);
            if(bytes.Length!=table.Length)throw new NotSupportedException("Unexpected Latin-1 conversion table size.");
            var pairs=new StringBuilder();
            for(int i=256;i<table.Length;i++)if(bytes[i]!=63)pairs.Append(table[i]).Append((char)bytes[i]);
            return pairs.ToString();
        }

        internal bool UsesTextConversion {get;private set;}
        void TaskEnvironment()=>UsesScheduling=UsesTasks=UsesCollections=true;

        // The framework's default Stream APM implementation queues work on
        // the CLR thread pool. Supply that boundary cooperatively. Method
        // slots still resolve Begin/End and Read/Write on the actual stream.
        string StreamScheduler(MethodBase method)
        {
            if(method.DeclaringType!=typeof(Stream)&&method.DeclaringType!=typeof(System.IO.Compression.DeflateStream))return null;
            var name=method.Name;
            if(name is not ("BeginEndReadAsync" or "BeginEndWriteAsync" or "BeginRead" or "EndRead" or "BeginWrite" or "EndWrite"))
                return null;
            TaskEnvironment();
            var op=name.Contains("Read")?"Read":"Write";
            string slots="";
            if(name.EndsWith("Async",StringComparison.Ordinal)){
                var begin=typeof(Stream).GetMethod("Begin"+op);
                var end=typeof(Stream).GetMethod("End"+op);
                slots=","+VirtualSlot(begin)+","+VirtualSlot(end);
            }else if(name.StartsWith("Begin",StringComparison.Ordinal))
                slots=","+VirtualSlot(typeof(Stream).GetMethod(op,new[]{typeof(byte[]),typeof(int),typeof(int)}));
            return "function(R,a){R.step();return R.tasks.io("+Quote(name)+",a"+slots+");}";
        }

        string LazyCall(MethodBase method,Type type,string name,string self,string[] args,bool ctor)
        {
            if(!type.IsGenericType||type.GetGenericTypeDefinition()!=typeof(Lazy<>))return null;
            TaskEnvironment();
            if(name==".ctor"&&ctor){
                // Resolve the open constructor. Lazy<bool>(bool) and the
                // value overload look identical after type substitution.
                var open=typeof(Lazy<>).GetConstructors().Single(m=>m.MetadataToken==method.MetadataToken);
                var pars=open.GetParameters();
                var value=type.GetGenericArguments()[0];
                var first=pars.FirstOrDefault()?.ParameterType;
                string mode="2",form="default",input="null";
                if(first!=null&&first.IsGenericParameter){
                    form="value";input=args[0];
                }else{
                    var last=pars.LastOrDefault()?.ParameterType;
                    if(last==typeof(LazyThreadSafetyMode))mode=args.Last();
                    else if(last==typeof(bool))mode="("+args.Last()+"?2:0)";
                    if(first!=null&&first.IsGenericType&&first.GetGenericTypeDefinition()==typeof(Func<>)){
                        form="factory";input=args[0];
                    }else if(value.IsValueType||!value.IsAbstract&&value.GetConstructor(Type.EmptyTypes)!=null)
                        input="()=>("+Activate(value)+")";
                }
                return "R.tasks.makeLazy("+Quote(form)+","+mode+","+input+")";
            }
            if(!method.IsStatic&&name is ("get_Value" or "get_IsValueCreated" or "ToString"))
                return "R.tasks.readLazy("+Quote(name)+","+self+")";
            throw new NotSupportedException("Lazy member "+method);
        }

        string SystemIOCall(MethodBase m,Type t,string name,string self,string[] args,bool ctor)
        {
            var input="["+string.Join(",",args)+"]";
            if(FileMethod(m)){
                if(m.GetParameters().Any(p=>p.ParameterType.FullName is "System.Security.AccessControl.FileSecurity" or "System.Security.AccessControl.FileSystemRights"))
                    throw new NotSupportedException("Lens files have no OS file security descriptors.");
                return "R.run("+Id(m)+","+input+")";
            }
            if((t.FullName=="System.Text.EncodingHelper"&&name=="get_UTF8Unmarked"||
                t==typeof(StreamWriter)&&name=="get_UTF8NoBOM")&&t.Assembly==typeof(object).Assembly){
                UsesTextConversion=UsesValueContracts=true;
                return "R.textConversion(\"UTF8Encoding\",\".ctor\",null,[false,true])";
            }
            if(t==typeof(MarshalByRefObject)&&name==".ctor"&&!ctor)return "void 0";
            if(t==typeof(Environment)&&name=="GetResourceString"){
                if(m.GetParameters().Last().ParameterType!=typeof(object[]))return args[0];
                UsesManagedText=true;
                return "R.call(\"System.String\",\"Format\",null,"+input+")";
            }
            if(t==typeof(decimal)&&name=="GetBytes"){
                UsesDecimal=UsesInt64=true;
                return "R.decimal.store(R.get("+args[0]+"),"+args[1]+")";
            }
            if(t==typeof(Buffer)&&name is "BlockCopy" or "InternalBlockCopy" or "ByteLength" or "_ByteLength" or "GetByte" or "SetByte" or "MemoryCopy"){
                EnableAddresses();
                pinArrays=UsesValueContracts=true;
                return "R.pointers.buffer("+Quote(name)+","+input+")";
            }
            if(t==typeof(SemaphoreSlim)&&
                (m.IsPublic||name=="Dispose")){
                TaskEnvironment();
                if(name=="get_AvailableWaitHandle")UsesWorkQueue=true;
                if(m.GetParameters().Any(p=>p.ParameterType==typeof(TimeSpan)))UsesInt64=true;
                return "R.tasks.semaphore("+Quote(name)+","+(ctor?"null":self)+","+input+")";
            }
            if(t==typeof(LazyInitializer)&&name=="EnsureInitialized"){
                TaskEnvironment();
                var pars=m.GetParameters();
                var value=m.GetGenericArguments()[0];
                bool factory=!pars.Last().ParameterType.IsByRef;
                bool flag=pars.Length>=3&&pars[1].ParameterType==typeof(bool).MakeByRefType();
                string init;
                if(factory)init="R.broadcast("+args.Last()+",[])";
                else if(value.IsValueType)init=Default(value);
                else {
                    var construct=value.GetConstructor(Type.EmptyTypes);
                    if(construct==null)throw new NotSupportedException("No default constructor for "+value);
                    init=TranslateCall(construct,true,"null",Array.Empty<string>());
                }
                return "R.tasks.lazy("+input+","+(flag?"true":"false")+",()=>"+init+")";
            }
            if(t.Assembly==typeof(Task).Assembly&&t.FullName=="System.Threading.Tasks.TaskToApm"&&name is "Begin" or "End"){
                TaskEnvironment();
                return "R.tasks.io("+Quote(name)+","+input+")";
            }
            if(t==typeof(Task)&&name=="FromCancellation"){
                TaskEnvironment();
                return "R.tasks.cancelled("+(m.IsGenericMethod?"true":"false")+","+args[0]+")";
            }
            bool encoding=t==typeof(Encoding)||t==typeof(UTF8Encoding)||t==typeof(UnicodeEncoding)||
                t==typeof(UTF32Encoding)||t==typeof(ASCIIEncoding)||t.FullName=="System.Text.Latin1Encoding";
            bool converter=t==typeof(Decoder)||t==typeof(Encoder)||t.FullName is "System.Text.EncoderNLS" or "System.Text.DecoderNLS";
            bool fallback=t==typeof(EncoderFallback)||t==typeof(DecoderFallback)||t==typeof(DecoderExceptionFallback)||
                t==typeof(EncoderExceptionFallback)||t==typeof(DecoderReplacementFallback)||t==typeof(EncoderReplacementFallback);
            if(!encoding&&!converter&&!fallback)return null;
            var key=TypeKey(t);
            if(!bindings.TryGetValue(key,out var members)||!members.Split(' ').Contains(name)){
                if(!encoding||!bindings["System.Text.Encoding"].Split(' ').Contains(name))return null;
            }
            UsesTextConversion=UsesValueContracts=true;
            // Cached encodings are returned through Encoding's static members,
            // but array stores, type tests and overloads see the concrete type.
            if(encoding){
                if(name=="GetEncoding")UsesLatin1=true;
                foreach(var source in new[]{typeof(UTF8Encoding),typeof(UnicodeEncoding),typeof(UTF32Encoding),typeof(ASCIIEncoding),
                    typeof(Encoding).Assembly.GetType("System.Text.Latin1Encoding")})
                    if(source!=null)runtimeSources.Add(source);
            }
            runtimeSources.Add(t);
            var parameters=m.GetParameters();
            bool pointer=parameters.Any(p=>p.ParameterType.IsPointer);
            bool span=parameters.Any(p=>p.ParameterType.IsByRefLike)||m is MethodInfo mi&&mi.ReturnType.IsByRefLike;
            if(pointer)EnableAddresses();
            if(span)UsesSpans=true;
            var mode=pointer?"pointer":span?"span":"array";
            return "R.textConversion("+Quote(t.Name)+","+Quote(name)+","+
                (ctor||m.IsStatic?"null":self)+","+input+","+Quote(mode)+")";
        }
    }
}
