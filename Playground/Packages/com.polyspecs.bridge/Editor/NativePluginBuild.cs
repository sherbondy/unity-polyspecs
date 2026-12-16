using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using UnityEditor;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    // A source-only CMake target belongs to the SDK. No project build
    // scripts or host dynamic libraries are loaded during discovery.
    internal sealed class NativePluginBuild
    {
        readonly NativeImportTable table;
        readonly SortedSet<string> sources=new SortedSet<string>(StringComparer.Ordinal);
        readonly SortedSet<string> headers=new SortedSet<string>(StringComparer.Ordinal);
        readonly SortedSet<string> notices=new SortedSet<string>(StringComparer.Ordinal);
        public IEnumerable<string> Notices=>notices;
        readonly SortedSet<string> arm=new SortedSet<string>(StringComparer.Ordinal);
        readonly SortedSet<string> mac=new SortedSet<string>(StringComparer.Ordinal);
        readonly string cmake,ndk;
        static readonly string[] Incompatible={"Editor","iOS","tvOS","Android","WebGL","WSA","Linux","Windows",
            "Win32","Win64","x86","x86_64","WindowsStoreApps","macOS","OSX","Tests","Test","Samples"};
        static readonly string[] Units={".c",".cpp",".cxx",".cc"};
        static readonly UTF8Encoding Utf8=new UTF8Encoding(false);
        internal sealed class CompileError:Exception{public CompileError(string message):base(message){}}

        static string FilePath(string path)
        {
            if(path.StartsWith("Assets/",StringComparison.Ordinal))return Path.GetFullPath(path);
            var info=UnityEditor.PackageManager.PackageInfo.FindForAssetPath(path);
            if(info!=null&&path=="Packages/"+info.name)return Path.GetFullPath(info.resolvedPath);
            if(info==null||!path.StartsWith("Packages/"+info.name+"/",StringComparison.Ordinal))
                throw new InvalidDataException("Expected a project or registered package asset. "+path);
            return Path.GetFullPath(Path.Combine(info.resolvedPath,path.Substring(info.name.Length+10)));
        }
        static string SafePath(string path)
        {
            // These values enter a CMake list or a single compiler argument.
            var value=Path.GetFullPath(path).Replace('\\','/');
            if(value.IndexOfAny(new[]{'\n','\r','\t','"',';','$','<','>','#','[',']'})>=0)
                throw new InvalidDataException("Use a plain native source path without CMake metacharacters.");
            return value;
        }
        static string Library(string name)
        {
            var id=Path.GetFileName(name).ToLowerInvariant();
            foreach(var suffix in new[]{".dll",".dylib",".so",".bundle",".a"})
                if(id.EndsWith(suffix,StringComparison.Ordinal)){id=id.Substring(0,id.Length-suffix.Length);break;}
            return id.StartsWith("lib",StringComparison.Ordinal)&&id.Length>3?id.Substring(3):id;
        }
        static string Configured(string key,params string[] candidates)
        {
            var configured=Environment.GetEnvironmentVariable(key);
            if(!string.IsNullOrWhiteSpace(configured))return configured;
            return candidates.FirstOrDefault(File.Exists)??candidates.Last();
        }

        void Toolchain()
        {
            if(!File.Exists(Path.Combine(ndk,"SpecsNDK-Toolchain-Clang.cmake")))
                throw new FileNotFoundException("Install the SPECS NDK and set SPECS_NDK to the directory containing SpecsNDK-Toolchain-Clang.cmake.");
        }
        void ReadNotices()
        {
            // Restrict automatic notices to conventional files adjacent
            // to a selected unit or in an explicit source folder.
            var dirs=arm.Concat(mac).Select(Path.GetDirectoryName).Concat(headers).Distinct(StringComparer.Ordinal);
            foreach(string dir in dirs)
                foreach(string title in new[]{"LICENSE","NOTICE","COPYING","THIRD_PARTY_NOTICES"})
                    foreach(string ext in new[]{"",".txt",".md"}){
                        var file=Path.Combine(dir,title+ext);
                        if(!File.Exists(file))continue;
                        var item=new FileInfo(file);
                        if((item.Attributes&FileAttributes.ReparsePoint)!=0)continue;
                        if(item.Length>512*1024)throw new InvalidDataException("Native notice exceeds 512 KiB. Check "+file);
                        string text=File.ReadAllText(file,new UTF8Encoding(false,true)).Trim();
                        if(text.Contains("\0"))throw new InvalidDataException("Expected a plain UTF-8 license file. Check "+file);
                        if(text.Length!=0)notices.Add(text);
                    }
        }

        public NativePluginBuild(NativeImportTable table,BuildOptions options)
        {
            this.table=table;
            if(!options.native)throw new InvalidDataException("This program calls native code. Enable the native module.");
            cmake=Configured("POLYSPECS_CMAKE","/opt/homebrew/bin/cmake","/usr/local/bin/cmake","/usr/bin/cmake","cmake");
            ndk=SafePath(Configured("SPECS_NDK",Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),"SpecsNDK","ndk")));
            if(table.calls.Count==0){Toolchain();return;}
            var roots=(options.nativePluginRoots??"").Split(new[]{';'},StringSplitOptions.RemoveEmptyEntries)
                .Select(r=>r.Trim().TrimEnd('/')).Distinct(StringComparer.Ordinal).ToArray();
            foreach(var root in roots){
                if(!root.StartsWith("Assets/",StringComparison.Ordinal)&&!root.StartsWith("Packages/",StringComparison.Ordinal)||
                   root.Split('/').Any(s=>s=="."||s==".."||string.IsNullOrEmpty(s))||!AssetDatabase.IsValidFolder(root))
                    throw new InvalidDataException("Use a plugin folder under Assets or Packages. Missing folder "+root);
            }
            var found=new HashSet<string>(StringComparer.Ordinal);
            var requested=new HashSet<string>(table.symbols.Values.Select(Library),StringComparer.Ordinal);
            foreach(var path in AssetDatabase.GetAllAssetPaths()){
                string ext=Path.GetExtension(path).ToLowerInvariant();
                if(!Units.Contains(ext)&&ext!=".a")continue;
                var parts=path.Split('/');
                if(parts.Length<2||parts[0]!="Assets"&&parts[0]!="Packages")continue;
                if(parts.Any(p=>Incompatible.Contains(p,StringComparer.OrdinalIgnoreCase)))continue;
                if(roots.Length!=0){
                    if(!roots.Any(r=>path.StartsWith(r+"/",StringComparison.Ordinal)))continue;
                }else if(!parts.Contains("Plugins",StringComparer.OrdinalIgnoreCase))continue;
                var keys=parts.Skip(1).Take(parts.Length-2).Select(Library)
                    .Append(Library(Path.GetFileNameWithoutExtension(path))).Where(requested.Contains).ToArray();
                if(keys.Length==0&&roots.Length==0&&!requested.Contains("__internal"))continue;
                var file=SafePath(FilePath(path));
                if(!File.Exists(file))continue;
                if(ext==".a"){
                    if(!parts.Contains("SPECS",StringComparer.OrdinalIgnoreCase))continue;
                    if(parts.Contains("Simulator",StringComparer.OrdinalIgnoreCase))mac.Add(file);
                    else if(parts.Contains("Device",StringComparer.OrdinalIgnoreCase))arm.Add(file);
                    else continue;
                }else{
                    sources.Add(file);
                    var dir=Path.GetDirectoryName(file);
                    headers.Add(SafePath(dir));
                    if(Directory.Exists(Path.Combine(dir,"include")))headers.Add(SafePath(Path.Combine(dir,"include")));
                }
                found.UnionWith(keys);
                if(requested.Contains("__internal"))found.Add("__internal");
            }
            foreach(var r in roots){
                var path=SafePath(FilePath(r));
                headers.Add(path);
                if(Directory.Exists(Path.Combine(path,"include")))headers.Add(path+"/include");
            }
            if(roots.Length==0){
                var missing=requested.Except(found).OrderBy(s=>s,StringComparer.Ordinal).ToArray();
                if(missing.Length>0)
                    throw new InvalidDataException("No compatible source or static library for "+string.Join(", ",missing)+
                        ". Supply portable C/C++ under Plugins/<library> or set Native source folders. A desktop DLL cannot run on SPECS.");
            }
            if(sources.Count==0&&arm.Count==0)throw new InvalidDataException("No C/C++ sources or SPECS device static library found.");
            if(sources.Count==0&&Application.platform==RuntimePlatform.OSXEditor&&mac.Count==0)
                throw new InvalidDataException("Supply a matching SPECS/Simulator static library for Lens Studio.");
            Toolchain();
            ReadNotices();
        }

        static string Argument(string value)
        {
            if(value.Contains("\"")||value.Contains("\n")||value.Contains("\r"))throw new ArgumentException("Invalid build-tool argument");
            return "\""+value+"\"";
        }
        void Run(string cwd,params string[] args)
        {
            var start=new ProcessStartInfo(cmake,string.Join(" ",args.Select(Argument))){
                WorkingDirectory=cwd,UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true
            };
            // Unity may have inherited a host SDK selection. The NDK
            // toolchains make their own selections for each platform.
            foreach(var name in new[]{"CC","CXX","CFLAGS","CXXFLAGS","LDFLAGS","SDKROOT","MACOSX_DEPLOYMENT_TARGET",
                "CMAKE_GENERATOR","CMAKE_TOOLCHAIN_FILE","CMAKE_PROJECT_INCLUDE","CMAKE_PROJECT_INCLUDE_BEFORE"})
                start.EnvironmentVariables.Remove(name);
            using var process=Process.Start(start);
            var output=process.StandardOutput.ReadToEndAsync();
            var error=process.StandardError.ReadToEndAsync();
            if(!process.WaitForExit(240000)){
                process.Kill();
                throw new TimeoutException("Native plugin compilation exceeded four minutes.");
            }
            string log=(error.Result+"\n"+output.Result).Trim();
            if(process.ExitCode!=0)
                throw new CompileError("SPECS NDK compiler or linker failed. "+log.Substring(0,Math.Min(4096,log.Length)));
        }

        public void Build(string destination,BuildReport report)
        {
            var source=SafePath(Path.Combine(PackageRoot,"Native~","plugins"));
            var temp=SafePath(Path.Combine(Path.GetTempPath(),"polyspecs-native-"+Guid.NewGuid().ToString("N")));
            Directory.CreateDirectory(temp);
            try{
                File.WriteAllText(Path.Combine(temp,"imports.inc"),table.Generate(),Utf8);
                File.WriteAllLines(Path.Combine(temp,"sources.txt"),sources,Utf8);
                File.WriteAllLines(Path.Combine(temp,"include.txt"),headers,Utf8);
                File.WriteAllLines(Path.Combine(temp,"device.txt"),arm,Utf8);
                File.WriteAllLines(Path.Combine(temp,"simulator.txt"),mac,Utf8);
                void Compile(string target,string extension){
                    var output=Path.Combine(temp,target);
                    var toolchain=ndk+"/SpecsNDK-Toolchain-"+target+".cmake";
                    Run(temp,"-S",source,"-B",output,"-DCMAKE_TOOLCHAIN_FILE="+toolchain,
                        "-DCMAKE_BUILD_TYPE=MinSizeRel","-DPOLYSPECS_INPUT="+temp);
                    Run(temp,"--build",output,"--config","MinSizeRel","--parallel","4");
                    var name="libpolyspecsplugins."+extension;
                    var file=Directory.GetFiles(output,name,SearchOption.AllDirectories).Single();
                    if(extension=="so")report.pluginSha256=Hash(File.ReadAllBytes(file));
                    File.Copy(file,Path.Combine(destination,name));
                }
                Compile("Clang","so");
                if(Application.platform==RuntimePlatform.OSXEditor)Compile("Simulator-macOS","dylib");
            }catch(Exception ex)when(!(ex is CompileError)){
                throw new CompileError("Install CMake 3.20+ (POLYSPECS_CMAKE) and the SPECS NDK (SPECS_NDK). "+ex.Message);
            }finally{
                if(Directory.Exists(temp))Directory.Delete(temp,true);
            }
        }
    }
}
