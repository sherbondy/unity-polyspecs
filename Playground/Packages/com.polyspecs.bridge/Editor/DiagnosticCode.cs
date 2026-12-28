using System;
using System.Collections.Generic;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEngine;
using static PolySpecs.Editor.Format;
using Debug = UnityEngine.Debug;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        // The installed engine owns comparisons, typed assertion failures,
        // formatting, per-logger filtering and custom handler dispatch. Stop at
        // the managed/native logging boundary before any native handle is read.
        static readonly Type LogHandlerType=typeof(Debug).Assembly.GetType("UnityEngine.DebugLogHandler");

        static bool DiagnosticRecord(Type t)
        {
            if(t.Assembly!=typeof(Debug).Assembly||t.IsArray||t.IsByRef||t.IsPointer||t.IsEnum)return false;
            return t==typeof(Logger)||t==typeof(ILogger)||t==typeof(ILogHandler)||t==LogHandlerType||
                t.Namespace is "UnityEngine.Assertions" or "UnityEngine.Assertions.Comparers" or "UnityEngine.Assertions.Must";
        }

        static bool LogSink(MethodBase m)=>m.DeclaringType==LogHandlerType&&
            m.IsStatic&&m.Name is "Internal_Log" or "Internal_LogException";

        readonly Dictionary<MethodBase,int> debugCalls=new Dictionary<MethodBase,int>();
        readonly JArray debugTargets=new JArray();

        // Ordinary Log calls can write directly to a standalone host until
        // a script requests the shared ILogger. Then link every reached
        // overload, including the ones visited before the getter.
        string DiagnosticCall(MethodBase method,string args)
        {
            if(LogSink(method)){
                UsesHost=true;
                return "R.call(\"DebugLogHandler\","+Quote(method.Name)+",null,"+args+")";
            }
            if(method.DeclaringType!=typeof(Debug)||!method.IsPublic||!method.IsStatic)return null;
            string name=method.Name;
            if(name is "get_unityLogger" or "get_logger"){
                if(types["$logger"]==null){
                    if(LogHandlerType==null)throw new NotSupportedException("Unity's default log handler is unavailable.");
                    var create=typeof(Logger).GetConstructor(new[]{typeof(ILogHandler)});
                    var output=LogHandlerType.GetConstructor(BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance,
                        null,Type.EmptyTypes,null);
                    if(create==null||output==null)throw new NotSupportedException("Missing default log constructors.");
                    Observe(typeof(Logger));
                    Observe(LogHandlerType);
                    types["$logger"]=new JObject{{"create",Id(create)},{"output",Id(output)},{"calls",debugTargets}};
                    UsesHost=true;
                }
                return "R.call(\"Debug\","+Quote(name)+",null,[])";
            }
            if(name is not ("Log" or "LogWarning" or "LogError" or "LogException" or "LogFormat" or
                "LogErrorFormat" or "LogWarningFormat" or "LogAssertion" or "LogAssertionFormat" or "Assert" or "AssertFormat"))return null;
            HostCall("Debug",name);
            if(!debugCalls.TryGetValue(method,out int slot))debugCalls[method]=slot=debugCalls.Count;
            return "R.call(\"Debug\","+Quote(name)+",null,"+args+","+slot+")";
        }

        void LinkDebugCalls()
        {
            if(types["$logger"]==null||debugTargets.Count==debugCalls.Count)return;
            while(debugTargets.Count<debugCalls.Count)debugTargets.Add(-1);
            foreach(var pair in debugCalls)
                if((int)debugTargets[pair.Value]<0)debugTargets[pair.Value]=Id(pair.Key);
        }
    }
}
