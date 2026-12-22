using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        // Mono can bind references inside player images to the Editor's
        // copy of the dependency. In a chain A -> B -> C this makes the player
        // B<T> fail a constraint defined in the player C, even though the
        // original player compiles. Give only the in-memory metadata images
        // private identities. Never overwrite project or player binaries.
        // Intermediate images are identity peers, including when an
        // engine binding owns the implementation. They must not become
        // script roots simply because they connect two game assemblies.
        static readonly Dictionary<Assembly,Assembly> identityImages=new Dictionary<Assembly,Assembly>();
        static string imageScope;
        static string PublicName(string value) =>
            imageScope!=null && value!=null ? value.Replace(imageScope,string.Empty) : value;
        internal static string ModuleName(Assembly asm) => PublicName(asm.GetName().Name);

        // The editor can expose a different native-facing signature than
        // the player. With UNITY_ENABLE_CHECKS, for instance, a package
        // may add CallerFilePath and CallerLineNumber to a public method.
        // Resolve the player's exact MemberRef against its compiled image.
        // Never pick by name/arity or synthesize optional parameters.
        static MethodBase ResolveCall(Module origin,int token,Type[] ownerArgs,Type[] methodArgs)
        {
            try{return origin.ResolveMethod(token,ownerArgs,methodArgs);}
            catch(MissingMethodException) when(imageScope!=null && (token>>24)==0x0a){
                var result=FindPlayerMember(origin,token);
                if(result!=null)return result;
                throw;
            }
        }

        static MethodBase FindPlayerMember(Module origin,int token)
        {
            var module=Type.GetType("Mono.Cecil.ModuleDefinition, Unity.Cecil",true);
            var read=module.GetMethod("ReadModule",new[]{typeof(Stream)});
            object Get(object o,string key)=>o.GetType().GetProperty(key).GetValue(o);
            string FullName(object o)=>(string)Get(o,"FullName");
            using var stream=MetadataStream(origin);
            using var source=(IDisposable)read.Invoke(null,new object[]{stream});
            var reference=module.GetMethod("LookupToken",new[]{typeof(int)}).Invoke(source,new object[]{token});
            var type=Get(reference,"DeclaringType");
            var scope=Get(type,"Scope");
            if(scope==null || scope.GetType().Name!="AssemblyNameReference")return null;
            var name=(string)Get(scope,"Name");
            if(!deferred.ContainsKey(name))return null;
            if(!images.TryGetValue(name,out var player)){
                var editor=LoadedAssemblies().FirstOrDefault(a=>!a.IsDynamic&&PlayerSource(a)&&a.GetName().Name==name);
                if(editor==null)return null;
                BindImages(new[]{editor},deferred,null);
                player=images[name];
            }
            using var data=MetadataStream(player.ManifestModule);
            using var target=(IDisposable)read.Invoke(null,new object[]{data});
            var definition=module.GetMethod("GetType",new[]{typeof(string)}).Invoke(target,new object[]{FullName(type)});
            if(definition==null)return null;
            var signature=FullName(reference);
            foreach(var candidate in (IEnumerable)Get(definition,"Methods")){
                if(FullName(candidate)!=signature||!Equals(Get(reference,"HasThis"),Get(candidate,"HasThis")))continue;
                var id=Get(candidate,"MetadataToken");
                var row=(int)id.GetType().GetMethod("ToInt32").Invoke(id,null);
                return player.ManifestModule.ResolveMethod(row);
            }
            return null;
        }

        // Loading a package after the game assembly has been inspected is
        // common for inspector-only types. If B derives from A<X,BData>
        // where BData must extend AData<X>, both sides of that constraint
        // need the same A image, even if A first appeared in another scene.
        // Share only the metadata identity. This never roots entry points or
        // compiles unrelated SDK code as managed scripts.
        static HashSet<string> LinkedGenerics(Assembly[] sources,Dictionary<string,byte[]> available)
        {
            var names=new HashSet<string>(sources.Select(a=>a.GetName().Name).Where(available.ContainsKey),StringComparer.Ordinal);
            var pending=new Queue<Assembly>(sources.Where(a=>names.Contains(a.GetName().Name)));
            while(pending.Count!=0){
                var owner=pending.Dequeue();
                Type[] types;
                try{types=owner.GetTypes();}
                catch(ReflectionTypeLoadException ex){types=ex.Types;}
                foreach(var type in types){
                    var parent=type?.BaseType;
                    if(parent==null||!parent.IsConstructedGenericType||parent.Assembly==owner||
                        !parent.GetGenericArguments().Any(a=>a.Assembly==owner))continue;
                    var peer=parent.Assembly.GetName().Name;
                    if(names.Contains(peer)||!available.ContainsKey(peer))continue;
                    if(!parent.GetGenericTypeDefinition().GetGenericArguments().Any(p=>
                        p.GetGenericParameterConstraints().Any(c=>c.IsConstructedGenericType)))continue;
                    names.Add(peer);
                    if(!images.ContainsKey(peer))pending.Enqueue(parent.Assembly);
                }
            }
            return names;
        }

        // A private player image must not reach a second identity for the
        // same type through an intermediate package. For example, a class
        // in A implements an interface in B whose method takes a C. If A
        // and C are player images, B must also see that C, even when B has
        // native bindings and none of its managed entry points are roots.
        internal static void ConnectPlayerImages(HashSet<string> names,Func<string,IEnumerable<string>> dependencies)
        {
            if(names.Count<2)return;
            var parents=new Dictionary<string,List<string>>(StringComparer.Ordinal);
            var visit=new Queue<string>(names);
            var seen=new HashSet<string>(names,StringComparer.Ordinal);
            while(visit.Count!=0){
                var owner=visit.Dequeue();
                foreach(var target in dependencies(owner)){
                    if(!parents.TryGetValue(target,out var from))parents.Add(target,from=new List<string>());
                    from.Add(owner);
                    if(seen.Add(target))visit.Enqueue(target);
                }
            }
            // Visit backwards from the roots within that forward closure.
            // A branch that never rejoins a root stays in the host domain.
            foreach(var root in names)visit.Enqueue(root);
            while(visit.Count!=0){
                if(!parents.TryGetValue(visit.Dequeue(),out var from))continue;
                foreach(var name in from)if(names.Add(name))visit.Enqueue(name);
            }
        }

        static void BindImages(Assembly[] sources, Dictionary<string,byte[]> originals, string directory)
        {
            var names=LinkedGenerics(sources,originals);
            if(names.Count==0)return;
            // Use the Cecil that ships with the Editor, as for native arrays.
            // Read the actual player references, including #if !UNITY_EDITOR.
            var module=Type.GetType("Mono.Cecil.ModuleDefinition, Unity.Cecil",true);
            var reader=module.Assembly.GetType("Mono.Cecil.ReaderParameters",true);
            var resolver=module.Assembly.GetType("Mono.Cecil.DefaultAssemblyResolver",true);
            using var search=(IDisposable)Activator.CreateInstance(resolver);
            var add=resolver.GetMethod("AddSearchDirectory");
            if(directory!=null)add.Invoke(search,new object[]{directory});
            foreach(var path in LoadedAssemblies()
                .Where(a=>!a.IsDynamic&&PlayerSource(a))
                .Select(SourcePath).Where(path=>!string.IsNullOrEmpty(path))
                .Select(path=>Path.GetDirectoryName(path)).Where(path=>!string.IsNullOrEmpty(path)).Distinct(StringComparer.Ordinal))
                add.Invoke(search,new object[]{path});
            var options=Activator.CreateInstance(reader);
            reader.GetProperty("AssemblyResolver").SetValue(options,search);
            var read=module.GetMethod("ReadModule",new[]{typeof(Stream),reader});
            var write=module.GetMethod("Write",new[]{typeof(Stream)});
            object Get(object o,string key)=>o.GetType().GetProperty(key).GetValue(o);
            string Name(object item)=>(string)Get(item,"Name");
            // Use player references, including conditional references. Only
            // connect this batch's roots. A previous package can still expose
            // a host type in its ABI even after a private copy of the type's
            // assembly has been loaded for an unrelated managed component.
            string[] References(string name)
            {
                if(images.ContainsKey(name))return Array.Empty<string>();
                using var input=new MemoryStream(originals[name],false);
                using var image=(IDisposable)read.Invoke(null,new object[]{input,options});
                return ((IEnumerable)Get(image,"AssemblyReferences")).Cast<object>()
                    .Select(Name).Where(originals.ContainsKey).ToArray();
            }
            var edges=new Dictionary<string,string[]>(StringComparer.Ordinal);
            IEnumerable<string> Edges(string name)
            {
                if(!edges.TryGetValue(name,out var next))edges[name]=next=References(name);
                return next;
            }
            // An interface owner added by the graph can itself inherit
            // constrained generic types in yet another package. Close both
            // sets together before renaming a single assembly.
            while(names.Count>1){
                var before=new HashSet<string>(names,StringComparer.Ordinal);
                ConnectPlayerImages(names,Edges);
                if(names.Count==before.Count)break;
                var added=LoadedAssemblies().Where(a=>!a.IsDynamic&&PlayerSource(a)&&
                    names.Contains(a.GetName().Name)&&!before.Contains(a.GetName().Name)).ToArray();
                int count=names.Count;
                names.UnionWith(LinkedGenerics(added,originals));
                if(names.Count==count)break;
            }
            string scope=imageScope??"PolySpecs_"+Guid.NewGuid().ToString("N")+"_";
            void Rename(object item)=>item.GetType().GetProperty("Name").SetValue(item,scope+Name(item));
            // The Unity 6.7 loader reuses an Editor assembly with the same
            // identity, even when LoadFromBytes receives a different image.
            // Isolate each player root, including a single assembly with no
            // outgoing project references. Rewrite dependencies within this
            // group together so that generic type constraints still match.
            // Writing a parameter default can require the underlying type of
            // an enum from any renamed dependency, even one whose
            // name sorts after the consumer. Give the private resolver every
            // definition before it writes the first body or constant.
            var register=resolver.GetMethod("RegisterAssembly",BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic)
                ?? throw new MissingMethodException(resolver.FullName,"RegisterAssembly");
            var modules=new SortedDictionary<string,object>(StringComparer.Ordinal);
            var streams=new List<MemoryStream>();
            var binaries=new List<(string name,byte[] bytes)>();
            try
            {
                foreach(var name in names.Where(n=>!images.ContainsKey(n)).OrderBy(n=>n,StringComparer.Ordinal))
                {
                    var input=new MemoryStream(originals[name],false);
                    streams.Add(input);
                    var source=(IDisposable)read.Invoke(null,new object[]{input,options});
                    try
                    {
                        var assembly=Get(source,"Assembly");
                        var identity=Get(assembly,"Name");
                        if(Name(identity)!=name)throw new InvalidDataException("Unexpected player image for "+name);
                        Rename(identity);
                        foreach(object reference in (IEnumerable)Get(source,"AssemblyReferences"))
                            if(names.Contains(Name(reference)))Rename(reference);
                        register.Invoke(search,new[]{assembly});
                    }
                    catch
                    {
                        source.Dispose();
                        throw;
                    }
                    // The resolver owns registered definitions until disposal.
                    modules.Add(name,source);
                }
                foreach(var item in modules)
                {
                    using var output=new MemoryStream();
                    try{write.Invoke(item.Value,new object[]{output});}
                    catch(TargetInvocationException error)
                    {
                        var reason=error.GetBaseException().Message.Replace(scope,string.Empty);
                        throw new InvalidDataException("Cannot read player metadata for "+item.Key+". "+reason,error);
                    }
                    binaries.Add((item.Key,output.ToArray()));
                }
            }
            finally
            {
                foreach(var stream in streams)stream.Dispose();
            }
            var hostModules=LoadedAssemblies().Where(a=>!a.IsDynamic&&PlayerSource(a)&&
                names.Contains(a.GetName().Name)).GroupBy(a=>a.GetName().Name,StringComparer.Ordinal)
                .Where(g=>g.Count()==1).ToDictionary(g=>g.Key,g=>g.Single(),StringComparer.Ordinal);
            foreach(var item in binaries)
            {
                var result=LoadImage(item.bytes);
                var expected=scope+item.name;
                if(result.GetName().Name!=expected||sources.Contains(result))
                    throw new InvalidDataException("Unexpected player assembly identity for "+item.name);
                loadedImages.Add(result);
                images.Add(item.name,result);
                if(hostModules.TryGetValue(item.name,out var host))identityImages.Add(host,result);
                // Reflection metadata tokens refer to the written module.
                // Retain that image for marshal attributes and PE lookups.
                originals[item.name]=item.bytes;
            }
            imageScope=scope;
        }
    }
}
