using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.SceneManagement;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    /// <summary>Scene audit, deterministic source emission and isolated Lens Studio package builds.</summary>
    public static class LensBuild
    {
        /// <summary>Validate the active scene without writing output.</summary>
        public static BuildReport Analyze(BuildOptions options)
        {
            var report=new BuildReport();
            Compile(options,report);
            return report;
        }
        static SceneCompiler Compile(BuildOptions options,BuildReport report)
        {
            if(options==null)throw new ArgumentNullException(nameof(options));
            if(!Regex.IsMatch(options.packageId??"",@"\A[a-z][a-z0-9]*(\.[a-z][a-z0-9]*){2,}\z"))
                report.Error("PS300","Package ID","Use a lowercase reverse DNS package id with at least three segments.");
            if(!Regex.IsMatch(options.version??"",@"\A[0-9]+\.[0-9]+\.[0-9]+\z"))
                report.Error("PS301","Version","Use three decimal numbers such as 1.0.0.");
            if(!Enum.IsDefined(typeof(BuildMode),options.mode))report.Error("PS306","Build","Unknown build mode.");
            if(options.textureLimit<32||options.textureLimit>2048)report.Error("PS307","Build","Use a texture limit from 32 through 2048 pixels.");
            if(options.mode==BuildMode.Live)
            {
                if(!Uri.TryCreate(options.endpoint,UriKind.Absolute,out var uri) ||
                   !(uri.Scheme=="wss"||uri.Scheme=="ws"&&(uri.IsLoopback||options.encryptedLan&&uri.Port==7569&&PlayToLens.PrivateAddress(uri.Host)))||!string.IsNullOrEmpty(uri.UserInfo))
                    report.Error("PS302","Endpoint","Choose a trusted WSS relay, the paired Wi-Fi profile, or simulator loopback.");
                if(!Regex.IsMatch(options.pairingKey??"",@"\A[A-Za-z0-9_-]{24,128}\z"))
                    report.Error("PS303","Session","Generate a random pairing key in the Play to Lens tab.");
                if(options.encryptedLan)
                {
                    if(!Regex.IsMatch(options.pairingKey??"",@"\A[A-F0-9]{64}\z"))
                        report.Error("PS303","Session","Start a new encrypted Wi-Fi session.");
                    report.Warn("PS310","Device connection",uri.Scheme=="wss"?
                        "Encrypted development tunnel. Keep this Lens private and stop the tunnel after testing.":
                        "Experimental transport with authenticated, encrypted frames. Keep this Lens private.");
                }
                else if(options.endpoint?.StartsWith("ws://",StringComparison.OrdinalIgnoreCase)==true)
                    report.Warn("PS308","Local session","Loopback connects local previews. Use a device connection or WSS tunnel for glasses.");
                report.scene="Play to Lens";report.unity=Application.unityVersion;report.mode=options.mode.ToString();
                report.budgetBytes=options.Budget;report.packageId=options.packageId;
                return null;
            }
            var compiler=new SceneCompiler(options,report);
            compiler.Capture();
            if(options.warningsAsErrors&&report.issues.Any(x=>x.severity=="warning"))
                report.Error("PS304",report.scene,"Resolve warnings or turn off Treat Warnings as Errors.");
            return compiler;
        }
        /// <summary>Write a new project into an empty output directory. Set package to run the public SPECS exporter and size gate.</summary>
        public static BuildReport Build(string outputDirectory,BuildOptions options,bool package=true)
        {
            if(string.IsNullOrWhiteSpace(outputDirectory))throw new ArgumentException("Select a new output folder.");
            string output=Path.GetFullPath(outputDirectory);
            if(File.Exists(output)||Directory.Exists(output)&&Directory.EnumerateFileSystemEntries(output).Any())
                throw new IOException("Build output must be a new or empty directory: "+output);
            string Normalize(string path)=>Path.GetFullPath(path).TrimEnd(Path.DirectorySeparatorChar,Path.AltDirectorySeparatorChar)+Path.DirectorySeparatorChar;
            if(new[]{Application.dataPath,Path.Combine(Application.dataPath,"../Packages"),PackageRoot}.Any(path=>
                Normalize(output).StartsWith(Normalize(path),StringComparison.OrdinalIgnoreCase)))
                throw new IOException("Build outside the Unity Assets and Packages folders.");
            Directory.CreateDirectory(output);
            var chosen=options?.Copy()??throw new ArgumentNullException(nameof(options));
            var report=new BuildReport();
            int attempts=0;
            try
            {
                for(;;)
                {
                    report=new BuildReport{attempts=++attempts};
                    var compiler=Compile(chosen,report);
                    if(report.Failed)return report;
                    if(attempts>1)report.Warn("PS309","Budget","Automatic fit reduced the texture limit to "+report.textureLimit+" pixels in "+attempts+" attempts. Check visuals.");
                    string stage=Path.Combine(output,".staging-"+Guid.NewGuid().ToString("N"));
                    Directory.CreateDirectory(stage);
                    try
                    {
                        string project=Path.Combine(stage,"Project");
                        Emit(project,compiler,chosen,report);
                        string file=null;
                        if(package)
                        {
                            // Sign in an isolated copy. Generated debug keys and the Lens Studio cache never ship.
                            var work=Path.Combine(stage,"Signing");
                            Copy(project,work);
                            var binary=Path.Combine(stage,"Export");
                            Directory.CreateDirectory(binary);
                            RunStudio(chosen.lensStudio,work,binary,Path.Combine(output,"build.log"));
                            file=Directory.GetFiles(binary,"*.spk",SearchOption.AllDirectories).Single();
                            PackageVerifier.Verify(file,chosen,report);
                            if(chosen.fitTextures&&!chosen.warningsAsErrors&&report.packageBytes>chosen.Budget&&report.textureLimit>64&&report.textures>0)
                            {
                                chosen.textureLimit=Math.Max(64,report.textureLimit/2);
                                continue;
                            }
                        }
                        Directory.Move(project,Path.Combine(output,"Project"));
                        foreach(var src in Directory.EnumerateFiles(stage))File.Move(src,Path.Combine(output,Path.GetFileName(src)));
                        if(report.accepted)File.Move(file,Path.Combine(output,"PolySpecs.spk"));
                        return report;
                    }
                    finally{if(Directory.Exists(stage))Directory.Delete(stage,true);}
                }
            }
            catch(Exception ex)
            {
                report.accepted=false;
                report.Error("PS399","Build",ex.Message);
            }
            finally{File.WriteAllText(Path.Combine(output,"report.json"),report.ToJson());}
            return report;
        }
        /// <summary>Inspect a finalized SPK, including its archive, manifest, payload and SHA-256 digest.</summary>
        public static BuildReport Inspect(string file,BuildOptions options)
        {
            var report=new BuildReport{budgetBytes=options.Budget,packageId=options.packageId};
            try{PackageVerifier.Verify(file,options,report);}
            catch(Exception ex){report.Error("PS398","Artifact",ex.Message);}
            return report;
        }
        static void Copy(string source,string destination)
        {
            Directory.CreateDirectory(destination);
            foreach(var f in Directory.EnumerateFiles(source))if(!Path.GetFileName(f).StartsWith("."))File.Copy(f,Path.Combine(destination,Path.GetFileName(f)));
            foreach(var d in Directory.EnumerateDirectories(source))Copy(d,Path.Combine(destination,Path.GetFileName(d)));
        }
        static void Emit(string project,SceneCompiler scene,BuildOptions options,BuildReport report)
        {
            var source=PackageRoot;
            var assets=Path.Combine(project,"Assets");
            Copy(Path.Combine(source,"Lens~"),project);
            var template=Path.Combine(project,"PolySpecs.esproj");
            string label=Regex.Replace(report.scene??"PolySpecs","[^a-zA-Z0-9 _-]","").Trim();
            if(string.IsNullOrEmpty(label))label="PolySpecs";
            var text=File.ReadAllText(template).Replace("lensName: PolySpecs","lensName: "+Quote(label))
                .Replace("dev.polyspecs.arcade",options.packageId).Replace("packageVersion: \"0.1.0\"","packageVersion: "+Quote(options.version));
            if(options.mode==BuildMode.Live && options.endpoint.StartsWith("ws://",StringComparison.OrdinalIgnoreCase))
                text=text.Replace("  lensName:", "  lensDescriptors: [EXPERIMENTAL_API]\n  lensName:");
            File.WriteAllText(template,text);
            // Use the graph presets shipped with the developer's own installation.
            var presets=Path.GetFullPath(Path.Combine(Path.GetDirectoryName(options.lensStudio)??"",Application.platform==RuntimePlatform.OSXEditor?"..":".","JsPlugins","PresetsRegistry","Assets"));
            File.Copy(Path.Combine(presets,"UnlitMaterial","Resources","unlit.graphShader"),Path.Combine(assets,"Flat.graphShader"));
            File.Copy(Path.Combine(presets,"SimplePBRMaterial","Resources","simple_pbr.graphShader"),Path.Combine(assets,"Surface.graphShader"));
            var js=new StringBuilder("// @input Asset.Material flat\n// @input Asset.Material surface\n// @input Asset.Material decal\n");
            bool live=options.mode==BuildMode.Live;
            foreach(string file in new[]{"math.js","codec.js","geometry.js","physics.js","visual.js","bindings.js","engine.js","lens.js"})
                js.AppendLine(Source(file));
            if(live||scene?.data["lines"]!=null)js.AppendLine(Source("lines.js"));
            if(scene?.data["animation"]!=null)js.AppendLine(Source("animator.js"));
            if(live||scene?.data["ui"]!=null)js.AppendLine(Source("ui.js"));
            if(!live&&scene?.data["ui"]!=null)js.AppendLine(Source("navigation.js"));
            if(live||scene?.data["clip"]!=null)js.AppendLine(Source("clipping.js"));
            if(scene?.data["scroll"]!=null)js.AppendLine(Source("scroll.js"));
            if(scene?.data["keyboard"]!=null)js.AppendLine(Source("textInput.js")).AppendLine(Source("keyboard.js"));
            if(scene?.data["input"]!=null)js.AppendLine(Source("input.js"));
            bool tracking=live||scene?.data["xr"]!=null;
            if(tracking){
                Copy(Path.Combine(source,"XR~","Tracking"),Path.Combine(assets,"Tracking"));
                if(!live&&scene?.data["xr"]?["rig"]!=null)js.AppendLine(Source("xrRig.js"));
                if(scene?.data["xr"]?["limits"]!=null)js.AppendLine(Source("handshapes.js"));
                js.AppendLine(Source("spatial.js")).AppendLine(Source("interaction.js")).AppendLine(Source("tracking.js"));
                js.AppendLine("var polyHands=[requireAsset('./Tracking/HandLeft.handTracking3D'),requireAsset('./Tracking/HandRight.handTracking3D')];");
            }
            if(live&&options.encryptedLan)js.AppendLine(File.ReadAllText(Path.Combine(source,"Tools~","lan.js")));
            if(live&&options.liveTextInput)js.AppendLine(Source("keyboard.js")).AppendLine(Source("liveKeyboard.js"));
            if(live)js.AppendLine(Source("liveHands.js")).AppendLine(Source("live.js"));
            js.AppendLine(string.IsNullOrEmpty(options.extension)?Source("extension.js"):File.ReadAllText(options.extension));
            string library="null";
            if(options.native)
            {
                var dir=Path.Combine(assets,"NativeModules");
                Directory.CreateDirectory(dir);
                foreach(string file in new[]{"libpolyspecs.so","libpolyspecs.dylib"})
                {
                    var src=Path.Combine(source,"Native~","prebuilt",file);
                    if(!File.Exists(src)&&file.EndsWith("dylib",StringComparison.Ordinal)&&Application.platform!=RuntimePlatform.OSXEditor)continue;
                    File.Copy(src,Path.Combine(dir,file));
                }
                library="requireAsset('./NativeModules/libpolyspecs.so')";
            }
            js.AppendLine("var polyTracks={};");
            if(scene!=null)foreach(var pair in scene.assets.sounds)
            {
                File.WriteAllBytes(Path.Combine(assets,pair.Key+".wav"),pair.Value);
                js.AppendLine("polyTracks['"+pair.Key+"']=requireAsset('./"+pair.Key+".wav');");
            }
            if(live)
            {
                js.Append("var polyConfig={live:true,lan:").Append(options.encryptedLan?"true":"false").Append(",endpoint:").Append(Quote(options.endpoint)).Append(",key:").Append(Quote(options.pairingKey)).AppendLine("};");
            }
            else
            {
                var data=scene.data.ToString(Formatting.None);
                if(data.Contains("\"NaN\"")||data.Contains("\"Infinity\"")||data.Contains("\"-Infinity\""))throw new InvalidDataException("Found non-finite scene values.");
                File.WriteAllText(Path.Combine(Path.GetDirectoryName(project),"scene.json"),data);
                File.WriteAllText(Path.Combine(Path.GetDirectoryName(project),"methods.js"),scene.program);
                js.Append("var polyConfig={data:").Append(data).Append(",program:").Append(scene.program).AppendLine("};");
            }
            js.AppendLine("polyHost(polyConfig,"+library+",polyTracks,polyExtension,"+(tracking?"polyHands":"null")+");");
            File.WriteAllText(Path.Combine(assets,"Bridge.js"),js.ToString(),new UTF8Encoding(false));
            report.sourceBytes=Directory.GetFiles(project,"*",SearchOption.AllDirectories).Sum(f=>new FileInfo(f).Length);
        }
        static void RunStudio(string executable,string project,string output,string logFile)
        {
            string Arg(string text)=>"\""+text.Replace("\\","\\\\").Replace("\"","\\\"")+"\"";
            var start=new ProcessStartInfo(executable,"--exec export-lens --source "+Arg(Path.Combine(project,"PolySpecs.esproj"))+
                " --destination "+Arg(output)+" --pack SPK --api-level Public --log-level Warning")
                {UseShellExecute=false,RedirectStandardError=true,RedirectStandardOutput=true,CreateNoWindow=true};
            using var proc=Process.Start(start)??throw new IOException("Unable to launch Lens Studio.");
            var stdout=proc.StandardOutput.ReadToEndAsync();var stderr=proc.StandardError.ReadToEndAsync();
            if(!proc.WaitForExit(300000)){proc.Kill();throw new TimeoutException("Lens Studio export exceeded five minutes.");}
            string log=stdout.Result+"\n"+stderr.Result;
            File.WriteAllText(logFile,log);
            if(proc.ExitCode!=0||Regex.IsMatch(log,@"(?m)^[EF] \d\d:"))
                throw new InvalidDataException("Lens Studio reported export errors. See build.log (exit "+proc.ExitCode+").");
        }
        /// <summary>Entry point for Unity -executeMethod. Use -polyScene, -polyOutput, -polyPackage and -polyMode.</summary>
        public static void Batch()
        {
            string[] args=Environment.GetCommandLineArgs();
            string Option(string key,string def){int i=Array.IndexOf(args,key);return i<0?def:args[i+1];}
            string scene=Option("-polyScene",null);
            if(scene!=null)UnityEditor.SceneManagement.EditorSceneManager.OpenScene(scene);
            var opts=new BuildOptions{mode=(BuildMode)Enum.Parse(typeof(BuildMode),Option("-polyMode","Standalone"),true)};
            opts.lensStudio=Option("-polyStudio",opts.lensStudio);
            opts.packageId=Option("-polyId",opts.packageId);opts.version=Option("-polyVersion",opts.version);
            opts.budgetBytes=long.Parse(Option("-polyBudget",opts.budgetBytes.ToString()));
            opts.textureLimit=int.Parse(Option("-polyTexture","512"));
            opts.native=bool.Parse(Option("-polyNative","true"));
            opts.fitTextures=bool.Parse(Option("-polyFit","true"));
            opts.extension=Option("-polyExtension","");
            opts.warningsAsErrors=args.Contains("-polyStrict");
            opts.endpoint=Option("-polyEndpoint",opts.endpoint);
            opts.pairingKey=Environment.GetEnvironmentVariable("POLYSPECS_KEY");
            string output=Option("-polyOutput","Builds/PolySpecs/"+DateTime.UtcNow.ToString("yyyyMMdd-HHmmss"));
            var report=Build(output,opts,bool.Parse(Option("-polyPackage","true")));
            if(report.Failed)throw new InvalidOperationException(report.ToJson());
            UnityEngine.Debug.Log(report.ToJson());
        }
    }
}
