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
        // Mono can bind references inside Assembly.Load(bytes) to the Editor's
        // copy of the dependency. In a chain A -> B -> C this makes the player
        // B<T> fail a constraint defined in the player C, even though the
        // original player compiles. Give only the in-memory metadata images
        // private identities. Never overwrite project or player binaries.
        static string imageScope;
        static string PublicName(string value) =>
            imageScope!=null && value!=null ? value.Replace(imageScope,string.Empty) : value;
        internal static string ModuleName(Assembly asm) => PublicName(asm.GetName().Name);

        static void BindImages(Assembly[] sources, Dictionary<string,byte[]> originals, string directory)
        {
            var names=new HashSet<string>(sources.Select(a=>a.GetName().Name).Where(originals.ContainsKey),StringComparer.Ordinal);
            if(names.Count<2)return;
            // Use the Cecil that ships with the Editor, as for native arrays.
            // Read the actual player references, including #if !UNITY_EDITOR.
            var module=Type.GetType("Mono.Cecil.ModuleDefinition, Unity.Cecil",true);
            var reader=module.Assembly.GetType("Mono.Cecil.ReaderParameters",true);
            var resolver=module.Assembly.GetType("Mono.Cecil.DefaultAssemblyResolver",true);
            using var search=(IDisposable)Activator.CreateInstance(resolver);
            var add=resolver.GetMethod("AddSearchDirectory");
            add.Invoke(search,new object[]{directory});
            foreach(var path in AppDomain.CurrentDomain.GetAssemblies()
                .Where(a=>!a.IsDynamic&&!string.IsNullOrEmpty(a.Location))
                .Select(a=>Path.GetDirectoryName(a.Location)).Distinct(StringComparer.Ordinal))
                add.Invoke(search,new object[]{path});
            var options=Activator.CreateInstance(reader);
            reader.GetProperty("AssemblyResolver").SetValue(options,search);
            var read=module.GetMethod("ReadModule",new[]{typeof(Stream),reader});
            var write=module.GetMethod("Write",new[]{typeof(Stream)});
            object Get(object o,string key)=>o.GetType().GetProperty(key).GetValue(o);
            string Name(object item)=>(string)Get(item,"Name");
            string scope="PolySpecs_"+Guid.NewGuid().ToString("N")+"_";
            void Rename(object item)=>item.GetType().GetProperty("Name").SetValue(item,scope+Name(item));
            var targets=new HashSet<string>(StringComparer.Ordinal);
            var rewrite=new HashSet<string>(StringComparer.Ordinal);
            foreach(var name in names){
                using var input=new MemoryStream(originals[name],false);
                using var source=(IDisposable)read.Invoke(null,new object[]{input,options});
                foreach(object reference in (IEnumerable)Get(source,"AssemblyReferences")){
                    var dependency=Name(reference);
                    if(!names.Contains(dependency))continue;
                    targets.Add(dependency);
                    rewrite.Add(name);
                }
            }
            if(targets.Count==0)return;
            rewrite.UnionWith(targets);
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
                foreach(var name in rewrite.OrderBy(n=>n,StringComparer.Ordinal))
                {
                    var input=new MemoryStream(originals[name],false);
                    streams.Add(input);
                    var source=(IDisposable)read.Invoke(null,new object[]{input,options});
                    try
                    {
                        var assembly=Get(source,"Assembly");
                        var identity=Get(assembly,"Name");
                        if(Name(identity)!=name)throw new InvalidDataException("Unexpected player image for "+name);
                        if(targets.Contains(name))Rename(identity);
                        foreach(object reference in (IEnumerable)Get(source,"AssemblyReferences"))
                            if(targets.Contains(Name(reference)))Rename(reference);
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
            foreach(var item in binaries)
            {
                var result=Assembly.Load(item.bytes);
                loadedImages.Add(result);
                images.Add(item.name,result);
            }
            imageScope=scope;
        }
    }
}
