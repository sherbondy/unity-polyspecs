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
    public static partial class LensBuild
    {
        static bool StreamAudio(SceneCompiler scene)=>scene!=null&&
            (scene.data["voices"]?["output"]!=null||scene.assets.sounds.Count>0&&
             (scene.data["voices"]?["effects"]!=null||scene.assets.sounds.Values.Any(AssetCompiler.IsVorbis)));

        /// <summary>Validate the active scene without writing output.</summary>
        public static BuildReport Analyze(BuildOptions options)
        {
            var report=new BuildReport();
            if(options?.preparedPlayer!=null){
                options=options.Copy();
                if(!options.preparedPlayer.Attach(options,report))return report;
            }
            Compile(options,report);
            return report;
        }
        static SceneCompiler Compile(BuildOptions options,BuildReport report)
        {
            if(options==null)throw new ArgumentNullException(nameof(options));
            ContentPages.Validate(options,report);
            if(options.frameTestSeconds!=0&&(options.frameTestSeconds<15||options.frameTestSeconds>3600||options.mode!=BuildMode.Standalone))
                report.Error("PS490","Frame test","Use a standalone build and 15–3600 seconds, or set frameTestSeconds to zero.");
            if(!Enum.IsDefined(typeof(EmojiFallbackMode),options.emojiFallback))
                report.Error("PS483","Build","Select WhenMissing, Always or Disabled for the emoji fallback.");
            if(!Regex.IsMatch(options.packageId??"",@"\A[a-z][a-z0-9]*(\.[a-z][a-z0-9]*){2,}\z"))
                report.Error("PS300","Package ID","Use a lowercase reverse DNS package id with at least three segments.");
            if(!Regex.IsMatch(options.version??"",@"\A[0-9]+\.[0-9]+\.[0-9]+\z"))
                report.Error("PS301","Version","Use three decimal numbers such as 1.0.0.");
            if(!Enum.IsDefined(typeof(ScriptTarget),options.scriptTarget))report.Error("PS306","Build","Unknown standalone script target.");
            if(ScriptCompiler.DefineError(options.extraScriptingDefines) is string defineError)
                report.Error("PS306","Build",defineError);
            if(!Enum.IsDefined(typeof(PlayerProfile),options.playerProfile))report.Error("PS306","Build","Unknown runtime player profile.");
            if(!Enum.IsDefined(typeof(PhysicsBackend3D),options.physics3D))report.Error("PS306","Build","Unknown 3D physics backend.");
            if(options.physics3D==PhysicsBackend3D.PhysX&&!options.native&&options.mode==BuildMode.Standalone)
                report.Error("PS315","Build","PhysX requires the native module. Enable it or select Compact for simple 3D contacts.");
            if(!Enum.IsDefined(typeof(PhysicsBackend2D),options.physics2D))report.Error("PS306","Build","Unknown 2D physics backend.");
            if(!Enum.IsDefined(typeof(AudioEncoding),options.audioEncoding))report.Error("PS306","Build","Unknown audio encoding.");
            if(!Enum.IsDefined(typeof(BuildMode),options.mode))report.Error("PS306","Build","Unknown build mode.");
            if(!float.IsFinite(options.displayAspect)||options.displayAspect!=0&&(options.displayAspect<.1f||options.displayAspect>10))
                report.Error("PS311","Display","Use 0 for automatic aspect, or a width-to-height ratio from 0.1 to 10.");
            if(!float.IsFinite(options.viewportDpi)||options.viewportDpi<0)
                report.Error("PS311","Display","Use 0 for automatic density or a finite positive logical DPI.");
            if(options.viewportWidth<0||options.viewportWidth>32768)
                report.Error("PS311","Display","Use 0 for automatic sizing or a logical viewport width of 1 to 32768 pixels.");
            if(!float.IsFinite(options.screenDistance)||options.screenDistance!=0&&(options.screenDistance<.25f||options.screenDistance>5f)||
               !float.IsFinite(options.screenWidth)||options.screenWidth!=0&&(options.screenWidth<.1f||options.screenWidth>3f))
                report.Error("PS314","Display","Use 0 for automatic values, 0.25–5 m for screen distance or 0.1–3 m for screen width.");
            var panelKeys=options.PanelKeys;
            if(!Enum.IsDefined(typeof(ScreenControls),options.screenControls)||panelKeys.Length>6||
               panelKeys.Any(k=>k==null))
                report.Error("PS312","Display","Choose a screen control mode and up to six keyboard, mouse or joystick KeyCode names separated by spaces, such as Space E Mouse1 Escape.");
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
                    report.Warn("PS310","Device connection",uri?.Scheme=="wss"?
                        "Encrypted development tunnel. Keep this Lens private and stop the tunnel after testing.":
                        "Experimental transport with authenticated, encrypted frames. Keep this Lens private.");
                }
                else if(options.endpoint?.StartsWith("ws://",StringComparison.OrdinalIgnoreCase)==true)
                    report.Warn("PS308","Local session","Loopback connects local previews. Use a device connection or WSS tunnel for glasses.");
                report.scene="Play to Lens";report.unity=Application.unityVersion;report.mode=options.mode.ToString();
                report.budgetBytes=options.Budget;report.packageId=options.packageId;
                return null;
            }
            if(options.bluetoothGamepad&&options.mode==BuildMode.Standalone)
                report.Warn("PS313","Bluetooth gamepad","This build requests experimental Lens APIs. Use it for private testing and disable Bluetooth gamepad for distribution.");
            if(options.allowInsecureWeb&&options.mode==BuildMode.Standalone)
                report.Warn("PS319","Experimental HTTP","Unencrypted HTTP is for private development only. Switch to HTTPS and disable Experimental HTTP before distribution.");
            var compiler=new SceneCompiler(options,report);
            if(options.mode==BuildMode.Standalone){
                try { compiler.scripts.PreparePlayerCode(options.scriptTarget,options.profileFrames,options.extraScriptingDefines); }
                catch(Exception e) {
                    var reason=e is System.Reflection.TargetInvocationException?e.GetBaseException().Message:e.Message;
                    report.Error("PS323","Player scripts","Could not prepare the selected player assemblies. "+reason);
                    return compiler;
                }
            }
            compiler.ConfigureRendererFeatures();
            compiler.scripts.CaptureTypes(()=>compiler.Capture());
            if(!report.Failed)compiler.CheckRendererFeatures();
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
            bool reducedTextures=false;
            chosen.audioVariants=new AudioVariants();
            var checks=new System.Collections.Generic.List<JObject>();
            try
            {
                if(chosen.preparedPlayer!=null){
                    if(!chosen.preparedPlayer.Attach(chosen,report))return report;
                }else if(chosen.runUnityBuild&&!PrepareAssets(output,chosen,report))return report;
                var preparation=report;
                for(;;)
                {
                    report=preparation.BeginAttempt(++attempts);
                    var compiler=Compile(chosen,report);
                    if(report.Failed)return report;
                    if(chosen.audioEncoding!=options.audioEncoding)report.Warn("PS363","Budget","Adaptive audio switched to "+
                        chosen.audioEncoding+" tracks to fit the package budget. Check audio in Preview.");
                    if(reducedTextures)report.Warn("PS309","Budget","Automatic fit reduced the texture limit to "+report.textureLimit+" pixels in "+attempts+" attempts. Check visuals.");
                    string stage=Path.Combine(output,".staging-"+Guid.NewGuid().ToString("N"));
                    Directory.CreateDirectory(stage);
                    try
                    {
                        string project=Path.Combine(stage,"Project");
                        Emit(project,compiler,chosen,report);
                        string file=null;
                        if(package)
                        {
                            CheckBridge(project,report);
                            if(report.Failed)return report;
                            file=SignProject(project,stage,Path.Combine(output,"build.log"),
                                (source,dest)=>RunStudio(chosen.lensStudio,source,dest));
                            PackageVerifier.Verify(file,chosen,report,compiler?.data["navMesh"]?["builder"]!=null,
                                compiler?.data["fontEngine"]?["native"]!=null,
                                (compiler?.data["compute"]?["shaders"] as JObject)?.Count>0,compiler?.plugin!=null,compiler?.data["archive"]!=null,compiler?.data["fabric"]!=null,StreamAudio(compiler),compiler?.data["world2D"]?["nativeStep"]!=null,compiler?.data["imageNative"]!=null,compiler?.data["physicsCore2D"]!=null);
                            bool over=report.packageBytes>chosen.Budget;
                            bool smaller=chosen.fitTextures&&report.textureLimit>64&&report.textures>0;
                            checks.Add(new JObject{{"textureLimit",report.textureLimit},{"audio",chosen.audioEncoding.ToString()},
                                {"bytes",report.packageBytes},{"withinBudget",!over}});
                            report.sizeChecks.AddRange(checks);
                            if(over&&!chosen.warningsAsErrors){
                                bool adaptive=options.audioEncoding==AudioEncoding.Adaptive;
                                var assets=compiler?.assets;
                                // A texture retry also retries the highest fidelity soundtrack.
                                // Avoid an audio-only retry when even removing the audio payload
                                // cannot close the gap. Always verify the final signed file.
                                if(adaptive&&assets!=null&&assets.reducibleBytes>0&&
                                    (!smaller||report.packageBytes-chosen.Budget<=assets.reducibleBytes*2+262144)){
                                    if(chosen.audioEncoding==AudioEncoding.Adaptive){
                                        chosen.audioEncoding=assets.hasStereo?AudioEncoding.Balanced:AudioEncoding.Compact;
                                        continue;
                                    }
                                    if(chosen.audioEncoding==AudioEncoding.Balanced&&assets.hasStereo){
                                        chosen.audioEncoding=AudioEncoding.Compact;
                                        continue;
                                    }
                                }
                                if(smaller){
                                    reducedTextures=true;
                                    chosen.audioEncoding=options.audioEncoding;
                                    chosen.textureLimit=Math.Max(64,report.textureLimit/2);
                                    continue;
                                }
                            }
                        }
                        Directory.Move(project,Path.Combine(output,"Project"));
                        if(report.contentFiles>0)Directory.Move(Path.Combine(stage,"Content"),Path.Combine(output,"Content"));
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
                report.Error(ex is NativePluginBuild.CompileError?"PS352":"PS399","Build",ex.Message);
            }
            finally{
                if(chosen.preparedPlayer==null)chosen.preparedAssets?.Dispose();
                File.WriteAllText(Path.Combine(output,"report.json"),report.ToJson());
            }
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
        // The user's local Uber Unlit preset multiplies sprite texture and
        // vertex RGBA. Only particle / variable color builds need this pass.
        static void VertexColorMaterial(string assets,string presets)
        {
            const string shader="82812fca-ba96-49cc-8b46-0be0bb8c11bb";
            const string material="0f0aee05-5f70-4dd0-9e55-04e65333107c";
            string PathOf(string name)=>Path.Combine(assets,name);
            void Variant(string src,string dst,params (string from,string to)[] changes)
            {
                var body=File.ReadAllText(PathOf(src));
                foreach(var pair in changes){
                    if(!body.Contains(pair.from))throw new InvalidDataException("Missing material template field "+pair.from);
                    body=body.Replace(pair.from,pair.to);
                }
                File.WriteAllText(PathOf(dst),body);
            }
            var preset=Path.Combine(presets,"UberUnlitMaterial","Resources","uber_unlit.graphShader");
            if(!File.Exists(preset)||!File.ReadAllText(preset).Contains("NODE_38_DROPLIST_ITEM"))
                throw new InvalidDataException("Install a Lens Studio build with the Uber Unlit vertex color preset.");
            File.Copy(preset,PathOf("Vertex.graphShader"));
            Variant("Flat.graphShader.meta","Vertex.graphShader.meta",("a44d7b3f-9aad-5aac-b49a-163c4846edea",shader),
                ("a1caa43e-b0ea-5edd-a287-c8a5ff2170ef","a140441f-2434-49c2-9abb-35bbd8ef5cc4"));
            Variant("Decal.mat","Vertex.mat",("a44d7b3f-9aad-5aac-b49a-163c4846edea",shader),
                ("5780107f-6d76-58c1-9b8b-fd72f9999ac6",material),
                ("fc5bc99d-529d-571c-9fa3-b34b27bdb8f1","d7afb0b7-a615-4cd9-b0a1-4943a4a6dd8b"),
                ("Defines: [ENABLE_BASE_TEX]","Defines: [ENABLE_BASE_TEX, NODE_38_DROPLIST_ITEM 1]"),
                ("DepthWrite: true","DepthWrite: false"));
            Variant("Decal.mat.meta","Vertex.mat.meta",("5780107f-6d76-58c1-9b8b-fd72f9999ac6",material),
                ("f5a56761-ed9d-5749-8631-c1cfb23e243b","24b84f27-281a-4389-941e-c61c09648448"));
            Variant("Stage.scene","Stage.scene",("  ScriptTypes:","      vertex: !<reference.Material> "+material+"\n  ScriptTypes:"));
        }
        static void OcclusionCode(Action<string,string> texture,Action<string> emit)
        {
            texture("occlusionTex","Contour depths");
            // Smooth only when requested. A single strip is shared by
            // the radiance and direction passes for the same lamp.
            emit("vec2 location = system.getSurfacePositionObjectSpace().xy * contourInfoInput.x;");
            emit("float distanceXY = min(0.998, length(location));");
            emit("float axis = location.x / max(0.00001, abs(location.x) + abs(location.y));");
            emit("float angle = (location.y < 0.0 ? 3.0 + axis : 1.0 - axis) * 0.25;");
            emit("float width = contourInfoInput.z * distanceXY;");
            emit("float total = 0.0;");
            for(int i=0;i<5;i++){
                string suffix=i.ToString(),sample="depths"+suffix;
                string offset=new[]{"-1.0","-0.5","0.0","0.5","1.0"}[i];
                string weight=new[]{"0.08","0.24","0.36","0.24","0.08"}[i];
                emit("vec3 "+sample+" = occlusionTexInput.sample(vec2(fract(angle + "+offset+" * width), 0.5)).rgb;");
                emit("total += "+weight+" * max(step("+sample+".r, distanceXY), step("+sample+".g, distanceXY) * step(distanceXY, "+sample+".b));");
            }
            emit("float shade = mix(total, smoothstep(0.0,1.0,total),contourInfoInput.w);");
            emit("coverage.a *= 1.0 - contourInfoInput.y * shade;");
        }
        static void LightVolume(string assets,string presets,bool cookie,bool shadow=false,bool color=false)
        {
            string slot=(shadow?(cookie?"shadedCookie":"shadedLamp"):(cookie?"cookie":"lamp"))+(color?"Color":"Direction");
            int first=shadow?2000+(cookie?10:0)+(color?5:0):cookie?55:45;
            PanelSurface(assets,presets,slot,first,(Texture,Emit)=>{
                Emit("vec4 coverage = baseTexture.sample(system.getSurfaceUVCoord0());");
                if(!cookie)Emit("coverage *= system.getSurfaceColor();");
                if(shadow)OcclusionCode(Texture,Emit);
                if(color){
                    Emit("result = coverage * colorInput1;");
                    return;
                }
                Emit("mat4 view = system.getMatrixViewWorld();");
                Emit("vec2 offset = (view * vec4(-system.getSurfacePositionObjectSpace(),0.0)).xy;");
                Emit("float scale = length((view * vec4(0.0,0.0,1.0,0.0)).xyz);");
                Emit("vec3 direction = normalize(vec3(offset,max(0.00001,scale * colorInput1.g)));");
                Emit("float energy = colorInput1.r * dot(coverage.rgb,vec3(0.299,0.587,0.114));");
                Emit("result = vec4(energy * vec3(0.5 + direction.xy * 0.5, 1.0), coverage.a * colorInput1.a);");
            },shadow);
        }
        static void RefractionSurface(string assets,string presets)
        {
            PanelSurface(assets,presets,"refraction",50,(Texture,Emit)=>{
                Texture("fieldTex","Screen displacement");
                Texture("backTex","Sorting layer");
                Emit("vec2 uv = system.getSurfaceUVCoord0();");
                Emit("vec4 foreground = baseTexture.sample(uv) * colorInput1 * system.getSurfaceColor();");
                Emit("vec3 field = fieldTexInput.sample(uv).rgb;");
                Emit("vec2 offset = (field.rg - vec2(128.0 / 255.0)) * 0.25;");
                Emit("vec2 screen = clamp(system.getScreenUVCoord() + offset, vec2(0.0), vec2(1.0));");
                Emit("vec4 sceneColor = backTexInput.sample(screen);");
                Emit("float background = (1.0 - foreground.a) * field.b * sceneColor.a;");
                Emit("float opacity = foreground.a + background;");
                Emit("vec3 mixed = (foreground.rgb * foreground.a + sceneColor.rgb * background) / max(opacity, 0.00001);");
                Emit("result = vec4(mixed, opacity);");
            });
        }
        // Bilinear filtering in a Linear project must decode each sRGB texel
        // before interpolating. Panel materials write display-encoded RGB.
        // alpha stays linear throughout. The pass also accepts linear textures
        // and point filtering, both of which need only a single sample.
        static void SampleSprite(Action<string> emit)
        {
            string Decode(string v)=>"mix("+v+"/12.92,pow(max(("+v+"+0.055)/1.055,vec3(0.0)),vec3(2.4)),step(vec3(0.04045),"+v+"))";
            emit("vec2 uv=system.getSurfaceUVCoord0();");
            emit("vec4 ink;");
            emit("if(texelInfoInput.z>1.5){");
            emit("    vec2 coords=uv*texelInfoInput.xy-0.5;");
            emit("    vec2 blendUV=fract(coords);");
            emit("    vec2 st=floor(coords)+0.5;");
            for(int i=0;i<4;i++){
                string v="tap"+i;
                emit("    vec4 "+v+"=baseTexture.sample((st+vec2("+(i&1)+".0,"+(i>>1)+".0))/texelInfoInput.xy);");
                emit("    "+v+".rgb="+Decode(v+".rgb")+";");
            }
            emit("    ink=mix(mix(tap0,tap1,blendUV.x),mix(tap2,tap3,blendUV.x),blendUV.y);");
            emit("}else{");
            emit("    ink=baseTexture.sample(uv);");
            emit("    if(texelInfoInput.z>0.5)ink.rgb="+Decode("ink.rgb")+";");
            emit("}");
        }

        // Use the same shading for individual sprites and tile batches.

        static void LightSurface(string assets,string presets,bool batch,bool linear,JArray styles,bool colors=false)
        {
            PanelSurface(assets,presets,batch?"litBatch":"litSprite",batch?20:10,(Texture,Emit)=>{
                string Decode(string c)=>linear?"mix("+c+" / 12.92, pow(("+c+" + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), "+c+"))":c;
                bool masked=styles.Any(s=>(int)s[2]!=0);
                Emit("vec2 uv = system.getSurfaceUVCoord0();");
                Emit("vec4 surfaceColor = baseTexture.sample(uv) * colorInput1;");
                if(batch)Emit("surfaceColor *= system.getSurfaceColor();");
                Emit("vec3 c = max(surfaceColor.rgb, vec3(0.0));");
                Emit("vec3 albedo = "+Decode("c")+";");
                if(colors){
                    Emit("if(spriteVertexInput.x>0.5){");
                    Emit("    vec4 tint=system.getSurfaceColor();");
                    Emit("    albedo*=tint.rgb;");
                    Emit("    surfaceColor.a*=tint.a;");
                    Emit("}");
                }
                if(masked){
                    Texture("spriteMask","Sprite mask");
                    Emit("vec4 maskValue = spriteMaskInput.sample(uv);");
                    if(linear)Emit("maskValue.rgb = "+Decode("maskValue.rgb")+";");
                }
                Emit("vec2 screen = system.getScreenUVCoord();");
                if(styles.Any(s=>s.Count()>3&&(bool)s[3])){
                    Texture("normalTex","Sprite normal");
                    Emit("vec4 sampleN = normalTexInput.sample(uv);");
                    Emit("vec2 normalXY = vec2(sampleN.r * sampleN.a, sampleN.g) * 2.0 - 1.0;");
                    LightingCode.Normal(Emit,"vec3(normalXY,sqrt(max(0.0,1.0-dot(normalXY,normalXY))))");
                }
                Emit("vec3 shaded = vec3(0.0);");
                foreach(var style in styles)
                {
                    int index=(int)style[0],mode=(int)style[1],mask=(int)style[2];
                    string sampler="lightBuffer"+index;
                    Texture(sampler,"Light buffer "+index);
                    string gate="";
                    if(mask!=0){
                        string channel="maskValue."+"rgba"[(mask-1)%4];
                        gate=mask>4?" * (1.0 - "+channel+")":" * "+channel;
                    }
                    string factor=mode==1?"albedo * ":"";
                    string light="lobe"+index;
                    Emit("vec3 "+light+" = "+sampler+"Input.sample(screen).rgb;");
                    if(style.Count()>3&&(bool)style[3]){
                        Texture("direction"+index,"Light direction "+index);
                        LightingCode.Response(Emit,light,"direction"+index+"Input",index);
                    }
                    Emit("shaded "+(mode==2?"-=":"+=")+" "+factor+light+" * 4.0"+gate+";");
                }
                if(linear){
                    Emit("shaded = max(shaded, vec3(0.0));");
                    Emit("shaded = mix(12.92 * shaded, 1.055 * pow(shaded, vec3(0.416666667)) - 0.055, step(vec3(0.0031308), shaded));");
                }
                Emit("result = vec4(shaded, surfaceColor.a);");
            },parameters:colors?new[]{"spriteVertex"}:null);
        }
        static void PanelSurface(string assets,string presets,string slot,int first,Action<Action<string,string>,Action<string>> compile,bool contour=false,
            string[] parameters=null)
        {
            var preset=Path.Combine(presets,"CodeNodeMaterial","Resources","codeNode.graphShader");
            var source=File.ReadAllText(preset).Replace("\r\n","\n");
            int start=source.IndexOf("    Node0:\n",StringComparison.Ordinal);
            int end=source.IndexOf("    Node1:\n",StringComparison.Ordinal);
            int code=source.IndexOf("            input_texture_2d ",StringComparison.Ordinal);
            int finish=source.IndexOf("        CustomCodeNodeAsset:",StringComparison.Ordinal);
            if(start<0||end<=start||code<end||finish<=code||!source.Contains("  IsSubGraph3: true")||
                !source.Contains("        colorInput1:\n")||source.Contains("    Node4:\n"))
                throw new InvalidDataException("Install the Lens Studio Code Node material preset for panel shaders.");
            var extra=new StringBuilder();
            var links=new StringBuilder();
            var flags=new StringBuilder();
            var declarations=new StringBuilder();
            var body=new StringBuilder();
            int slotIndex=4;
            void Texture(string binding,string caption)
            {
                int id=slotIndex++,level=id==4?3:id;
                extra.Append(source.Substring(start,end-start).Replace("Node0:","Node"+id+":")
                    .Replace("DependencyIndex: 0","DependencyIndex: "+id).Replace("LevelID: 2","LevelID: "+level)
                    .Replace("baseTex",binding).Replace("Base Tex",caption).Replace("PositionY: 54","PositionY: "+(-220*(id-3))));
                flags.Append("\n  IsSubGraph"+id+": true");
                links.Append("        "+binding+"Input:\n          ClassType2: TEXTURE_OBJECT_2D\n          Connection0:\n            NodeLevelID: "+level+"\n            PortID: Texture\n");
                declarations.Append("            input_texture_2d "+binding+"Input;\n");
            }
            void Emit(string statement)=>body.Append("                "+statement+"\n");
            compile(Texture,Emit);
            void Parameter(string name,string title){
                int id=slotIndex++,level=id==4?3:id;
                int endParameter=source.IndexOf("    Node2:\n",StringComparison.Ordinal);
                if(endParameter<=end)throw new InvalidDataException("Code Node preset lacks a color parameter.");
                extra.Append(source.Substring(end,endParameter-end).Replace("Node1:","Node"+id+":")
                    .Replace("DependencyIndex: 1","DependencyIndex: "+id).Replace("LevelID: 1","LevelID: "+level)
                    .Replace("baseColor",name).Replace("Base Color",title).Replace("PositionY: 176","PositionY: "+(440+160*id)));
                flags.Append("\n  IsSubGraph"+id+": true");
                links.Append("        "+name+"Input:\n          Connection0:\n            NodeLevelID: "+level+
                    "\n            PortID: Output\n          Variable: [0.0, 0.0, 0.0, 0.0]\n");
                declarations.Append("            input_vec4 "+name+"Input;\n");
            }
            if(contour)Parameter("contourInfo","Shadow options");
            if(parameters!=null)foreach(string key in parameters)Parameter(key,key);
            string program="            input_texture_2d baseTexture;\n"+declarations+
                "            input_vec4 colorInput1;\n            output_vec4 result;\n            void main() {\n"+body+"            }\n";
            source=(source.Substring(0,code)+program+source.Substring(finish))
                .Replace("        colorInput1:\n",links+"        colorInput1:\n")
                .Replace("  IsSubGraph0: true",extra+"  IsSubGraph0: true")
                .Replace("  IsSubGraph3: true","  IsSubGraph3: true"+flags);
            WriteCodeSurface(assets,slot,first,source);
        }
        // Match the XRI hand mask's five independent finger bits, green
        // highlight weight and view-dependent edge. Other fresnel materials
        // share the same generated graph but do not sample a hand mask.
        static void HighlightSurface(string assets,string presets)
        {
            var source=File.ReadAllText(Path.Combine(presets,"CodeNodeMaterial","Resources","codeNode.graphShader")).Replace("\r\n","\n");
            int param=source.IndexOf("    Node1:\n",StringComparison.Ordinal);
            int end=source.IndexOf("    Node2:\n",StringComparison.Ordinal);
            int code=source.IndexOf("            input_texture_2d ",StringComparison.Ordinal);
            int finish=source.IndexOf("        CustomCodeNodeAsset:",StringComparison.Ordinal);
            if(param<0||end<=param||code<end||finish<=code||!source.Contains("  IsSubGraph3: true")||
                !source.Contains("        colorInput1:\n")||source.Contains("    Node4:\n"))
                throw new InvalidDataException("Install the Lens Studio Code Node material preset for XR highlights.");
            var extra=new StringBuilder();
            var links=new StringBuilder();
            var flags=new StringBuilder();
            var program=new StringBuilder("            input_texture_2d baseTexture;\n            input_vec4 colorInput1;\n");
            var keys=new[]{"edgeInk","edgeOptions","digit0","digit1","digit2","digit3","digit4"};
            for(int i=0;i<keys.Length;i++){
                int id=i+4,level=id==4?3:id;
                string name=keys[i];
                extra.Append(source.Substring(param,end-param).Replace("Node1:","Node"+id+":")
                    .Replace("DependencyIndex: 1","DependencyIndex: "+id).Replace("LevelID: 1","LevelID: "+level)
                    .Replace("baseColor",name).Replace("Base Color","XR "+name).Replace("PositionY: 176","PositionY: "+(400+180*i)));
                flags.Append("\n  IsSubGraph"+id+": true");
                links.Append("        "+name+"Input:\n          Connection0:\n            NodeLevelID: "+level+
                    "\n            PortID: Output\n          Variable: [0.0, 0.0, 0.0, 0.0]\n");
                program.Append("            input_vec4 "+name+"Input;\n");
            }
            program.Append(@"            output_vec4 result;
            void main() {
                vec3 N = normalize(system.getSurfaceNormalWorldSpace());
                vec3 V = normalize(system.getViewVector());
                float rim = pow(clamp(1.0 - abs(dot(N,V)),0.0,1.0),max(edgeOptionsInput.x,0.001));
                vec4 bodyInk = colorInput1;
                if (edgeOptionsInput.y > 0.5) {
                    vec4 maskValue = baseTexture.sample(system.getSurfaceUVCoord0());
                    float bits = floor(maskValue.r * 255.0 + 0.5);
                    vec4 ink = vec4(0.0);
");
            for(int i=0;i<5;i++)
                program.Append("                    ink += digit"+i+"Input * mod(floor(bits / "+(1<<i)+".0),2.0);\n");
            program.Append(@"                    float w = clamp(ink.a * maskValue.g,0.0,1.0);
                    bodyInk.rgb = mix(bodyInk.rgb,ink.rgb,w);
                    bodyInk.a = max(bodyInk.a,w);
                }
                result = vec4(mix(bodyInk.rgb,edgeInkInput.rgb,rim),mix(bodyInk.a,edgeInkInput.a,rim));
            }
");
            source=(source.Substring(0,code)+program+source.Substring(finish))
                .Replace("        colorInput1:\n",links+"        colorInput1:\n")
                .Replace("  IsSubGraph0: true",extra+"  IsSubGraph0: true")
                .Replace("  IsSubGraph3: true","  IsSubGraph3: true"+flags);
            WriteCodeSurface(assets,"highlight",30,source);
        }
        // Resolve the Unity environment at the pixel's world direction. A
        // square 90-degree projection matches the orthographic sky pass.
        static void SkySurface(string assets,string presets)
        {
            PanelSurface(assets,presets,"skyLayer",9530,(texture,emit)=>{
                emit("vec2 p = (system.getSurfaceUVCoord0()*2.0-1.0)*skyProjectionInput.xy;");
                emit("vec3 v = vec3(p,1.0);");
                emit("vec3 q = skyRotationInput.xyz;");
                emit("vec3 d = v + 2.0*cross(q,cross(q,v)+skyRotationInput.w*v);");
                emit("vec3 a = abs(d);");
                emit("vec2 tile = vec2(0.0);");
                emit("vec2 face = vec2(0.0);");
                emit("if(a.x>=a.y && a.x>=a.z){");
                emit("  tile = vec2(d.x<0.0?1.0:0.0,0.0);");
                emit("  face = vec2(d.x<0.0?d.z:-d.z,d.y)/a.x;");
                emit("}else if(a.y>=a.z){");
                emit("  tile = d.y<0.0?vec2(0.0,1.0):vec2(2.0,0.0);");
                emit("  face = vec2(d.x,d.y<0.0?d.z:-d.z)/a.y;");
                emit("}else{");
                emit("  tile = vec2(d.z<0.0?2.0:1.0,1.0);");
                emit("  face = vec2(d.z<0.0?-d.x:d.x,d.y)/a.z;");
                emit("}");
                emit("vec2 coord = (tile+0.5+0.5*face*skyProjectionInput.z)/vec2(3.0,2.0);");
                emit("result = vec4(baseTexture.sample(coord).rgb,1.0)*colorInput1;");
            },parameters:new[]{"skyProjection","skyRotation"});
        }

        static void StencilSurface(string assets,string presets)
        {
            var source=File.ReadAllText(Path.Combine(presets,"CodeNodeMaterial","Resources","codeNode.graphShader")).Replace("\r\n","\n");
            int code=source.IndexOf("            input_texture_2d ",StringComparison.Ordinal);
            int finish=source.IndexOf("        CustomCodeNodeAsset:",StringComparison.Ordinal);
            if(code<0||finish<=code)throw new InvalidDataException("Install the Lens Studio Code Node preset for sprite masks.");
            const string program=@"            input_texture_2d baseTexture;
            input_vec4 colorInput1;
            output_vec4 result;
            void main() {
                vec4 texel = baseTexture.sample(system.getSurfaceUVCoord0());
                if (texel.a < colorInput1.a) discard;
                result = texel;
            }
";
            WriteCodeSurface(assets,"stencil",40,source.Substring(0,code)+program+source.Substring(finish));
        }
        static void WriteCodeSurface(string assets,string slot,int first,string source)
        {
            string FileAt(string name)=>Path.Combine(assets,name);
            string GuidAt(int i)=>"631ba9fc-4578-4557-90a8-4b7e7281"+(first+i).ToString("D4");
            string graph=GuidAt(0),material=GuidAt(1);
            File.WriteAllText(FileAt(slot+".graphShader"),source);
            File.WriteAllText(FileAt(slot+".graphShader.meta"),File.ReadAllText(FileAt("Flat.graphShader.meta"))
                .Replace("a44d7b3f-9aad-5aac-b49a-163c4846edea",graph).Replace("a1caa43e-b0ea-5edd-a287-c8a5ff2170ef",GuidAt(2)));
            File.WriteAllText(FileAt(slot+".mat"),File.ReadAllText(FileAt("Decal.mat"))
                .Replace("a44d7b3f-9aad-5aac-b49a-163c4846edea",graph)
                .Replace("5780107f-6d76-58c1-9b8b-fd72f9999ac6",material).Replace("fc5bc99d-529d-571c-9fa3-b34b27bdb8f1",GuidAt(3))
                .Replace("Defines: [ENABLE_BASE_TEX]","Defines: []").Replace("DepthWrite: true","DepthWrite: false"));
            File.WriteAllText(FileAt(slot+".mat.meta"),File.ReadAllText(FileAt("Decal.mat.meta"))
                .Replace("5780107f-6d76-58c1-9b8b-fd72f9999ac6",material).Replace("f5a56761-ed9d-5749-8631-c1cfb23e243b",GuidAt(4)));
            var scene=FileAt("Stage.scene");
            File.WriteAllText(scene,File.ReadAllText(scene).Replace("  ScriptTypes:","      "+slot+": !<reference.Material> "+material+"\n  ScriptTypes:"));
        }
        // A Lens can sign and launch even when a generated script input
        // is unbound. Check each material and screen texture by type, name
        // and actual resource ID before packaging or loading any extension.
        internal static void ValidateSurfaceInputs(string declarations,string stage,System.Collections.Generic.IEnumerable<string> assets)
        {
            var resources=new System.Collections.Generic.HashSet<string>();
            foreach(string line in assets){
                var match=Regex.Match(line??"", @"^- !<(Material|ScreenTexture|WorldMesh)/([0-9A-Fa-f-]+)>");
                if(!match.Success)continue;
                string key=(match.Groups[1].Value switch {"ScreenTexture"=>"Texture","WorldMesh"=>"RenderMesh",_=>"Material"})+"/"+match.Groups[2].Value;
                if(!resources.Add(key))throw new InvalidDataException("Duplicate generated resource "+key);
            }
            var slots=Regex.Matches(stage,@"(?m)^      (\w+): !<reference\.(Material|Texture|RenderMesh)> ([0-9A-Fa-f-]+)\r?$").Cast<Match>().ToLookup(m=>m.Groups[1].Value);
            var names=new System.Collections.Generic.HashSet<string>();
            foreach(Match match in Regex.Matches(declarations,@"(?m)^// @input Asset\.(Material|Texture|RenderMesh) (\w+)\r?$")){
                string name=match.Groups[2].Value;
                var bindings=slots[name];
                if(!names.Add(name)||bindings.Count()!=1)
                    throw new InvalidDataException("Missing or repeated generated input "+name);
                var binding=bindings.First();
                if(binding.Groups[2].Value!=match.Groups[1].Value||
                    !resources.Contains(binding.Groups[2].Value+"/"+binding.Groups[3].Value))
                    throw new InvalidDataException("Generated input has no matching "+match.Groups[1].Value+" asset: "+name);
            }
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
            if((options.mode==BuildMode.Live&&options.endpoint.StartsWith("ws://",StringComparison.OrdinalIgnoreCase))||
                (options.mode==BuildMode.Standalone&&(options.bluetoothGamepad||options.allowInsecureWeb||scene?.data["ar"]?["pointConfidence"]!=null)))
                text=text.Replace("  lensName:", "  lensDescriptors: [EXPERIMENTAL_API]\n  lensName:");
            File.WriteAllText(template,text);
            // Use the graph presets shipped with the developer's own installation.
            var presets=Path.GetFullPath(Path.Combine(Path.GetDirectoryName(options.lensStudio)??"",Application.platform==RuntimePlatform.OSXEditor?"..":".","JsPlugins","PresetsRegistry","Assets"));
            File.Copy(Path.Combine(presets,"UnlitMaterial","Resources","unlit.graphShader"),Path.Combine(assets,"Flat.graphShader"));
            File.Copy(Path.Combine(presets,"SimplePBRMaterial","Resources","simple_pbr.graphShader"),Path.Combine(assets,"Surface.graphShader"));
            var js=new StringBuilder("// @input Asset.Material flat\n// @input Asset.Material surface\n// @input Asset.Material decal\n");
            bool live=options.mode==BuildMode.Live;
            bool litPanel=scene?.data["light2D"]!=null&&scene.data["hasDisplay"]!=null;
            int ao=scene?.data["hasDisplay"]!=null?(int?)scene.data["aoSamples"]??0:0;
            bool post=(bool?)scene?.data["post"]?["color"]==true;
            bool wide=(bool?)scene?.data["post"]?["wide"]==true;
            if(post){
                GradeSurface(assets,presets,wide);
                js.AppendLine("// @input Asset.Material gradeTable");
            }
            if(scene?.data["panelFilters"]!=null){
                PanelFilterSurface(assets,presets);
                js.AppendLine("// @input Asset.Material panelEffect");
                for(int i=0;i<scene.filterPrograms.Count;i++){
                    PanelFilterProgram(assets,presets,i,scene.filterPrograms[i]);
                    js.AppendLine("// @input Asset.Material panelFilter"+i);
                }
                js.AppendLine(Source("panelEffects.js"));
            }
            if(scene?.data["kernelWidth"]!=null){
                KernelSurface(assets,presets,(int)scene.data["kernelWidth"]);
                js.AppendLine("// @input Asset.Material filterPass");
            }
            if(scene?.data["colorPasses"]!=null||scene?.data["attachmentPasses"]!=null||scene?.data["unlitBlits"]!=null||ao>0||post){
                PassColorSurface(assets,presets,(int?)scene.data["colorWidth"]??20,ao,post,wide);
                js.AppendLine("// @input Asset.Material resolveColor");
            }
            if(live||scene?.data["spriteMasks"]!=null||scene?.data["canvasMasks"]!=null){
                StencilSurface(assets,presets);
                js.AppendLine("// @input Asset.Material stencil");
            }
            if(live||scene?.data["canvasMasks"]!=null){
                var glyphPreset=Path.Combine(presets,"Text2DMaterial","Resources","text_2d.graphShader");
                if(File.Exists(glyphPreset)){
                    WriteCodeSurface(assets,"maskedText",9440,File.ReadAllText(glyphPreset));
                    js.AppendLine("// @input Asset.Material maskedText");
                }else if(!live)scene.Report.Warn("PS222","Canvas","Install the Text2D material preset to clip partial glyphs.");
                js.AppendLine(Source("canvasMasks.js")).AppendLine(Source("canvasStencil.js"));
            }else if(scene?.data["canvasOrder"]!=null)js.AppendLine(Source("canvasMasks.js"));
            bool graphics=scene?.data["nodes"] is JArray list&&list.Any(n=>
                (string)n["kind"]=="UI.Image"||(string)n["kind"]=="UI.RawImage");
            bool spriteColors=scene?.data["spriteColors"]!=null;
            bool sprites=!live&&(QualitySettings.activeColorSpace==ColorSpace.Linear||spriteColors)&&
                (scene?.data["spriteAPI"]!=null||scene?.data["nodes"] is JArray items&&items.Any(n=>(string)n["kind"]=="SpriteRenderer"));
            bool layers=!live&&options.linearTransparency&&QualitySettings.activeColorSpace==ColorSpace.Linear&&
                (graphics||sprites||scene?.assets.transparentLit==true||scene?.assets.fingers==true||scene?.assets.legacyLines==true);
            if(!live&&scene?.data["ar"]?["meshes"]!=null){
                Copy(Path.Combine(source,"World~"),assets);
                js.AppendLine("// @input Asset.RenderMesh environment");
                string stage=Path.Combine(assets,"Stage.scene");
                File.WriteAllText(stage,File.ReadAllText(stage).Replace("  ScriptTypes:",
                    "      environment: !<reference.RenderMesh> dd07a1f6-db17-42b1-ab75-32064c2e0bc2\n  ScriptTypes:"));
            }
            if(layers){
                Copy(Path.Combine(source,"Screen~"),assets);
                js.AppendLine("// @input Asset.Texture sceneColor");
                string stage=Path.Combine(assets,"Stage.scene");
                File.WriteAllText(stage,File.ReadAllText(stage).Replace("  ScriptTypes:",
                    "      sceneColor: !<reference.Texture> 9df4989e-fc47-41ac-a23e-768db40487d4\n  ScriptTypes:"));
            }
            if(sprites&&!layers){
                GraphicSurface(assets,presets,false,spriteColors,QualitySettings.activeColorSpace==ColorSpace.Linear);
                js.AppendLine("// @input Asset.Material spriteColor");
            }
            if(scene?.data["skyLayer"]!=null){
                SkySurface(assets,presets);
                js.AppendLine("// @input Asset.Material skyLayer");
            }
            if(scene?.data["toolkit"]!=null){
                ToolkitSurface(assets,presets);
                js.AppendLine("// @input Asset.Material toolkitInk");
            }
            if(scene?.data["panelGlyphs"]!=null){
                PanelGlyphSurface(assets,presets);
                js.AppendLine("// @input Asset.Material toolkitGlyph");
            }
            if(scene?.assets.distanceFields==true){
                DistanceSurface(assets,presets);
                js.AppendLine("// @input Asset.Material distanceField");
            }
            if(layers&&(graphics||sprites)){
                GraphicSurface(assets,presets,true,spriteColors,true);
                js.AppendLine("// @input Asset.Material graphicLayer");
            }
            if(live||scene?.data["forward"]!=null){
                int count=live?4:(int)scene.data["forward"]["limit"];
                bool fixedExposure=scene?.data["forward"]?["fixedExposure"]!=null;
                int cookies=live?count:(int?)scene.data["forward"]["cookies"]??0;
                js.AppendLine(Source("forward.js"));
                bool fog=live||scene?.data["fog"]!=null;
                bool reflections=scene?.data["probes"]!=null||scene?.data["forward"]?["reflectionAtlas"]!=null;
                bool baked=scene?.data["forward"]?["baked"]!=null;
                ForwardSurface(assets,presets,js,count,0,false,fog,reflections,baked,cookies,fixedExposure);
                if(live||scene.assets.mapped)ForwardSurface(assets,presets,js,count,1,false,fog,reflections,baked,cookies,fixedExposure);
                if(live||scene.assets.normalMapped)ForwardSurface(assets,presets,js,count,2,false,fog,reflections,baked,cookies,fixedExposure);
                if(layers&&scene.assets.transparentLit){
                    ForwardSurface(assets,presets,js,count,0,true,fog,reflections,baked,cookies,fixedExposure);
                    if(scene.assets.mapped)ForwardSurface(assets,presets,js,count,1,true,fog,reflections,baked,cookies,fixedExposure);
                    if(scene.assets.normalMapped)ForwardSurface(assets,presets,js,count,2,true,fog,reflections,baked,cookies,fixedExposure);
                }
            }
            if(live||scene?.assets.legacyLines==true){
                LegacyLineSurface(assets,presets,false);
                js.AppendLine("// @input Asset.Material ribbon");
                if(layers){
                    LegacyLineSurface(assets,presets,true);
                    js.AppendLine("// @input Asset.Material ribbonLayer");
                }
            }
            if(live||scene?.assets.fingers==true){
                FingerSurface(assets,presets,layers);
                js.AppendLine("// @input Asset.Material fingers");
            }
            if(live||scene?.assets.highlights==true){
                HighlightSurface(assets,presets);
                js.AppendLine("// @input Asset.Material highlight");
            }
            if(scene!=null&&scene.shaders.Count>0){
                var preset=Path.Combine(presets,"CodeNodeMaterial","Resources","codeNode.graphShader");
                string graph=File.ReadAllText(preset).Replace("\r\n","\n");
                for(int i=0;i<scene.shaders.Count;i++){
                    var shader=scene.shaders[i];
                    WriteCodeSurface(assets,shader.id,60+5*i,PanelProgram(graph,shader));
                    js.AppendLine("// @input Asset.Material "+shader.id);
                }
                js.AppendLine(Source("panelPass.js"));
            }
            if(scene?.data["captureLayer"]!=null&&scene.data["hasDisplay"]!=null&&scene.data["graphs"]!=null){
                RefractionSurface(assets,presets);
                js.AppendLine("// @input Asset.Material refraction");
            }
            if(litPanel){
                bool linear=(bool?)scene.data["linear2D"]==true;
                var styles=(JArray)scene.data["lightStyles"];
                if(scene.data["normal2D"]!=null){
                    LightVolume(assets,presets,false);
                    LightVolume(assets,presets,true);
                    js.AppendLine("// @input Asset.Material lampDirection\n// @input Asset.Material cookieDirection");
                }
                if(scene.data["shadow2D"]!=null){
                    foreach(bool cookie in new[]{false,true}){
                        string name=cookie?"shadedCookie":"shadedLamp";
                        LightVolume(assets,presets,cookie,true,true);
                        js.AppendLine("// @input Asset.Material "+name+"Color");
                        if(scene.data["normal2D"]!=null){
                            LightVolume(assets,presets,cookie,true);
                            js.AppendLine("// @input Asset.Material "+name+"Direction");
                        }
                    }
                }
                LightSurface(assets,presets,false,linear,styles,spriteColors);
                LightSurface(assets,presets,true,linear,styles);
                js.AppendLine("// @input Asset.Material litSprite\n// @input Asset.Material litBatch");
                js.AppendLine(Source("lightPass.js"));
            }
            // Theme borders and rounded corners can generate colored
            // geometry even when no UXML or Painter2D call was exported.
            if(live||litPanel||scene?.data["spriteInstances"]!=null||scene?.data["gizmos"]!=null||scene?.data["physicsCore2D"]!=null||scene?.data["toolkit"]!=null||
                scene?.data["painter"]!=null||scene?.data["graphicEffects"]!=null||scene?.data["graphicMeshes"]!=null||scene?.data["mutableMeshes"]!=null||scene?.data["lines"]!=null||scene?.data["particles"]!=null||scene?.data["tiles"]!=null||scene?.data["comfort"]!=null)
            {
                VertexColorMaterial(assets,presets);
                js.AppendLine("// @input Asset.Material vertex");
                if(live||scene?.data["particleModels"]!=null)js.AppendLine(Source("particleModels.js"));
                if(scene?.data["particleContacts"]!=null)js.AppendLine(Source("particleContacts.js"));
                if(scene?.data["particleFields"]!=null)js.AppendLine(Source("particleFields.js"));
                if(scene?.data["particleLinks"]!=null)js.AppendLine(Source("particleLinks.js"));
                if(scene?.data["particleTriggers"]!=null)js.AppendLine(Source("particleTriggers.js"));
                if(scene?.data["surfaceEmission"]!=null)js.AppendLine(Source("surfaceEmission.js"));
                if(live||scene?.data["particleTrails"]!=null)js.AppendLine(Source("particleTrails.js"));
                if(live||scene?.data["particles"]!=null)js.AppendLine(Source("particles.js"));
            }
            if(scene?.data["listState"]!=null)DepthMaterials(assets,js,scene.data["depthComparisons"] as JArray);
            ValidateSurfaceInputs(js.ToString(),File.ReadAllText(Path.Combine(assets,"Stage.scene")),
                Directory.EnumerateFiles(assets,"*.mat").Concat(Directory.EnumerateFiles(assets,"*.screenTexture"))
                    .Concat(Directory.EnumerateFiles(assets,"*.worldmesh"))
                    .Select(path=>File.ReadLines(path).FirstOrDefault()));
            foreach(string file in new[]{"math.js","codec.js","geometry.js","physics.js","visual.js","cameras.js","bindings.js","engine.js","lens.js"})
                js.AppendLine(Source(file));
            if(scene?.data["keywordSpace"]!=null)js.AppendLine(Source("shaderKeywords.js"));
            if(scene?.data["materialOps"]!=null)js.AppendLine(Source("materialOps.js"));
            if(scene?.data["queries2D"]!=null)js.AppendLine(Source("queries2D.js"));
            if(scene?.data["joints3D"]!=null)js.AppendLine(Source("joints3D.js"));
            if(scene?.data["wheels"]!=null)js.AppendLine(Source("wheels.js"));
            if(scene?.data["world3D"]!=null)js.AppendLine(Source("world3D.js"));
            if(scene?.data["articulationValues"]!=null)js.AppendLine(Source("articulationValues.js"));
            if(scene?.data["articulations"]!=null)js.AppendLine(Source("articulations.js"));
            if(scene?.data["world2D"]!=null){
                js.AppendLine(Source("boxCore.js"));
                js.AppendLine(Source("capsules2D.js"));
                js.AppendLine(Source("joints2D.js"));
                if(scene.data["effectors2D"]!=null)js.AppendLine(Source("effectors2D.js"));
                if(scene.data["world2D"]["nativeStep"]!=null)js.AppendLine(Source("planar.js"));
                js.AppendLine(Source("world2D.js"));
            }
            if(scene?.data["sweeps"]!=null||scene?.data["characters"]!=null||scene?.data["xr"]?["rig"]!=null)
                js.AppendLine(Source("sweeps.js"));
            if(scene?.data["surfaceArchive"]!=null)js.AppendLine(Source("surfaceArchive.js"));
            if(live||scene?.data["collisionMeshes"]!=null)js.AppendLine(Source("meshSurfaces.js"));
            if(live||scene?.data["polygons"]!=null||scene?.data["light2D"]!=null)js.AppendLine(Source("polygons.js"));
            if(live||scene?.data["hasDisplay"]!=null)js.AppendLine(Source("display.js"));
            if(scene?.data["input"]!=null||scene?.data["xr"]?["devices"]!=null||scene?.data["inputManager"]?["xrControllers"]!=null)
                js.AppendLine(Source("controllerChannels.js"));
            if(scene?.data["inputManager"]!=null)js.AppendLine(Source("legacyInput.js"));
            if(scene?.data["scenes"]!=null)js.AppendLine(Source("scenes.js"));
            if(scene?.data["i64"]!=null)js.AppendLine(Source("int64.js"));
            if(scene?.data["integerTime"]!=null)js.AppendLine(Source("integerTime.js"));
            if(scene?.data["physicsCore2D"]!=null){
                js.AppendLine(Source("core2dPackets.js"));
                js.AppendLine(Source("core2d.js"));
            }
            if(!live&&(scene?.data["panelWorld"]!=null||scene?.data["xr"]?["toolkit"]!=null))
                js.AppendLine(Source("panelWorld.js"));
            if(scene?.data["toolkit"]!=null){
                if(scene.data["styleSheets"]!=null)js.AppendLine(Source("panelStyles.js"));
                if(scene.data["panelMotion"]!=null)js.AppendLine(Source("panelMotion.js"));
                if(scene.data["panelTabs"]!=null)js.AppendLine(Source("panelTabs.js"));
                if(scene.data["panelPanes"]!=null)js.AppendLine(Source("panelPanes.js"));
                if(scene.data["panelGroups"]!=null)js.AppendLine(Source("panelGroups.js"));
                if(scene.data["panelMenus"]!=null)js.AppendLine(Source("panelMenus.js"));
                if(scene.data["scrollers"]!=null)js.AppendLine(Source("panelScrollers.js"));
                if(scene.data["lists"]!=null){
                    js.AppendLine(Source("listControls.js"));
                    if(scene.data["trees"]!=null)js.AppendLine(Source("treeViews.js"));
                    if(scene.data["columns"]!=null)js.AppendLine(Source("panelColumns.js"));
                    if(scene.data["listDrag"]!=null)js.AppendLine(Source("listDrag.js"));
                    js.AppendLine(Source("listViews.js"));
                }
                if(scene.data["editFields"]!=null)js.AppendLine(Source("textFields.js"));
                if(scene.data["panelNavigation"]!=null||scene.data["moduleInput"]!=null)
                    js.AppendLine(Source("panelNavigation.js"));
                if(scene.data["panelViews"]!=null)js.AppendLine(Source("panelViews.js"));
                if(scene.data["panelPointers"]!=null)js.AppendLine(Source("panelPointers.js"));
                js.AppendLine(Source("panelEvents.js"));
                if(scene.data["panelBackgrounds"]!=null)js.AppendLine(Source("panelBackgrounds.js"));
                if(scene.data["panelFilters"]!=null)js.AppendLine(Source("panelFilters.js"));
                if(scene.data["panelGrid"]!=null)js.AppendLine(Source("panelGrid.js"));
                if(scene.data["panelSurfaces"]!=null)js.AppendLine(Source("panelSurfaces.js"));
                if(scene.data["panelClips"]!=null)js.AppendLine(Source("panelClips.js"));
                js.AppendLine(Source("panelTransitions.js"));
                if(scene.data["panelRanges"]!=null||scene.data["scrollers"]!=null)js.AppendLine(Source("panelRanges.js"));
                js.AppendLine(Source("panelQuery.js"));
                js.AppendLine(Source("toolkit.js"));
            }
            if(scene?.data["painter"]!=null)js.AppendLine(Source("painter.js"));
            if(scene?.data["panelMeshes"]!=null)js.AppendLine(Source("panelMeshes.js"));
            if(scene?.data["panelCurves"]!=null)js.AppendLine(Source("panelCurves.js"));
            if(scene?.data["panelData"]!=null)js.AppendLine(Source("panelData.js"));
            if(scene?.data["localization"]!=null)js.AppendLine(Source("localization.js"));
            if(scene?.data["collections"]!=null)js.AppendLine(Source("collections.js"));
            if(scene?.data["buffers"]!=null)js.AppendLine(Source("buffers.js"));
            if(scene?.data["tables"]!=null)js.AppendLine(Source("nativeTables.js"));
            if(scene?.data["bucketViews"]!=null)js.AppendLine(Source("bucketViews.js"));
            if(scene?.data["bitStorage"]!=null)js.AppendLine(Source("bitStorage.js"));
            if(scene?.data["nativeText"]!=null)js.AppendLine(Source("nativeText.js"));
            if(scene?.data["collectionOps"]!=null)js.AppendLine(Source("collectionOps.js"));
            if(scene?.data["nativeStreams"]!=null)js.AppendLine(Source("nativeStreams.js"));
            if(scene?.data["unsafeContainers"]!=null)js.AppendLine(Source("unsafeContainers.js"));
            if(scene?.data["dataStreams"]!=null)js.AppendLine(Source("dataStreams.js"));
            if(scene?.data["graphicMeshes"]!=null)js.AppendLine(Source("graphicMeshes.js"));
            if(scene?.data["typography"]!=null)js.AppendLine(Source("typography.js"));
            if(scene?.data["uiRays"]!=null)js.AppendLine(Source("raycasters.js"));
            if(scene?.data["fixedValues"]!=null||scene?.data["textAssets"]!=null||scene?.data["webOrigins"]!=null||scene?.data["storage"]!=null||scene?.data["plugins"]!=null||scene?.data["textConversion"]!=null||scene?.data["hashes"]!=null||scene?.data["host"]?["recorders"]!=null||scene?.data["inputEvents"]!=null||scene?.data["types"]?["$frames"]!=null)js.AppendLine(Source("utf8.js"));
            if(scene?.data["webOrigins"]!=null||scene?.data["storage"]!=null||scene?.data["plugins"]!=null||scene?.data["textConversion"]!=null||scene?.data["inputEvents"]!=null||scene?.data["ar"]?["images"]!=null||scene?.data["fileBytes"]!=null)js.AppendLine(Source("byteText.js"));
            if(scene?.data["fixedValues"]!=null)js.AppendLine(Source("fixedValues.js"));
            if(scene?.data["textAssets"]!=null)js.AppendLine(Source("resourceFiles.js"));
            if(scene?.data["nativeSort"]!=null)js.AppendLine(Source("nativeSort.js"));
            if(scene?.data["addresses"]!=null)js.AppendLine(Source("addressables.js"));
            if(scene?.data["scheduling"]!=null)js.AppendLine(Source("scheduling.js"));
            if(scene?.data["tasks"]!=null)js.AppendLine(Source("tasks.js"));
            if(scene?.data["awaitables"]!=null)js.AppendLine(Source("awaitables.js"));
            if(scene?.data["managedText"]!=null)js.AppendLine(Source("textOps.js"));
            if(scene?.data["exceptionFilters"]!=null)js.AppendLine(Source("exceptionFilters.js"));
            if(scene?.data["workQueue"]!=null)js.AppendLine(Source("workQueue.js"));
            if(scene?.data["readback"]!=null)js.AppendLine(Source("readback.js"));
            if(scene?.data["apiUsage"]!=null)js.AppendLine(Source("apiUsage.js"));
            if(scene?.data["volumes"]!=null)js.AppendLine(Source("volumes.js"));
            if(scene?.data["bundles"]!=null)js.AppendLine(Source("bundles.js"));
            if(scene?.data["bundles"]!=null)js.AppendLine(Source("bundleAssets.js"));
            if(scene?.data["types"]?["$archives"]!=null)js.AppendLine(Source("bundleData.js"));
            if(scene?.data["bundles"]!=null)js.AppendLine(Source("bundleCache.js"));
            if(scene?.data["bundles"]!=null)js.AppendLine(Source("archiveSchemas.js"));
            if(scene?.data["bundles"]!=null)js.AppendLine(Source("serializedFile.js"));
            if(scene?.data["bundles"]!=null)js.AppendLine(Source("unityArchive.js"));
            if(scene?.data["hashes"]!=null)js.AppendLine(Source("hashes.js"));
            if(scene?.data["fileStreams"]!=null)js.AppendLine(Source("fileStreams.js"));
            if(scene?.data["compression"]!=null||scene?.data["httpInflate"]!=null)js.AppendLine(Source("compressionCore.js"));
            if(scene?.data["compression"]!=null)js.AppendLine(Source("compression.js"));
            if(scene?.data["textConversion"]!=null)js.AppendLine(Source("textConversion.js"));
            if(scene?.data["managedResources"]!=null)js.AppendLine(Source("managedResources.js"));
            if(scene?.data["memoryViews"]!=null)js.AppendLine(Source("memoryViews.js"));
            if(scene?.data["pointers"]!=null)js.AppendLine(Source("pointers.js"));
            if(scene?.data["arenas"]!=null)js.AppendLine(Source("arenas.js"));
            if(scene?.data["types"]?["$shared"]!=null)js.AppendLine(Source("sharedStorage.js"));
            if(scene?.data["plugins"]!=null)js.AppendLine(Source("plugins.js"));
            if(scene?.data["groundFeet"]!=null)js.AppendLine(Source("groundFeet.js"));
            if(scene?.data["spawn"]!=null)js.AppendLine(Source("spawn.js"));
            if(scene?.data["scenePhysics"]!=null)js.AppendLine(Source("scenePhysics.js"));
            if(scene?.data["ordering"]!=null)js.AppendLine(Source("ordering.js"));
            if(scene?.data["compute"]!=null)js.AppendLine(Source("computeImages.js"));
            if(scene?.data["compute"]!=null)js.AppendLine(Source("computeStorage.js"));
            if(scene?.data["compute"]!=null)js.AppendLine(Source("compute.js"));
            if(scene?.data["customTextures"]!=null)js.AppendLine(Source("customTextures.js"));
            if(scene?.data["targets"]!=null)js.AppendLine(Source("attachments.js"));
            if(scene?.data["graphicsFormats"]!=null)js.AppendLine(Source("graphicsFormats.js"));
            if(scene?.data["pixels"]!=null||scene?.data["compute"]!=null||scene?.data["plugins"]!=null||scene?.data["pointers"]!=null||scene?.data["hashes"]!=null||scene?.data["meshBuffers"]!=null||scene?.data["inputEvents"]?["payloads"]!=null||scene?.data["ar"]?["camera"]!=null)js.AppendLine(Source("storageViews.js"));
            if(scene?.data["pixels"]!=null||scene?.data["compute"]!=null||scene?.data["graphicsFormats"]!=null||scene?.data["meshBuffers"]!=null)js.AppendLine(Source("pixelFormat.js"));
            if(scene?.data["pixelBlocks"]!=null||scene?.data["compute"]?["volumes"]!=null)js.AppendLine(Source("deflate.js"));
            if(scene?.data["ribbonMesh"]!=null)js.AppendLine(Source("ribbonMesh.js"));
            if(scene?.data["trails"]!=null)js.AppendLine(Source("trails.js"));
            if(scene?.data["worldText"]!=null)js.AppendLine(Source("worldText.js"));
            if(scene?.data["textGenerator"]!=null)js.AppendLine(Source("textGenerator.js"));
            if(scene?.data["regex"]!=null)js.AppendLine(Source("regularExpressions.js"));
            if(scene?.data["numbers"]!=null)js.AppendLine(Source("numbers.js"));
            if(scene?.data["keyboard"]!=null)js.AppendLine(Source("softInput.js"));
            if(scene?.data["civilTime"]?["providers"]!=null)js.AppendLine(Source("calendars.js"));
            if(scene?.data["civilTime"]!=null)js.AppendLine(Source("civilTime.js"));
            if(scene?.data["avatars"]!=null)js.AppendLine(Source("muscles.js"));
            if(scene?.data["comparisons"]!=null)js.AppendLine(Source("comparisons.js"));
            if(scene?.data["valueContracts"]!=null)js.AppendLine(Source("valueContracts.js"));
            if(scene?.data["sceneRandom"]!=null)js.AppendLine(Source("sceneRandom.js"));
            if(scene?.data["gaze"]!=null)js.AppendLine(Source("gaze.js"));
            if(scene?.data["humanoidIK"]!=null)js.AppendLine(Source("humanoidIK.js"));
            if(scene?.data["deepLinks"]!=null)js.AppendLine(Source("deepLinks.js"));
            if(scene?.data["fontEngine"]!=null)js.AppendLine(Source("fontEngine.js"));
            if(scene?.data["textCore"]!=null||scene?.data["panelMetrics"]!=null){
                js.AppendLine(Source("textCore.js"));
                js.AppendLine(Source("textRuns.js"));
            }
            if(scene?.data["textCore"]!=null||scene?.data["panelSelection"]!=null)
                js.AppendLine(Source("textEditing.js"));
            if(scene?.data["panelSelection"]!=null)js.AppendLine(Source("panelSelection.js"));
            if(scene?.data["panelIcons"]!=null)js.AppendLine(Source("panelIcons.js"));
            if(scene?.data["panelMetrics"]!=null||scene?.data["panelDefaultMetrics"]!=null)
                js.AppendLine(Source("panelMetrics.js"));
            if(scene?.data["graphicMeshes"]!=null)js.AppendLine(Source("canvasUpdates.js"));
            if(scene?.data["decimal"]!=null)js.AppendLine(Source("decimal.js"));
            if(scene?.data["types"]?["$reflection"]!=null)js.AppendLine(Source("typeInfo.js"));
            if(scene?.data["types"]?["$modules"]!=null)js.AppendLine(Source("moduleTokens.js"));
            if(scene?.data["types"]?["$frames"]!=null)js.AppendLine(Source("managedFrames.js"));
            if(scene?.data["types"]?["$members"]!=null||scene?.data["types"]?["$reflection"] is JObject lookup&&
                lookup.Properties().Any(c=>c.Value is JObject data&&data["methods"] is JArray rows&&rows.Count!=0))
                js.AppendLine(Source("memberInfo.js"));
            if(scene?.data["expressions"]!=null)js.AppendLine(Source("expressions.js"));
            if(scene?.data["webOrigins"] is JArray origins){
                js.AppendLine(Source("webValues.js"));
                js.AppendLine(Source("webForms.js"));
                js.AppendLine(Source("webHandlers.js"));
                if(scene?.data["httpClient"]!=null)js.AppendLine(Source("httpTransport.js"));
                js.AppendLine(Source("requests.js"));
                if(origins.Count>0)js.AppendLine(Source("lensRead.js"));
                if(scene.data["webDecoders"]!=null)js.AppendLine(Source("webAssets.js"));
            }
            if(scene?.data["jobs"]!=null)js.AppendLine(Source("jobs.js"));
            if(scene?.data["contactEvents"]!=null){
                js.AppendLine(Source("contactEvents.js"));
                if((int?)scene.data["contactEvents"]["modifySize"]>0)js.AppendLine(Source("contactModify.js"));
            }
            if(scene?.data["immediatePhysics"]!=null)js.AppendLine(Source("immediatePhysics.js"));
            if(scene?.data["physicsCommands"]!=null)js.AppendLine(Source("physicsCommands.js"));
            if(scene?.data["jobProducers"]!=null)js.AppendLine(Source("jobProducers.js"));
            if(scene?.data["transformJobs"]!=null)js.AppendLine(Source("transformJobs.js"));
            if(scene?.data["particleJobs"]!=null)js.AppendLine(Source("particleJobs.js"));
            if(scene?.data["numerics"]!=null)js.AppendLine(Source("mathematics.js"));
            if(scene?.data["rotations"]!=null)js.AppendLine(Source("rotations.js"));
            if(scene?.data["affine"]!=null)js.AppendLine(Source("affine.js"));
            if(scene?.data["mathRandom"]!=null)js.AppendLine(Source("mathRandom.js"));
            if(scene?.data["numericText"]!=null)js.AppendLine(Source("numericText.js"));
            if(scene?.data["numericHashes"]!=null)js.AppendLine(Source("numericHashes.js"));
            if(live||scene?.data["values"]!=null)js.AppendLine(Source("values.js"));
            if(live||scene?.data["harmonics"]!=null||scene?.data["illumination"]!=null)js.AppendLine(Source("harmonics.js"));
            if(live||scene?.data["lightmapAccess"]!=null||scene?.data["forward"]?["baked"]!=null)
                js.AppendLine(Source("lightmaps.js"));
            if(live||scene?.data["volumeLighting"]!=null)
                js.AppendLine(Source("lightProbes.js"));
            if(live||scene?.data["curves"]!=null)js.AppendLine(Source("curves.js"));
            if(live||scene?.data["lines"]!=null)js.AppendLine(Source("lines.js"));
            if(scene?.data["libraries"]!=null)js.AppendLine(Source("libraries.js"));
            if(live||scene?.data["grid"]!=null)js.AppendLine(Source("grid.js"));
            if(live||scene?.data["tiles"]!=null)js.AppendLine(Source("tiles.js"));
            if(scene?.data["ik"]!=null)js.AppendLine(Source("ik.js"));
            if(scene?.data["jsonData"]!=null)js.AppendLine(Source("jsonData.js"));
            if(scene?.data["storage"]!=null||scene?.data["preferences"]!=null||scene?.data["ar"]?["anchors"]?.Value<bool>()==true)
                js.AppendLine(Source("persistent.js"));
            if(scene?.data["preferences"]!=null)js.AppendLine(Source("preferences.js"));
            if(scene?.data["storage"]!=null)js.AppendLine(Source("storage.js"));
            if(scene?.data["pixels"]!=null)js.AppendLine(Source("pixels.js"));
            if(scene?.data["imageAPI"]!=null)js.AppendLine(Source("imageConversion.js"));
            if(scene?.data["atlasAPI"]!=null)js.AppendLine(Source("textureAtlas.js"));
            if(scene?.data["spriteAPI"]!=null)js.AppendLine(Source("spriteAssets.js"));
            if(scene?.data["spriteBlend"]!=null)js.AppendLine(Source("spriteBlend.js"));
            if(scene?.data["spriteStreams"]!=null)js.AppendLine(Source("spriteStreams.js"));
            if(scene?.data["cubemaps"]!=null)js.AppendLine(Source("cubemaps.js"));
            if(scene?.data["probes"]!=null)js.AppendLine(Source("reflectionProbes.js"));
            if(scene?.data["graphs"]!=null)js.AppendLine(Source("graphs.js"));
            if(scene?.data["cinema"]!=null)js.AppendLine(Source("cinema.js"));
            if(scene?.data["light2D"]!=null)js.AppendLine(Source("lights.js"));
            if(scene?.data["sorting"]!=null)js.AppendLine(Source("sorting.js"));
            if(scene?.data["constraints"]!=null)js.AppendLine(Source("constraints.js"));
            if(scene?.data["locomotion"]!=null)js.AppendLine(Source("locomotion.js"));
            if(scene?.data["reactive"]!=null)js.AppendLine(Source("reactive.js"));
            if(scene?.data["feedback"]!=null)js.AppendLine(Source("feedback.js"));
            if(scene?.data["readers"]!=null)js.AppendLine(Source("readers.js"));
            if(scene?.data["characters"]!=null)js.AppendLine(Source("characters.js"));
            if(scene?.data["movement"]!=null)js.AppendLine(Source("movement.js"));
            if(live||scene?.data["morphs"]!=null)js.AppendLine(Source("morphs.js"));
            if(scene?.data["affordances"]!=null)js.AppendLine(Source("affordances.js"));
            if(live||scene?.data["comfort"]!=null)js.AppendLine(Source("comfort.js"));
            if(scene?.data["host"]?["recorders"]!=null)js.AppendLine(Source("profiling.js"));
            if(scene?.data["host"]!=null)js.AppendLine(Source("environment.js"));
            if(scene?.data["host"]?["language"]!=null)js.AppendLine(Source("deviceLanguage.js"));
            if(scene?.data["lodGroups"]!=null)js.AppendLine(Source("levels.js"));
            if(scene?.data["gizmos"]!=null||scene?.data["physicsCore2D"]!=null)js.AppendLine(Source("gizmos.js"));
            if(scene?.data["spans"]!=null)js.AppendLine(Source("spans.js"));
            if(scene?.data["hierarchy"]!=null)js.AppendLine(Source("hierarchy.js"));
            if(scene?.data["rectArrays"]!=null)js.AppendLine(Source("rectArrays.js"));
            if(scene?.data["commands"]!=null)js.AppendLine(Source("drawCommands.js"));
            if(scene?.data["immediateGL"]!=null)js.AppendLine(Source("gl.js"));
            if(scene?.data["primitives"]!=null)js.AppendLine(Source("primitives.js"));
            if(scene?.data["transfers"]!=null)js.AppendLine(Source("transfers.js"));
            if(scene?.data["spriteInstances"]!=null)js.AppendLine(Source("spriteInstances.js"));
            if(scene?.data["post"]?["classic"]!=null)js.AppendLine(Source("imageEffects.js"));
            if(scene?.data["post"]?["parameters"]!=null)js.AppendLine(Source("volumePrograms.js"));
            if(scene?.data["post"]!=null)js.AppendLine(Source("postProcessing.js"));
            if(scene?.data["cullingResults"]!=null)js.AppendLine(Source("cullingResults.js"));
            if(scene?.data["features"]!=null)js.AppendLine(Source("rendererFeatures.js"));
            if(scene?.data["fullScreenPasses"]!=null)js.AppendLine(Source("filterSurface.js"));
            if(scene?.data["graphPasses"]!=null)js.AppendLine(Source("renderGraph.js"));
            bool effects=scene?.data["voices"]?["effects"]!=null;
            bool microphone=(string)scene?.data["voices"]?["microphone"]=="local";
            if(scene?.data["mediaAccess"]!=null)js.AppendLine(Source("mediaAccess.js"));
            if(scene?.data["voices"]?["microphone"]!=null)js.AppendLine(Source("microphone.js"));
            if(microphone)js.AppendLine(Source("lensMicrophone.js"));
            bool streams=StreamAudio(scene);
            if(scene?.data["voices"]?["generators"]!=null)js.AppendLine(Source("generators.js"));
            if(scene?.data["voices"]?["filters"]!=null)js.AppendLine(Source("audioFilters.js"));
            if(scene?.data["voices"]?["environment"]!=null)js.AppendLine(Source("acoustics.js"));
            if(scene?.data["voices"]!=null)js.AppendLine(Source("sounds.js"));
            if(scene?.data["voices"]?["sampleData"]!=null)js.AppendLine(Source("pcm.js"));
            if(scene?.data["voices"]?["analysis"]!=null)js.AppendLine(Source("audioAnalysis.js"));
            if(streams)js.AppendLine(Source("soundstream.js"));
            if(scene?.data["video"]!=null){
                if(scene.data["webOrigins"]!=null)js.AppendLine(Source("movieData.js"));
                js.AppendLine(Source("video.js"));
            }
            if(live||scene?.data["targets"]!=null||scene?.data["video"]!=null||scene?.data["hasDisplay"]!=null||scene?.data["animationCull"]!=null||scene?.data["particleCull"]!=null)
                js.AppendLine(Source("renderTargets.js"));
            if(scene?.data["screenCapture"]!=null)js.AppendLine(Source("screenCapture.js"));
            if(scene?.data["cullingGroups"]!=null)js.AppendLine(Source("cullingGroups.js"));
            if(scene?.data["layout"]!=null)js.AppendLine(Source("layout.js"));
            if(scene?.data["canvasApi"]!=null)js.AppendLine(Source("canvasSpace.js"));
            if(scene?.data["particleApi"]!=null)js.AppendLine(Source("particleApi.js"));
            if(live||scene?.data["slices"]!=null)js.AppendLine(Source("slices.js"));
            if(live||scene?.data["spriteMasks"]!=null)js.AppendLine(Source("spriteMasks.js"));
            if(scene?.data["tileCollision"]!=null)js.AppendLine(Source("tileCollision.js"));
            if(scene?.data["shadow2D"]!=null)js.AppendLine(Source("shadows.js"));
            if(scene?.data["turbulence"]!=null)js.AppendLine(Source("turbulence.js"));
            if(scene?.data["composites"]!=null||scene?.data["colliderMeshes"]!=null||
                scene?.data["polygonEdits"]!=null||scene?.data["tileCollision"]!=null&&scene?.data["spriteAPI"]!=null)
                js.AppendLine(Source("contours.js"));
            if(scene?.data["composites"]!=null)js.AppendLine(Source("composites.js"));
            if(scene?.data["colliderMeshes"]!=null)js.AppendLine(Source("colliderMeshes.js"));
            if(scene?.data["shapes2D"]!=null)js.AppendLine(Source("shapes2D.js"));
            if(scene?.data["meshBuffers"]!=null)js.AppendLine(Source("meshBuffers.js"));
            if(scene?.data["meshData"]!=null)js.AppendLine(Source("meshData.js"));
            if(scene?.data["meshAssembly"]!=null)js.AppendLine(Source("meshAssembly.js"));
            if(scene?.data["meshResiduals"]!=null)js.AppendLine(Source("meshResiduals.js"));
            if(live||scene?.data["mutableMeshes"]!=null)js.AppendLine(Source("procedural.js"));
            if(scene?.data["skinSources"]!=null)js.AppendLine(Source("skinSources.js"));
            if(scene?.data["cooking"]!=null)js.AppendLine(Source("meshCooking.js"));
            if(scene?.data["terrainData"]!=null){
                js.AppendLine(Source("terrainPatches.js"));
                js.AppendLine(Source("terrain.js"));
            }
            if(scene?.data["terrainPaint"]!=null)js.AppendLine(Source("terrainPaint.js"));
            if(scene?.data["foliage"]!=null)js.AppendLine(Source("terrainFoliage.js"));
            if(scene?.data["terrainTargets"]!=null)js.AppendLine(Source("terrainTargets.js"));
            if(scene?.data["textLayout"]!=null)js.AppendLine(Source("textLayout.js"));
            if(scene?.data["imgui"]!=null)js.AppendLine(Source("imgui.js"));
            if(scene?.data["humanoid"]!=null||scene?.data["genericMotion"]!=null)js.AppendLine(Source("humanMotion.js"));
            if(scene?.data["blendSpaces"]!=null)js.AppendLine(Source("blendSpace.js"));
            if(scene?.data["animationEvents"]!=null)js.AppendLine(Source("animationEvents.js"));
            if(scene?.data["motionTargets"]!=null)js.AppendLine(Source("motionTargets.js"));
            if(scene?.data["animationHistory"]!=null)js.AppendLine(Source("animationHistory.js"));
            if(scene?.data["animation"]!=null)js.AppendLine(Source("animator.js"));
            if(scene?.data["stateBehaviours"]!=null)js.AppendLine(Source("stateBehaviours.js"));
            if(scene?.data["fabric"]!=null)js.AppendLine(Source("cloth.js"));
            if(scene?.data["navMesh"]!=null){
                if(scene.data["navMesh"]?["builder"]!=null||scene.data["navMesh"]?["collector"]!=null)
                    js.AppendLine(Source("navBuilder.js"));
                js.AppendLine(Source("navTopology.js"));
                js.AppendLine(Source("navAgents.js"));
                if(scene.data["navMesh"]?["queries"]!=null)js.AppendLine(Source("navQueries.js"));
                js.AppendLine(Source("navmesh.js"));
            }
            if(scene?.data["voices"]?["playables"]!=null)js.AppendLine(Source("audioPlayables.js"));
            if(scene?.data["playables"]!=null)js.AppendLine(Source("playables.js"));
            if(scene?.data["propertyBindings"]!=null)js.AppendLine(Source("propertyBindings.js"));
            if(scene?.data["animationJobs"]!=null)js.AppendLine(Source("animationJobs.js"));
            if(scene?.data["legacyAnimation"]!=null)js.AppendLine(Source("legacyAnimation.js"));
            if(scene?.data["clipEdits"]!=null)js.AppendLine(Source("clipEdits.js"));
            if(scene?.data["clipPlayables"]!=null)js.AppendLine(Source("clipPlayables.js"));
            if(scene?.data["directors"]!=null)js.AppendLine(Source("directors.js"));
            if(live||scene?.data["pictures"]!=null)js.AppendLine(Source("pictures.js"));
            if(scene?.data["choices"]!=null)js.AppendLine(Source("choices.js"));
            if(live||scene?.data["ui"]!=null)js.AppendLine(Source("ui.js"));
            if(!live&&scene?.data["xr"]?["module"]!=null)js.AppendLine(Source("xrUI.js"));
            if(!live&&scene?.data["moduleInput"]!=null)js.AppendLine(Source("moduleInput.js"));
            if(!live&&scene?.data["ui"]!=null)js.AppendLine(Source("navigation.js"));
            if(live||scene?.data["clip"]!=null||scene?.data["targets"]!=null)js.AppendLine(Source("clipping.js"));
            if(scene?.data["scroll"]!=null)js.AppendLine(Source("scroll.js"));
            if(scene?.data["keyboard"]!=null)js.AppendLine(Source("textInput.js")).AppendLine(Source("keyboard.js"));
            if(scene?.data["guids"]!=null)js.AppendLine(Source("guids.js"));
            if(scene?.data["ar"] is JObject ar){
                js.AppendLine(Source("arValues.js"));
                js.AppendLine(Source("arTracking.js"));
                if(ar["camera"]!=null){
                    js.AppendLine(Source("arCameraImages.js"));
                    js.AppendLine(Source("arCamera.js"));
                    if(ar["webcam"]!=null)js.AppendLine(Source("webCamTexture.js"));
                    if((string)ar["camera"]=="local")js.AppendLine(Source("lensCamera.js"));
                }
                if(ar["records"]!=null)js.AppendLine(Source("arRecords.js"));
                if((bool)ar["planes"]||(bool)ar["anchors"]||ar["images"]!=null||ar["meshes"]!=null||ar["points"]!=null)
                    js.AppendLine(Source("spaceCoords.js"));
                if(ar["points"]!=null){
                    js.AppendLine(Source("arPoints.js"));
                    js.AppendLine(Source("lensPoints.js"));
                    if(ar["pointConfidence"]!=null)
                        js.AppendLine("function polyPointConfidence(points){return points.confidences}");
                }
                if(ar["meshes"]!=null){
                    js.AppendLine(Source("arMeshes.js"));
                    js.AppendLine(Source("lensMeshes.js"));
                }
                if(ar["images"]!=null){
                    js.AppendLine(Source("arImages.js"));
                    js.AppendLine(Source("lensImages.js"));
                }
                if((bool)ar["planes"]){
                    js.AppendLine(Source("arPlanes.js"));
                    js.AppendLine(Source("lensPlanes.js"));
                }
                if((bool)ar["anchors"]){
                    js.AppendLine(Source("arAnchors.js"));
                    js.AppendLine(Source("anchorIndex.js"));
                    js.AppendLine(Source("lensAnchors.js"));
                }
            }
            if(scene?.data["bindingDetails"]!=null)js.AppendLine(Source("actionBindings.js"));
            if(scene?.data["rebind"]!=null)js.AppendLine(Source("rebinding.js"));
            if(scene?.data["inputValues"]!=null)js.AppendLine(Source("inputValues.js"));
            if(scene?.data["inputLayouts"]!=null)js.AppendLine(Source("inputLayouts.js"));
            if(scene?.data["inputLibrary"]!=null)js.AppendLine(Source("inputLibrary.js"));
            if(scene?.data["inputPaths"]!=null)js.AppendLine(Source("inputPaths.js"));
            if(scene?.data["actionParameters"]!=null)js.AppendLine(Source("actionParameters.js"));
            if(scene?.data["playerManager"]!=null)js.AppendLine(Source("playerManager.js"));
            if(scene?.data["players"]!=null)js.AppendLine(Source("players.js"));
            if(scene?.data["inputUsers"]!=null)js.AppendLine(Source("inputUsers.js"));
            if(scene?.data["inputProcessors"]!=null)js.AppendLine(Source("inputProcessors.js"));
            if(scene?.data["inputComposites"]!=null)js.AppendLine(Source("inputComposites.js"));
            if(scene?.data["inputInteractions"]!=null)js.AppendLine(Source("inputInteractions.js"));
            if(scene?.data["inputEvents"]!=null){
                js.AppendLine(Source("inputPackets.js"));
                js.AppendLine(Source("inputTraces.js"));
                js.AppendLine(Source("inputState.js"));
                js.AppendLine(Source("inputBinary.js"));
                js.AppendLine(Source("inputEvents.js"));
            }
            if(scene?.data["setupActions"]!=null)js.AppendLine(Source("actionSetup.js"));
            if(scene?.data["onScreen"]!=null)js.AppendLine(Source("onScreen.js"));
            if(scene?.data["actionJson"]!=null)js.AppendLine(Source("actionJson.js"));
            if(scene?.data["input"]!=null)js.AppendLine(Source("touches.js")).AppendLine(Source("touchActions.js")).AppendLine(Source("actionPipeline.js")).AppendLine(Source("actionDevices.js")).AppendLine(Source("actionPhases.js")).AppendLine(Source("input.js"));
            if(scene?.data["sensors"] is JObject sensors){
                js.AppendLine(Source("sensors.js"));
                if((bool)sensors["location"])js.AppendLine(Source("lensLocation.js"));
                if((bool)sensors["motion"])js.AppendLine(Source("headMotion.js"));
            }
            if(options.mode==BuildMode.Standalone&&options.bluetoothGamepad)js.AppendLine(Source("bluetooth.js"));
            bool tracking=live||scene?.data["xr"]!=null;
            if(tracking){
                Copy(Path.Combine(source,"XR~","Tracking"),Path.Combine(assets,"Tracking"));
                if(!live&&scene?.data["types"]?["$handProvider"]!=null)js.AppendLine(Source("handProvider.js"));
                if(!live&&scene?.data["xr"]?["devices"]!=null)js.AppendLine(Source("trackedDevices.js"));
                if(!live&&scene?.data["xr"]?["integratedInput"]!=null)js.AppendLine(Source("xrSystems.js"));
                if(!live&&scene?.data["xr"]?["haptics"]!=null)js.AppendLine(Source("haptics.js"));
                if(!live&&scene?.data["xr"]?["grabs"]!=null)js.AppendLine(Source("xrGrabs.js"));
                if(!live&&scene?.data["xr"]?["follow"]!=null)js.AppendLine(Source("xrFollow.js"));
                if(!live&&scene?.data["xr"]?["rig"]!=null)js.AppendLine(Source("xrPaths.js")).AppendLine(Source("xrManipulation.js")).AppendLine(Source("xrRig.js"));
                if(scene?.data["xr"]?["limits"]!=null)js.AppendLine(Source("handshapes.js"));
                if(scene?.data["xr"]?["filterLists"]!=null)js.AppendLine(Source("xrFilters.js"));
                js.AppendLine(Source("spatial.js")).AppendLine(Source("xrManagers.js")).AppendLine(Source("xrTargets.js")).AppendLine(Source("interaction.js")).AppendLine(Source("tracking.js"));
                js.AppendLine("var polyHands=[requireAsset('./Tracking/HandLeft.handTracking3D'),requireAsset('./Tracking/HandRight.handTracking3D')];");
            }
            if(live&&options.encryptedLan)js.AppendLine(File.ReadAllText(Path.Combine(source,"Tools~","lan.js")));
            if(live&&options.liveTextInput)js.AppendLine(Source("keyboard.js")).AppendLine(Source("liveKeyboard.js"));
            if(live)js.AppendLine(Source("liveHands.js")).AppendLine(Source("live.js"));
            // Include notices with the standalone binary and the unbundled
            // project. Extension scripts can present polyNotices in a credits view.
            var notices=new StringBuilder("PolySpecs\n").AppendLine(File.ReadAllText(Path.Combine(source,"LICENSE.md")));
            void IncludeNotice(string name,string label)
            {
                notices.AppendLine().AppendLine(label).AppendLine(File.ReadAllText(Path.Combine(source,"Tools~",name+"-LICENSE.txt")));
            }
            bool bakeNav=scene?.data["navMesh"]?["builder"]!=null;
            bool faces=scene?.data["fontEngine"]?["native"]!=null;
            if(scene?.data["compression"]!=null||scene?.data["httpInflate"]!=null)IncludeNotice("pako","Deflate and gzip");
            if(scene?.data["imageNative"]!=null)IncludeNotice("images","Image codecs");
            if(scene?.data["archive"]!=null){
                IncludeNotice("lz4","LZ4");
                notices.AppendLine("Public-domain LZMA decoder by Igor Pavlov and SpookyHash V2 by Bob Jenkins.");
            }
            if(streams){
                IncludeNotice("libogg","libogg");
                IncludeNotice("libvorbis","libvorbis");
            }
            if((bool?)scene?.data["fontEngine"]?["emojiFallback"]==true)
                IncludeNotice("noto-emoji","Noto Emoji · Copyright 2013 Google LLC");
            if(faces){
                IncludeNotice("freetype","FreeType");
                IncludeNotice("harfbuzz","HarfBuzz");
                IncludeNotice("sheenbidi","SheenBidi");
            }
            if(scene?.data["fabric"]!=null)IncludeNotice("nvcloth","NvCloth");
            if(bakeNav)IncludeNotice("recast","Recast Navigation");
            if(scene?.data["world3D"]!=null)IncludeNotice("physx","NVIDIA PhysX");
            if(scene?.data["world2D"]!=null)IncludeNotice("box2d","Box2D");
            if(scene?.data["physicsCore2D"]!=null){
                IncludeNotice("core2d","Box2D 3");
                IncludeNotice("core2d-clipper","Clipper2 by Angus Johnson");
            }
            if(scene?.data["world2D"]?["nativeStep"]!=null)IncludeNotice("planar","Box2D native");
            if(live&&options.encryptedLan){
                IncludeNotice("noble-ciphers","@noble/ciphers");
                IncludeNotice("noble-hashes","@noble/hashes");
            }
            if(scene?.plugin!=null)
                foreach(string notice in scene.plugin.Notices)
                    notices.AppendLine().AppendLine("Native plugin notices").AppendLine(notice);
            var noticeText=notices.ToString().Replace("\r\n","\n");
            File.WriteAllText(Path.Combine(Path.GetDirectoryName(project),"Licenses.txt"),noticeText);
            js.Append("var polyNotices=").Append(Quote(noticeText)).AppendLine(";");
            js.AppendLine(string.IsNullOrEmpty(options.extension)?Source("extension.js"):File.ReadAllText(options.extension));
            string library="null",navigation="null",fontLibrary="null",computeLibrary="null",pluginLibrary="null",archiveLibrary="null",clothLibrary="null",planarLibrary="null",imageLibrary="null";
            if(options.native)
            {
                var dir=Path.Combine(assets,"NativeModules");
                Directory.CreateDirectory(dir);
                foreach(string file in new[]{"libpolyspecs.so","libpolyspecs.dylib"})
                {
                    var src=Path.Combine(source,"Native~","prebuilt",scene?.data["world3D"]!=null?scene.data["wheels"]!=null?"vehicles":"physx":"",file);
                    if(!File.Exists(src)&&file.EndsWith("dylib",StringComparison.Ordinal)&&Application.platform!=RuntimePlatform.OSXEditor)continue;
                    File.Copy(src,Path.Combine(dir,file));
                }
                library="requireAsset('./NativeModules/libpolyspecs.so')";
                if(streams){
                    foreach(string file in new[]{"libpolyspecssound.so","libpolyspecssound.dylib"}){
                        var src=Path.Combine(source,"Native~","prebuilt",file);
                        File.Copy(src,Path.Combine(dir,file));
                    }
                }
                if(faces){
                    foreach(string file in new[]{"libpolyspecstext.so","libpolyspecstext.dylib"}){
                        var src=Path.Combine(source,"Native~","prebuilt",file);
                        if(!File.Exists(src)&&file.EndsWith("dylib",StringComparison.Ordinal)&&Application.platform!=RuntimePlatform.OSXEditor)continue;
                        File.Copy(src,Path.Combine(dir,file));
                    }
                    fontLibrary="requireAsset('./NativeModules/libpolyspecstext.so')";
                }
                if((scene?.data["compute"]?["shaders"] as JObject)?.Count>0){
                    foreach(string file in new[]{"libpolyspecscompute.so","libpolyspecscompute.dylib"}){
                        var src=Path.Combine(source,"Native~","prebuilt",file);
                        File.Copy(src,Path.Combine(dir,file));
                    }
                    computeLibrary="requireAsset('./NativeModules/libpolyspecscompute.so')";
                }
                if(scene?.data["imageNative"]!=null){
                    foreach(string file in new[]{"libpolyspecsimages.so","libpolyspecsimages.dylib"}){
                        var src=Path.Combine(source,"Native~","prebuilt",file);
                        File.Copy(src,Path.Combine(dir,file));
                    }
                    imageLibrary="requireAsset('./NativeModules/libpolyspecsimages.so')";
                }
                if(scene?.data["archive"]!=null){
                    foreach(string file in new[]{"libpolyspecsarchive.so","libpolyspecsarchive.dylib"}){
                        var src=Path.Combine(source,"Native~","prebuilt",file);
                        File.Copy(src,Path.Combine(dir,file));
                    }
                    archiveLibrary="requireAsset('./NativeModules/libpolyspecsarchive.so')";
                }
                if(scene?.plugin!=null){
                    scene.plugin.Build(dir,report);
                    pluginLibrary="requireAsset('./NativeModules/libpolyspecsplugins.so')";
                }
                if(scene?.data["physicsCore2D"]!=null){
                    foreach(string file in new[]{"libpolyspecscore2d.so","libpolyspecscore2d.dylib"}){
                        var src=Path.Combine(source,"Native~","prebuilt",file);
                        File.Copy(src,Path.Combine(dir,file));
                    }
                }
                if(scene?.data["world2D"]?["nativeStep"]!=null){
                    foreach(string file in new[]{"libpolyspecsplanar.so","libpolyspecsplanar.dylib"}){
                        var src=Path.Combine(source,"Native~","prebuilt",file);
                        File.Copy(src,Path.Combine(dir,file));
                    }
                    planarLibrary="requireAsset('./NativeModules/libpolyspecsplanar.so')";
                }
                if(scene?.data["fabric"]!=null){
                    foreach(string file in new[]{"libpolyspecscloth.so","libpolyspecscloth.dylib"}){
                        var src=Path.Combine(source,"Native~","prebuilt",file);
                        File.Copy(src,Path.Combine(dir,file));
                    }
                    clothLibrary="requireAsset('./NativeModules/libpolyspecscloth.so')";
                }
                if(bakeNav){
                    foreach(string file in new[]{"libpolyspecsnav.so","libpolyspecsnav.dylib"}){
                        var src=Path.Combine(source,"Native~","prebuilt",file);
                        if(!File.Exists(src)&&file.EndsWith("dylib",StringComparison.Ordinal)&&Application.platform!=RuntimePlatform.OSXEditor)continue;
                        File.Copy(src,Path.Combine(dir,file));
                    }
                    navigation="requireAsset('./NativeModules/libpolyspecsnav.so')";
                }
            }
            var pages=string.IsNullOrEmpty(options.contentBaseUrl)?null:
                new ContentPages(Path.Combine(Path.GetDirectoryName(project),"Content"),options.contentBaseUrl.TrimEnd('/')+"/",report);
            js.AppendLine("var polyTracks={};");
            if(microphone){
                var micId=new Guid(Format.Hash(Encoding.UTF8.GetBytes("polyspecs/microphone")).Substring(0,32));
                File.WriteAllText(Path.Combine(assets,"psInput.micaudio"),"- !<MicrophoneAudioTrack/"+micId+">\n  PackagePath: \"\"\n");
                js.AppendLine("polyTracks.$microphone=requireAsset('./psInput.micaudio');");
            }
            if(scene?.data["physicsCore2D"]!=null)
                js.AppendLine("polyTracks.$core2d=requireAsset('./NativeModules/libpolyspecscore2d.so');");
            if(scene!=null)foreach(var pair in scene.assets.videos)
            {
                // Keep one packaged stream per clip. A player creates its own
                // provider at Prepare, so two instances can seek independently.
                var bytes=pair.Value.Encode();
                var name=pair.Key+".json";
                report.assets["video/"+pair.Key]=bytes.Length;
                File.WriteAllText(Path.Combine(assets,name),"{\"video\":\""+Convert.ToBase64String(bytes)+"\"}");
                js.AppendLine("polyTracks['"+pair.Key+"']={encoded:requireAsset('./"+name+"')};");
            }
            if(streams){
                // AudioOutput tracks own their queues. Share the source data
                // across voices but never share a queue during playback.
                js.AppendLine("polyTracks.$stream={library:requireAsset('./NativeModules/libpolyspecssound.so'),outputs:[]};");
                for(int i=0;i<32;i++){
                    var name="psVoice"+i;
                    var id=new Guid(Format.Hash(Encoding.UTF8.GetBytes("audiooutput/"+name)).Substring(0,32));
                    File.WriteAllText(Path.Combine(assets,name+".audioOutput"),"- !<AudioOutput/"+id+">\n  PackagePath: \"\"\n");
                    js.AppendLine("polyTracks.$stream.outputs.push(requireAsset('./"+name+".audioOutput'));");
                }
            }
            if(scene!=null)foreach(var pair in scene.assets.sounds)
            {
                if(effects||scene.assets.sampleTracks.Contains(pair.Key)||AssetCompiler.IsVorbis(pair.Value)){
                    if(pages!=null&&pages.Add("audio",pair.Key,pair.Value)){
                        js.AppendLine("polyTracks['"+pair.Key+"']={encoded:true,bytes:null};");
                        continue;
                    }
                    // Use an inert text asset. Keep encoded bytes out of the
                    // script parser and bypass Lens Studio's file transcoder.
                    var name=pair.Key+".json";
                    File.WriteAllText(Path.Combine(assets,name),"{\"song\":\""+Convert.ToBase64String(pair.Value)+"\"}");
                    js.AppendLine("polyTracks['"+pair.Key+"']={encoded:requireAsset('./"+name+"')};");
                }else{
                    var name=pair.Key+".wav";
                    File.WriteAllBytes(Path.Combine(assets,name),pair.Value);
                    js.AppendLine("polyTracks['"+pair.Key+"']=requireAsset('./"+name+"');");
                }
            }
            if(live)
            {
                js.Append("var polyConfig={live:true,lan:").Append(options.encryptedLan?"true":"false").Append(",endpoint:").Append(Quote(options.endpoint)).Append(",key:").Append(Quote(options.pairingKey)).AppendLine("};");
            }
            else
            {
                // Validate numeric tokens before JSON turns them into strings.
                // "NaN" and "Infinity" are also valid localized UI labels.
                foreach(var item in scene.data.DescendantsAndSelf().OfType<JValue>())
                    if(item.Type==JTokenType.Float&&(item.Value is float f&&!float.IsFinite(f)||
                        item.Value is double d&&!double.IsFinite(d)))
                        throw new InvalidDataException("Non-finite scene value at "+item.Path);
                var manifest=pages?.Finish(scene.data);
                if(manifest!=null)js.AppendLine(Source("contentPages.js"));
                if((microphone||(string)scene.data["ar"]?["camera"]=="local")&&
                    (manifest!=null||scene.data["webOrigins"] is JArray web&&web.Count>0||options.bluetoothGamepad))
                    report.Warn("PS528",report.scene,"Sensor access and connectivity are enabled. Check Snap's Transparent Permission combinations, user disclosure and publication requirements.");
                var data=scene.data.ToString(Formatting.None);
                File.WriteAllText(Path.Combine(Path.GetDirectoryName(project),"scene.json"),data);
                File.WriteAllText(Path.Combine(Path.GetDirectoryName(project),"methods.js"),scene.program);
                // Lens Studio drops element 65,535 from large JS array
                // literals. Parse the data as JSON so dense arrays retain
                // every entry and dictionary keys (including __proto__)
                // stay ordinary properties. Only the program is executable.
                // Large string literals keep the entire escaped scene alive in
                // the script parser even after JSON.parse. The text asset is
                // still signed and available offline, just like encoded audio.
                js.Append("var polyConfig={data:JSON.parse(");
                if(data.Length>=1024*1024)
                {
                    File.WriteAllText(Path.Combine(assets,"PolyScene.json"),data,new UTF8Encoding(false));
                    js.Append("requireAsset('./PolyScene.json').getString()");
                }
                else js.Append(Quote(data));
                js.Append("),program:").Append(scene.program);
                if(manifest!=null){
                    string json=manifest.ToString(Formatting.None);
                    var index=Encoding.UTF8.GetBytes(json);
                    report.contentSha256=Format.Hash(index);
                    File.WriteAllBytes(Path.Combine(Path.GetDirectoryName(project),"content.json"),index);
                    js.Append(",content:JSON.parse(").Append(Quote(json)).Append(")");
                }
                js.AppendLine("};");
            }
            if(!live&&options.frameTestSeconds>0){
                js.AppendLine(Source("frameWindow.js"));
                js.Append("polyConfig.frameTestSeconds=").Append(options.frameTestSeconds).AppendLine(";");
            }
            js.AppendLine("polyHost(polyConfig,"+library+",polyTracks,polyExtension,"+(tracking?"polyHands":"null")+","+navigation+(imageLibrary!="null"?","+fontLibrary+","+computeLibrary+","+pluginLibrary+","+archiveLibrary+","+clothLibrary+","+planarLibrary+","+imageLibrary:planarLibrary!="null"?","+fontLibrary+","+computeLibrary+","+pluginLibrary+","+archiveLibrary+","+clothLibrary+","+planarLibrary:clothLibrary!="null"?","+fontLibrary+","+computeLibrary+","+pluginLibrary+","+archiveLibrary+","+clothLibrary:archiveLibrary!="null"?","+fontLibrary+","+computeLibrary+","+pluginLibrary+","+archiveLibrary:pluginLibrary!="null"?","+fontLibrary+","+computeLibrary+","+pluginLibrary:computeLibrary!="null"?","+fontLibrary+","+computeLibrary:faces?","+fontLibrary:"")+");");
            File.WriteAllText(Path.Combine(assets,"Bridge.js"),js.ToString(),new UTF8Encoding(false));
            report.sourceBytes=Directory.GetFiles(project,"*",SearchOption.AllDirectories).Sum(f=>new FileInfo(f).Length);
        }
        // A signed archive can still omit a script that failed to parse.
        // Check the final concatenation, including the selected feature set
        // and any project extension, before asking Lens Studio to package it.
        internal static void CheckBridge(string project,BuildReport report)
        {
            var checker=Path.Combine(PackageRoot,"Tools~","check-bridge.cjs");
            var start=new ProcessStartInfo(Format.Node){
                WorkingDirectory=Path.Combine(project,"Assets"),Arguments="\""+checker+"\"",
                UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true
            };
            const string help="Install Node 20+ or set POLYSPECS_NODE to check generated scripts.";
            try{
                using var process=Process.Start(start)??throw new IOException(help);
                var output=process.StandardOutput.ReadToEndAsync();
                _=process.StandardError.ReadToEndAsync();
                if(!process.WaitForExit(15000)){
                    process.Kill();
                    report.Error("PS482","Bridge.js","Script validation timed out. "+help);
                    return;
                }
                var message=output.Result;
                if(process.ExitCode==0&&message=="ok")return;
                report.Error("PS482","Bridge.js",process.ExitCode==1&&message.StartsWith("Syntax error",StringComparison.Ordinal)
                    ?message+" Check the extension and generated script for conflicting names or invalid JavaScript."
                    :"Could not validate the generated script. "+help);
            }catch(Exception ex)when(ex is System.ComponentModel.Win32Exception||ex is IOException||ex is InvalidOperationException){
                report.Error("PS482","Bridge.js",help);
            }
        }
        // A partial analytics response can include account data in the JSON
        // parser's diagnostic. Strip that payload before writing either log.
        const string AnalyticsReader=@"E \d\d:\d\d:\d\d\.\d{3} StudioKit/Analytics/Src/Blizzard/SCATokenProvider\.cpp:\d+ Es::Blizzard::SCATokenProvider::onReadyRead\] Failed to fetch SCA token: ";
        const string PartialAnalytics=AnalyticsReader+@"\[json\.exception\.parse_error\.101\] parse error at line 1, column \d+: [^\r\n]+";
        internal static string SafeExportLog(string log)=>Regex.Replace(log,
            @"(?m)^("+AnalyticsReader+@")[^\r\n]*","$1[response removed]");

        // Keep signing keys, cache files and partial exports out of the project.
        // A separate staging directory for each process also prevents a stale
        // binary from being verified if a second attempt writes nothing.
        internal static string SignProject(string project,string stage,string logFile,
            Func<string,string,(int exitCode,string log)> export)
        {
            for(int attempt=0;attempt<2;attempt++){
                var work=Path.Combine(stage,"Signing"+attempt);
                var binary=Path.Combine(stage,"Export"+attempt);
                Copy(project,work);
                Directory.CreateDirectory(binary);
                var (exitCode,log)=export(work,binary);
                File.WriteAllText(logFile,SafeExportLog(log));
                var errors=Regex.Matches(log,@"(?m)^[EF] \d\d:[^\r\n]*");
                if(exitCode==0&&errors.Count==0)
                    return Directory.GetFiles(binary,"*.spk",SearchOption.AllDirectories).Single();
                // Studio can exit successfully after an unrelated network task fails.
                // Never approve that attempt or retry diagnostics from the exporter.
                if(attempt==0&&exitCode==0&&errors.Count>0&&errors.Cast<Match>().All(m=>
                    Regex.IsMatch(m.Value,"^"+PartialAnalytics+"$")||
                    Regex.IsMatch(m.Value,@"^E \d\d:\d\d:\d\d\.\d{3} StudioPlugins/MyLenses/Impl/Src/UserProfileProvider\.cpp:\d+ \(@def-pool\d+\) Es::MyLenses::getProfile\] Failed to fetch user profile: failed to connect to all addresses; last error: UNAVAILABLE: Operation timed out, attempt: \d+, retrying in \d+ ms$")||
                    Regex.IsMatch(m.Value,@"^E \d\d:\d\d:\d\d\.\d{3} \(@QNetworkAccessManager thread\) connection error: GOAWAY invalid stream/error code$")||
                    Regex.IsMatch(m.Value,@"^E \d\d:\d\d:\d\d\.\d{3} StudioKit/Analytics/Src/Blizzard/SCATokenProvider\.cpp:\d+ Es::Blizzard::SCATokenProvider::onFinished\] Failed to fetch SCA token: (?:Host us-central1-gcp\.api\.snapchat\.com not found|Connection closed|Socket operation timed out)$"))){
                    File.Copy(logFile,Path.ChangeExtension(logFile,"retry.log"),true);
                    continue;
                }
                throw new InvalidDataException("Lens Studio reported export errors. See build.log (exit "+exitCode+").");
            }
            throw new InvalidOperationException();
        }
        static (int,string) RunStudio(string executable,string project,string output)
        {
            string Arg(string text)=>"\""+text.Replace("\\","\\\\").Replace("\"","\\\"")+"\"";
            var start=new ProcessStartInfo(executable,"--exec export-lens --source "+Arg(Path.Combine(project,"PolySpecs.esproj"))+
                " --destination "+Arg(output)+" --pack SPK --api-level Public --log-level Warning")
                {UseShellExecute=false,RedirectStandardError=true,RedirectStandardOutput=true,CreateNoWindow=true};
            using var proc=Process.Start(start)??throw new IOException("Unable to launch Lens Studio.");
            var stdout=proc.StandardOutput.ReadToEndAsync();var stderr=proc.StandardError.ReadToEndAsync();
            if(!proc.WaitForExit(300000)){proc.Kill();throw new TimeoutException("Lens Studio export exceeded five minutes.");}
            return (proc.ExitCode,stdout.Result+"\n"+stderr.Result);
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
            opts.nativePluginRoots=Option("-polyNativePluginRoots","");
            opts.excludedRendererFeatures=Option("-polyExcludeRendererFeatures","").Split(new[]{';'},StringSplitOptions.RemoveEmptyEntries);
            opts.emojiFallback=(EmojiFallbackMode)Enum.Parse(typeof(EmojiFallbackMode),Option("-polyEmojiFallback","WhenMissing"),true);
            opts.fallbackFontPaths=Option("-polyFallbackFonts","").Split(new[]{';'},StringSplitOptions.RemoveEmptyEntries);
            opts.includeAudio=bool.Parse(Option("-polyAudio","true"));
            opts.audioEncoding=(AudioEncoding)Enum.Parse(typeof(AudioEncoding),Option("-polyAudioEncoding","Adaptive"),true);
            opts.contentBaseUrl=Option("-polyContentBaseUrl","");
            opts.webOrigins=Option("-polyWebOrigins","");
            opts.webAdapterOrigins=Option("-polyWebAdapterOrigins","");
            opts.allowInsecureWeb=args.Contains("-polyAllowInsecureWeb");
            opts.webResponseBytes=Math.Max(0,int.Parse(Option("-polyWebResponseBytes","0"),System.Globalization.CultureInfo.InvariantCulture));
            opts.addressableKeys=Option("-polyAddressableKeys","");
            opts.deviceLanguage=bool.Parse(Option("-polyDeviceLanguage","false"));
            opts.bluetoothGamepad=bool.Parse(Option("-polyBluetoothGamepad","false"));
            opts.pointCloudConfidence=bool.Parse(Option("-polyPointCloudConfidence","false"));
            opts.cameraFrames=bool.Parse(Option("-polyCameraFrames","false"));
            opts.microphoneInput=bool.Parse(Option("-polyMicrophoneInput","false"));
            opts.trackedMotion=bool.Parse(Option("-polyTrackedMotion","false"));
            opts.locationServices=bool.Parse(Option("-polyLocationServices","false"));
            opts.bluetoothMotion=bool.Parse(Option("-polyBluetoothMotion","false"));
            opts.bluetoothTouchpad=bool.Parse(Option("-polyBluetoothTouchpad","false"));
            opts.viewportDpi=float.Parse(Option("-polyViewportDpi","0"),System.Globalization.CultureInfo.InvariantCulture);
            opts.viewportWidth=int.Parse(Option("-polyViewportWidth","0"),System.Globalization.CultureInfo.InvariantCulture);
            opts.displayAspect=float.Parse(Option("-polyAspect","0"),System.Globalization.CultureInfo.InvariantCulture);
            opts.scriptTarget=(ScriptTarget)Enum.Parse(typeof(ScriptTarget),Option("-polyScriptTarget","Active"),true);
            opts.extraScriptingDefines=ScriptCompiler.ParseDefines(Option("-polyDefines",""));
            opts.playerProfile=(PlayerProfile)Enum.Parse(typeof(PlayerProfile),Option("-polyPlayerProfile","Mobile"),true);
            opts.physics3D=(PhysicsBackend3D)Enum.Parse(typeof(PhysicsBackend3D),Option("-polyPhysics3D","Adaptive"),true);
            opts.physics2D=(PhysicsBackend2D)Enum.Parse(typeof(PhysicsBackend2D),Option("-polyPhysics2D","Adaptive"),true);
            opts.gameView=bool.Parse(Option("-polyGameView","false"));
            opts.screenDistance=float.Parse(Option("-polyScreenDistance","0"),System.Globalization.CultureInfo.InvariantCulture);
            opts.screenWidth=float.Parse(Option("-polyScreenWidth","0"),System.Globalization.CultureInfo.InvariantCulture);
            opts.screenPoke=bool.Parse(Option("-polyScreenPoke","true"));
            opts.transparentScreen=bool.Parse(Option("-polyTransparentScreen","false"));
            opts.screenControls=(ScreenControls)Enum.Parse(typeof(ScreenControls),Option("-polyControls","Adaptive"),true);
            opts.screenKeys=Option("-polyKeys","");
            opts.includeBuildScenes=bool.Parse(Option("-polyBuildScenes","false"));
            opts.runUnityBuild=bool.Parse(Option("-polyRunUnityBuild","false"));
            opts.assetBundleManifestPath=Option("-polyAssetBundleManifest","");
            var launchArguments=JArray.Parse(Option("-polyArguments","[]"));
            if(launchArguments.Any(arg=>arg.Type!=JTokenType.String))throw new ArgumentException("-polyArguments expects a JSON array of strings.");
            opts.launchArguments=launchArguments.Values<string>().ToArray();
            var managed=JArray.Parse(Option("-polyManagedPackages","[]"));
            if(managed.Any(p=>p.Type!=JTokenType.String))throw new ArgumentException("-polyManagedPackages expects a JSON array of package IDs.");
            opts.managedPackages=managed.Values<string>().ToArray();
            opts.profileFrames=bool.Parse(Option("-polyProfileFrames","false"));
            opts.includeSourceLocations=bool.Parse(Option("-polySourceLocations","false"));
            opts.recordFrameIntervals=bool.Parse(Option("-polyRecordFrameIntervals","false"));
            opts.frameTestSeconds=int.Parse(Option("-polyFrameTestSeconds","0"),System.Globalization.CultureInfo.InvariantCulture);
            opts.apiUsageFrame=int.Parse(Option("-polyApiUsageFrame","0"),System.Globalization.CultureInfo.InvariantCulture);
            opts.drawGizmos=bool.Parse(Option("-polyDrawGizmos","false"));
            opts.additionalScenes=Option("-polyAdditionalScenes","").Split(new[]{';'},StringSplitOptions.RemoveEmptyEntries);
            opts.fitTextures=bool.Parse(Option("-polyFit","true"));
            opts.linearTransparency=bool.Parse(Option("-polyLinearTransparency","false"));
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
