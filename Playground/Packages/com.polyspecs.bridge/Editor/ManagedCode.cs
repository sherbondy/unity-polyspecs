using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using UnityEditor.Compilation;
using Newtonsoft.Json.Linq;
using UnityEngine;
using Assembly = System.Reflection.Assembly;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal void CaptureTypes(Action capture)
        {
            var previous = Format.compiled;
            try { Format.compiled=scripts;capture(); }
            finally { Format.compiled=previous; }
        }

        readonly HashSet<string> literalNames = new HashSet<string>(StringComparer.Ordinal);
        readonly HashSet<Type> typeLiterals = new HashSet<Type>();
        readonly HashSet<Assembly> initializedModules = new HashSet<Assembly>();
        readonly HashSet<MethodInfo> reflected = new HashSet<MethodInfo>();
        readonly HashSet<Type> reflectedTypes = new HashSet<Type>();
        readonly HashSet<string> reflectionQueries = new HashSet<string>();
        bool dynamicTypeLookup;
        MethodBase translating;
        readonly Dictionary<MethodBase,string> signatures = new Dictionary<MethodBase,string>();

        // Only consider code referenced by a player assembly. Neither editor
        // tools nor the contents of unrelated projects enter the compiler.
        // Discovering a library never roots its code or invokes its initializer.
        // Native-facing assemblies also contain ordinary managed data.
        // Lower their IL directly when their storage is serializable managed
        // fields, and no native representation is registered for the type.
        readonly Dictionary<Type,bool> recordTypes = new Dictionary<Type,bool>();
        internal bool Compiles(Type type)
        {
            if(scripts.Contains(type.Assembly))return true;
            if(recordTypes.TryGetValue(type,out var lower))return lower;
            lower=ManagedRecord(type);
            recordTypes.Add(type,lower);
            return lower;
        }
        bool ManagedRecord(Type type)
        {
            // Managed yield instructions inspect the player clock through
            // Time. Compile their predicates, reset behaviour and timeout
            // callbacks from the installed Unity version.
            if(type==typeof(CustomYieldInstruction)||type==typeof(WaitForSecondsRealtime)||
                type==typeof(WaitUntil)||type==typeof(WaitWhile))return true;
            if(type.IsGenericType){
                var definition=type.GetGenericTypeDefinition();
                return definition==typeof(LinkedList<>)||definition==typeof(LinkedListNode<>)||
                    definition==typeof(LinkedList<>.Enumerator);
            }
            // uGUI contains ordinary managed helpers in addition to Unity
            // object components. Use their own bodies and static state.
            if(type.Assembly==typeof(UnityEngine.UI.Graphic).Assembly && !type.IsInterface&&!type.IsEnum&&
                !type.IsArray&&!type.IsPointer&&!type.IsByRef&&!typeof(Delegate).IsAssignableFrom(type)&&
                !typeof(UnityEngine.Object).IsAssignableFrom(type)&&!bindings.ContainsKey(TypeKey(type)))return true;
            if(type.IsPrimitive||type.IsEnum||type.IsAbstract||type.IsPointer||type.IsByRef||type.IsArray||
                type.ContainsGenericParameters||!type.IsSerializable||typeof(UnityEngine.Object).IsAssignableFrom(type)||
                typeof(Delegate).IsAssignableFrom(type)||
                !type.Assembly.GetName().Name.StartsWith("UnityEngine.",StringComparison.Ordinal)||
                bindings.ContainsKey(TypeKey(type)))return false;
            var fields=type.GetFields(Instance);
            return fields.Length>0&&fields.All(f=>!f.FieldType.IsPointer&&f.FieldType!=typeof(IntPtr)&&
                f.FieldType!=typeof(UIntPtr)&&(f.IsPublic||f.IsDefined(typeof(SerializeField),true)));
        }
        void DiscoverPlayerCode()
        {
            var names = sourceNames;
            // Graphics implemented by a managed package can own their vertex
            // streams, layout and materials. Keep their player code above the
            // standard uGUI boundary like a custom Graphic in Assets.
            var graphicModules = new HashSet<string>(UnityEditor.TypeCache.GetTypesDerivedFrom<UnityEngine.UI.Graphic>()
                .Select(t=>t.Assembly).Where(a=>a!=typeof(UnityEngine.UI.Graphic).Assembly)
                .Select(a=>a.GetName().Name),StringComparer.Ordinal);
            var plugins = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            bool GamePath(string path)
            {
                if (path.StartsWith("Assets/", StringComparison.Ordinal)) return true;
                if (!path.StartsWith("Packages/", StringComparison.Ordinal)) return false;
                var package = path.Split('/')[1];
                return !package.StartsWith("com.unity.", StringComparison.Ordinal) &&
                       !package.StartsWith("com.polyspecs.", StringComparison.Ordinal);
            }
            foreach (var player in CompilationPipeline.GetAssemblies(AssembliesType.Player))
            {
                if (player.sourceFiles.Any(GamePath) || graphicModules.Contains(player.name)) names.Add(player.name);
                foreach (var reference in player.compiledAssemblyReferences)
                    if (GamePath(reference) && reference.EndsWith(".dll", StringComparison.OrdinalIgnoreCase))
                        plugins.Add(Path.GetFileNameWithoutExtension(reference));
            }
            foreach (var assembly in AppDomain.CurrentDomain.GetAssemblies())
            {
                if (assembly.IsDynamic || !PlayerSource(assembly)) continue;
                var name = assembly.GetName().Name;
                if (names.Contains(name) || plugins.Contains(name) &&
                    assembly != typeof(object).Assembly && !name.StartsWith("System.", StringComparison.Ordinal) &&
                    !name.StartsWith("UnityEditor", StringComparison.Ordinal) && !name.StartsWith("UnityEngine", StringComparison.Ordinal))
                    scripts.Add(assembly);
            }
        }

        void DiscoverCalls(List<Instruction> il)
        {
            foreach (var step in il)
            {
                if (step.operand is MethodBase method)
                {
                    NoteCall(method,"seen");
                    var owner=method.DeclaringType;
                    if (owner==typeof(Type) && (method.Name=="GetMethod" || method.Name=="GetType" || method.Name=="get_Assembly") ||
                        owner==typeof(Assembly) || owner==typeof(AppDomain))
                    {
                        dynamicTypeLookup=true;
                        if(method.Name=="GetMethod")
                            foreach (var item in il)
                                if (item.operand is string name && item.code=="ldstr") reflectionQueries.Add(name);
                    }
                }
                else if (step.operand is Type type && step.code=="ldtoken") typeLiterals.Add(type);
                else if (step.operand is string s && step.code=="ldstr" && s.Length>0 && s.Length<=1024)
                    literalNames.Add(s.Split(',')[0].Trim());
            }
        }

        // Preserve the same five startup phases for libraries reached from
        // game code. Keep these callbacks distinct from C# static constructors.
        void LinkManagedCode()
        {
            var modules = methods.Select(m=>Player(m.DeclaringType.Assembly)).Where(scripts.Contains)
                .Distinct().Where(asm=>initializedModules.Add(asm)).ToArray();
            if (modules.Length!=0)
            {
                var startup = modules.SelectMany(a=>a.GetTypes()).SelectMany(t=>t.GetMethods(BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Static|BindingFlags.DeclaredOnly))
                    .Where(m=>!m.ContainsGenericParameters && m.GetParameters().Length==0 &&
                        m.IsDefined(typeof(RuntimeInitializeOnLoadMethodAttribute),false))
                    .OrderBy(m=>m.DeclaringType.FullName,StringComparer.Ordinal).ThenBy(m=>m.MetadataToken);
                foreach (var callback in startup)
                {
                    var phase=callback.GetCustomAttribute<RuntimeInitializeOnLoadMethodAttribute>().loadType.ToString();
                    types["$startup"]??=new JObject();
                    types["$startup"][phase]??=new JArray();
                    EnsureInitializer(callback.DeclaringType);
                    ((JArray)types["$startup"][phase]).Add(Id(callback));
                }
            }
            if(!dynamicTypeLookup)return;
            var wanted = new HashSet<Type>(typeLiterals.Select(PlayerType));
            foreach (var asm in scripts.Where(a=>!playerCopies.ContainsKey(a)))
            {
                foreach(var text in literalNames)
                {
                    if(text.Length==0||text.IndexOfAny(new[]{'[',']','*','&','\\','\0'})>=0)continue;
                    var t=asm.GetType(text,false,false);
                    if(t!=null)wanted.Add(t);
                }
            }
            foreach (var asm in initializedModules)
                foreach(var type in asm.GetTypes())
                    if (type.IsDefined(typeof(UnityEngine.Scripting.PreserveAttribute),false)) wanted.Add(type);
            foreach (var type in wanted.OrderBy(TypeKey,StringComparer.Ordinal))
            {
                if(type.ContainsGenericParameters || type.IsPointer || type.IsByRef)continue;
                var key=RuntimeKey(type);
                types["$reflection"]??=new JObject();
                if (reflectedTypes.Add(type))
                {
                    types["$reflection"][key]=new JObject {
                        {"full",type.FullName}, {"name",type.Name}, {"ns",type.Namespace},
                        {"assembly",type.Assembly.GetName().Name}, {"methods",new JArray()} };
                }
                if(!scripts.Contains(type.Assembly))continue;
                foreach (var m in type.GetMethods(Instance|BindingFlags.Static|BindingFlags.DeclaredOnly).OrderBy(m=>m.MetadataToken))
                {
                    if (m.IsAbstract || m.ContainsGenericParameters || m.GetMethodBody()==null ||
                        !reflectionQueries.Contains(m.Name) && !m.IsDefined(typeof(UnityEngine.Scripting.PreserveAttribute),false) ||
                        !reflected.Add(m)) continue;
                    if(m.ReturnType.IsByRef||m.ReturnType.IsPointer||m.ReturnType.IsByRefLike||
                        m.GetParameters().Any(p=>p.ParameterType.IsPointer||p.ParameterType.IsByRefLike||
                            p.ParameterType.IsByRef&&(p.ParameterType.GetElementType().IsPointer||p.ParameterType.GetElementType().IsByRefLike)))continue;
                    EnsureInitializer(type);
                    if(!m.IsStatic)Observe(type);
                    ((JArray)types["$reflection"][key]["methods"]).Add(new JObject{
                        {"name",m.Name},{"id",Id(m)},{"flags",(m.IsPublic?16:32)|(m.IsStatic?8:4)},
                        {"returns",RuntimeKey(m.ReturnType)},{"args",new JArray(m.GetParameters().Select(p=>RuntimeKey(p.ParameterType)))},
                        {"result",m.ReturnType==typeof(void)?null:ValueShape(m.ReturnType)},
                        {"params",new JArray(m.GetParameters().Select(p=>{
                            var shape=ValueShape(p.ParameterType);
                            if(p.ParameterType.IsByRef)shape.Add(p.IsOut?2:1);
                            return shape;
                        }))}
                    });
                }
            }
        }

        // A constrained call on a closed generic value can dispatch straight
        // to its implementation. Keep the managed reference, so writes in
        // MoveNext, mutable iterators and ref receivers reach the same value.
        MethodInfo Constrained(Type type, MethodInfo slot)
        {
            if(type==null || type.IsAbstract || type.IsInterface || !scripts.Contains(type.Assembly))return null;
            type=PlayerType(type);
            var contract=slot.DeclaringType;
            if(!contract.IsInterface || !contract.IsAssignableFrom(type))return null;
            var map=type.GetInterfaceMap(contract);
            for(int i=0;i<map.InterfaceMethods.Length;i++)
            {
                var method=map.InterfaceMethods[i];
                if (method.MetadataToken!=slot.MetadataToken || method.Module!=slot.Module)continue;
                var target=map.TargetMethods[i];
                if(!scripts.Contains(target.DeclaringType.Assembly))return null;
                if(target.IsGenericMethodDefinition && slot.IsGenericMethod)target=target.MakeGenericMethod(slot.GetGenericArguments());
                Observe(type);
                return target;
            }
            return null;
        }

        internal bool UsesScheduling {get;private set;}
        internal bool UsesPlayerLoop {get;private set;}

        string Activate(Type type)
        {
            if(type.IsValueType)return Default(type);
            var ctor=type.GetConstructor(Type.EmptyTypes);
            if(type.IsAbstract || ctor==null)
                throw new NotSupportedException("A concrete type with a public parameterless constructor is required for Activator.CreateInstance<T>().");
            return TranslateCall(ctor,true,"null",Array.Empty<string>());
        }

        // Keep exact signatures out of Bridge.js. These records belong to the
        // developer's local report, so an overload is never hidden behind a
        // method name shared with a different implementation.
        static string SignatureType(Type t)
        {
            if (t.IsByRef) return SignatureType(t.GetElementType()) + "&";
            if (t.IsArray) return SignatureType(t.GetElementType()) + "[" + new string(',',t.GetArrayRank()-1) + "]";
            if (t.IsPointer) return SignatureType(t.GetElementType()) + "*";
            if (t.IsGenericParameter) return (t.DeclaringMethod==null?"!":"!!") + t.GenericParameterPosition;
            if (!t.IsGenericType || t.IsGenericTypeDefinition) return t.FullName ?? t.Name;
            return t.GetGenericTypeDefinition().FullName + "<" + string.Join(",",t.GetGenericArguments().Select(SignatureType)) + ">";
        }
        // Report both the actual instantiation and its public declaration.
        // Group by metadata token within each generic owner. Comparing names
        // alone would merge overloads or inflate counts for List<T> etc.
        readonly Dictionary<MemberInfo,string> declarations=new Dictionary<MemberInfo,string>();
        readonly Dictionary<Type,Dictionary<int,MethodBase>> definitions=new Dictionary<Type,Dictionary<int,MethodBase>>();
        string Declaration(MemberInfo member)
        {
            var type=member.DeclaringType;
            if(type==null||type.IsArray||type.IsPointer)return null;
            if(type.IsGenericType)type=type.GetGenericTypeDefinition();
            if(!type.IsVisible)return null;
            if(member is FieldInfo field)
                return field.IsPublic&&!field.IsLiteral&&!field.IsSpecialName?type.FullName+"::@"+field.Name:null;
            if(member is not MethodBase method||!method.IsPublic)return null;
            if(type!=member.DeclaringType){
                if(!definitions.TryGetValue(type,out var map)){
                    const BindingFlags flags=BindingFlags.DeclaredOnly|BindingFlags.Instance|BindingFlags.Static|BindingFlags.Public;
                    definitions[type]=map=type.GetConstructors(flags).Cast<MethodBase>().Concat(type.GetMethods(flags))
                        .ToDictionary(m=>m.MetadataToken);
                }
                if(!map.TryGetValue(member.MetadataToken,out method))return null;
            }
            if(method is MethodInfo generic&&generic.IsGenericMethod)method=generic.GetGenericMethodDefinition();
            var arity=method.IsGenericMethod?"#"+method.GetGenericArguments().Length:"";
            var result=method is MethodInfo ret?"->"+SignatureType(ret.ReturnType):"";
            return type.FullName+"::"+method.Name+arity+"("+
                string.Join(",",method.GetParameters().Select(p=>SignatureType(p.ParameterType)))+")"+result;
        }
        void NoteDeclaration(MemberInfo member,string state)
        {
            if(!declarations.TryGetValue(member,out var key))declarations[member]=key=Declaration(member);
            if(key==null)return;
            if(report.apiReferences.TryGetValue(key,out var before)&&(state=="seen"||before=="blocked"))return;
            report.apiReferences[key]=state;
        }
        void NoteCall(MethodBase callee,string state)
        {
            if (callee.DeclaringType == null) return;
            if (!signatures.TryGetValue(callee,out var key))
            {
                var arguments = callee.IsGenericMethod ? "<" + string.Join(",",callee.GetGenericArguments().Select(SignatureType)) + ">" : "";
                var result = callee is MethodInfo method ? "->"+SignatureType(method.ReturnType) : "";
                key = SignatureType(callee.DeclaringType) + "." + callee.Name + arguments + "(" +
                    string.Join(",",callee.GetParameters().Select(p=>SignatureType(p.ParameterType))) + ")" + result;
                signatures.Add(callee,key);
            }
            if (report.callSites.TryGetValue(key,out var existing) && (state=="seen" || existing=="blocked")) return;
            report.callSites[key]=state;
            NoteDeclaration(callee,state);
        }
    }
}
