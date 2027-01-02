using System;
using System.Linq;
using System.IO;
using NUnit.Framework;
using PolySpecs.Editor;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;
using UnityEngine.TextCore.LowLevel;
using BuildOptions=PolySpecs.Editor.BuildOptions;

namespace PolySpecs.Checks.Editor
{
    // Live analysis exercises the policy without scanning the user's scene,
    // opening sockets, reading a saved pairing key or producing a Lens.
    public sealed class ExportChecks
    {
        [TestCase(MeshTopology.Lines)]
        [TestCase(MeshTopology.Points)]
        [TestCase(MeshTopology.LineStrip)]
        public void CollisionQuadsAndGuidesMatchUnityTriangleView(MeshTopology guide)
        {
            var mesh=new Mesh();
            try
            {
                mesh.vertices=new[]{new Vector3(7,7,0), Vector3.up,
                    Vector3.up+Vector3.right,Vector3.right,Vector3.zero,new Vector3(2,0,0)};
                mesh.subMeshCount=3;
                mesh.SetIndices(new[]{0,1,2,3},guide,0);
                mesh.SetIndices(new[]{0,1,2,3},MeshTopology.Quads,1,true,1);
                mesh.SetIndices(new[]{2,5,3},MeshTopology.Triangles,2);
                var actual=MeshCooker.Compile(mesh,false);
                // Mesh.triangles rejects the whole mixed topology. Ask Unity
                // for just the surface submeshes, including their base vertices.
                var flat=mesh.GetTriangles(1).Concat(mesh.GetTriangles(2)).ToArray();
                CollectionAssert.AreEqual(new[]{1,2,3,1,3,4,2,5,3},flat);
                mesh.triangles=flat;
                Assert.That(actual,Is.EqualTo(MeshCooker.Compile(mesh,false)));
            }
            finally{UnityEngine.Object.DestroyImmediate(mesh);}
        }

        [TestCase(512,1024)]
        [TestCase(1024,1024)]
        [TestCase(256,128)]
        public void GeneratedTextureSizeFollowsThePackedPage(int width,int height)
        {
            var cache=new Texture2D(width,height);
            var shader=Shader.Find("Unlit/Texture");
            Assert.IsNotNull(shader);
            var material=new Material(shader){mainTexture=cache};
            try{
                var assets=new AssetCompiler(new BuildReport(),1024);
                var page=assets.Surface(material,"Test glyphs",false,true);
                var info=new Newtonsoft.Json.Linq.JObject{{"width",509},{"height",429}};
                assets.textureInfo["packed"]=info;
                var doc=new Newtonsoft.Json.Linq.JObject();
                assets.VariantInputs(doc,false,false,false,true,true,false);
                var index=page["materialId"].ToString();
                Assert.IsNull(doc["materialDefaults"][index]["values"]["@_MainTex_TexelSize"]);
                page["texture"]="packed";
                assets.VariantInputs(doc,false,false,false,true,true,false);
                var lanes=doc["materialDefaults"][index]["values"]["@_MainTex_TexelSize"].ToObject<float[]>();
                CollectionAssert.AreEqual(new[]{1f/509,1f/429,509f,429f},lanes);
                Assert.AreSame(cache,material.mainTexture);
                Assert.AreEqual(0,assets.textures.Count);
            }finally{
                UnityEngine.Object.DestroyImmediate(material);
                UnityEngine.Object.DestroyImmediate(cache);
            }
        }

        [Test]
        public void ChildControlResolutionMatchesStockGamepadAndDoesNotModifyTheRegistry()
        {
            var devices=UnityEngine.InputSystem.InputSystem.devices.ToArray();
            var layouts=UnityEngine.InputSystem.InputSystem.ListLayouts().OrderBy(v=>v).ToArray();
            var provider=UnityEngine.InputSystem.InputSystem.LoadLayout("Dpad").type;
            var normal=SceneCompiler.ControlCatalog(true);
            var isolated=SceneCompiler.GamepadCatalog(true);
            Assert.IsTrue(Newtonsoft.Json.Linq.JToken.DeepEquals(normal,isolated),
                "Gamepad state offsets, child aliases, processor metadata and display names must match.");
            var rows=(Newtonsoft.Json.Linq.JArray)isolated["Gamepad"];
            int pad=Enumerable.Range(0,rows.Count).Single(i=>(string)rows[i][1]=="dpad"&&(int)rows[i][0]==0);
            var directions=rows.Where(r=>(int)r[0]==pad).Select(r=>(string)r[1]).ToArray();
            CollectionAssert.IsSubsetOf(new[]{"up","down","left","right","x","y"},directions);
            Assert.IsTrue(((string)rows[pad][7]).EndsWith("DpadControl",StringComparison.Ordinal));
            CollectionAssert.AreEqual(devices,UnityEngine.InputSystem.InputSystem.devices.ToArray());
            CollectionAssert.AreEqual(layouts,UnityEngine.InputSystem.InputSystem.ListLayouts().OrderBy(v=>v).ToArray());
            Assert.AreSame(provider,UnityEngine.InputSystem.InputSystem.LoadLayout("DPad").type);
        }

        [Test]
        public void FailedAndNestedChildLayoutReadsRestoreThePreviousCache()
        {
            var child=UnityEngine.InputSystem.InputSystem.LoadLayout("Vector2");
            var before=SceneCompiler.ControlCatalog();
            var sentinel=new ArgumentException("abort catalog read");
            Assert.AreSame(sentinel,Assert.Throws<ArgumentException>(()=>
                SceneCompiler.WithChildLayout<int>(child,()=>{
                    Assert.Throws<InvalidOperationException>(()=>SceneCompiler.WithChildLayout(child,()=>0));
                    throw sentinel;
                })));
            Assert.IsTrue(Newtonsoft.Json.Linq.JToken.DeepEquals(before,SceneCompiler.ControlCatalog()));
        }

        [Test]
        public void SignedScriptCheckParsesWithoutExecutingAndRejectsDuplicateBindings()
        {
            var dir=Path.GetFullPath(Path.Combine("Temp","Bridge syntax "+Guid.NewGuid().ToString("N")));
            var assets=Path.Combine(dir,"Assets");
            Directory.CreateDirectory(assets);
            try{
                var path=Path.Combine(assets,"Bridge.js");
                File.WriteAllText(path,"throw new Error('must never execute');\nconst box=1;");
                var valid=new BuildReport();
                LensBuild.CheckBridge(dir,valid);
                Assert.IsFalse(valid.Failed,string.Join("\n",valid.issues.Select(i=>i.message)));
                File.AppendAllText(path,"\nconst box='private extension data';");
                var invalid=new BuildReport();
                LensBuild.CheckBridge(dir,invalid);
                Assert.IsTrue(invalid.Failed);
                var reason=invalid.issues.Single(i=>i.code=="PS482").message;
                StringAssert.Contains("line 3",reason);
                StringAssert.DoesNotContain("private extension data",reason);
            }finally{Directory.Delete(dir,true);}
        }

        [TestCase(null,null)]
        [TestCase("",null)]
        [TestCase("https://media.example.com","https://media.example.com/")]
        [TestCase("https://media.example.com/assets/v1/","https://media.example.com/assets/v1/")]
        [TestCase("https://media.example.com:8109/app","https://media.example.com:8109/app/")]
        [TestCase("https://media.example.com/../secret",null)]
        [TestCase("https://media.example.com/./app",null)]
        [TestCase("https://media.example.com/app?x=1",null)]
        [TestCase("https://media.example.com/app#drop",null)]
        [TestCase("https://info@media.example.com/",null)]
        [TestCase("http://media.example.com",null)]
        [TestCase("https://localhost",null)]
        [TestCase("http://127.0.0.1:8090",null)]
        public void ContentDirectoryUsesAnExplicitCanonicalHttpsOrigin(string address,string expected)
        {
            var report=new BuildReport();
            Assert.AreEqual(expected,ContentPages.Validate(new BuildOptions{contentBaseUrl=address},report));
            Assert.AreEqual(expected==null&&!string.IsNullOrEmpty(address),report.issues.Any(i=>i.code=="PS455"));
        }

        [Test]
        public void ImportedInlineRulesLockOnlyThePropertiesAuthoredOnEachElement()
        {
            string path="Assets/PolySpecsInline"+Guid.NewGuid().ToString("N")+".uxml";
            const string markup="<ui:UXML xmlns:ui=\"UnityEngine.UIElements\">"+
                "<ui:VisualElement style=\"color: red; padding: 5px;\">"+
                "<ui:Label style=\"font-size: 32px; -unity-font-style: bold; margin: 0;\"/>"+
                "<ui:Label/>"+
                "</ui:VisualElement></ui:UXML>";
            try{
                File.WriteAllText(path,markup);
                AssetDatabase.ImportAsset(path,ImportAssetOptions.ForceSynchronousImport);
                var asset=AssetDatabase.LoadAssetAtPath<UnityEngine.UIElements.VisualTreeAsset>(path);
                Assert.IsNotNull(asset);
                var panel=asset.CloneTree()[0];
                CollectionAssert.AreEquivalent(new[]{"color","padding"},SceneCompiler.InlineRules(panel));
                var label=panel[0];
                label.style.color=Color.blue;
                CollectionAssert.AreEquivalent(new[]{"fontSize","unityFontStyleAndWeight","margin"},
                    SceneCompiler.InlineRules(label));
                CollectionAssert.IsEmpty(SceneCompiler.InlineRules(panel[1]));
            }finally{
                AssetDatabase.DeleteAsset(path);
            }
        }

        [Test]
        public void LoopbackPreviewRequiresExperimentalHttpAndAStandaloneBuild()
        {
            var report=new BuildReport();
            var option=new BuildOptions{contentBaseUrl="http://127.0.0.1:8888/media",allowInsecureWeb=true};
            Assert.AreEqual("http://127.0.0.1:8888/media/",ContentPages.Validate(option,report));
            Assert.IsTrue(report.issues.Any(i=>i.code=="PS456"));
            option.contentBaseUrl="http://media.example.com";
            Assert.IsNull(ContentPages.Validate(option,report));
            option.contentBaseUrl="https://media.example.com";
            foreach(var mode in new[]{BuildMode.Live,BuildMode.GeometryOnly}){
                option.mode=mode;
                Assert.IsNull(ContentPages.Validate(option,report));
            }
        }

        [Test]
        public void PageBoundariesRetainTheOrderedByteStreamAndShareIdenticalBlobs()
        {
            string dir=Path.Combine(Path.GetTempPath(),"PolySpecs-Content-"+Guid.NewGuid().ToString("N"));
            try{
                var report=new BuildReport();
                var pages=new ContentPages(dir,"https://media.example.com/",report);
                Assert.IsFalse(pages.Add("mesh",0,new byte[1023]));
                var segment=new byte[ContentPages.PageSize];
                segment[0]=1;segment[segment.Length-1]=127;
                Assert.IsTrue(pages.Add("mesh",1,segment));
                var joined=segment.Concat(new byte[1024]).ToArray();
                Assert.IsTrue(pages.Add("mesh",2,joined));
                var doc=pages.Finish(new Newtonsoft.Json.Linq.JObject());
                Assert.AreEqual(2,report.contentFiles);
                Assert.AreEqual(2*segment.Length+1024,report.contentBytes);
                var chunks=doc["pages"].ToArray();
                Assert.AreEqual(3,chunks.Length);
                Assert.AreEqual(chunks[0][0],chunks[1][0]);
                Assert.AreEqual(2,doc["entries"].Count());
                var contents=chunks.SelectMany(c=>File.ReadAllBytes(Path.Combine(dir,c[0]+".bin"))).ToArray();
                Assert.IsTrue(segment.Concat(joined).SequenceEqual(contents));
            }finally{if(Directory.Exists(dir))Directory.Delete(dir,true);}
        }

        static bool ProceduralWrite(float[] data)
        {
            var generated=AudioClip.Create("Tone",128,1,44100,false);
            return generated.SetData(data,0)&&generated;
        }
        static bool ImportedWrite(AudioClip music,float[] data)=>music.SetData(data,0);
        static bool ImportedRead(AudioClip music,float[] data)=>music.GetData(data,0);
        static bool MergedRead(AudioClip music,float[] data,bool imported)
        {
            var clip=AudioClip.Create("Tone",128,1,44100,false);
            if(imported)clip=music;
            return clip.GetData(data,0);
        }
        static bool SeparateProducers(AudioClip music,float[] data)
        {
            var tone=AudioClip.Create("Tone",128,1,44100,false);
            tone.SetData(data,0);
            return music.GetData(data,0);
        }
        [TestCase(nameof(ProceduralWrite),false)]
        [TestCase(nameof(ImportedWrite),true)]
        [TestCase(nameof(ImportedRead),true)]
        [TestCase(nameof(MergedRead),true)]
        [TestCase(nameof(SeparateProducers),true)]
        public void AudioSampleStorageFollowsTheActualClipReceiver(string method,bool samples)
        {
            var report=new BuildReport();
            var compiler=new PolySpecs.Editor.ScriptCompiler(report);
            var caller=typeof(ExportChecks).GetMethod(method,
                System.Reflection.BindingFlags.NonPublic|System.Reflection.BindingFlags.Static);
            compiler.RegisterCallback(caller);
            compiler.Compile();
            Assert.IsFalse(report.issues.Any(i=>i.severity=="error"),string.Join("\n",report.issues.Select(i=>i.message)));
            Assert.AreEqual(samples,compiler.ReadsAudioData);
        }

        [Test]
        public void SigningOnlyRetriesAnIsolatedTransientStudioDisconnect()
        {
            const string qt="E 14:55:34.329 (@QNetworkAccessManager thread) connection error: GOAWAY invalid stream/error code";
            const string fatal="F 14:55:34.330 Exporter: invalid data";
            void Check(int exit,string log,string retry,int expected,bool success)
            {
                string dir=Path.Combine(Path.GetTempPath(),"poly-sign-"+Guid.NewGuid().ToString("N"));
                try{
                    string project=Directory.CreateDirectory(Path.Combine(dir,"source")).FullName;
                    File.WriteAllText(Path.Combine(project,"input"),"scene");
                    string file=Path.Combine(dir,"build.log");
                    int calls=0;
                    string Run()=>LensBuild.SignProject(project,dir,file,(src,dest)=>{
                        Assert.That(File.ReadAllText(Path.Combine(src,"input")),Is.EqualTo("scene"));
                        Assert.That(Directory.GetFiles(dest),Is.Empty);
                        File.WriteAllText(Path.Combine(src,"input"),"modified");
                        File.WriteAllText(Path.Combine(dest,"lens.spk"),(++calls).ToString());
                        return calls==1?(exit,log):(0,retry);
                    });
                    if(success)Assert.That(File.ReadAllText(Run()),Is.EqualTo(expected.ToString()));
                    else Assert.Throws<InvalidDataException>(()=>Run());
                    Assert.That(calls,Is.EqualTo(expected));
                    Assert.That(File.ReadAllText(file),Is.EqualTo(LensBuild.SafeExportLog(expected==1?log:retry)));
                    if(expected>1)Assert.That(File.ReadAllText(Path.ChangeExtension(file,"retry.log")),Is.EqualTo(LensBuild.SafeExportLog(log)));
                }
                finally{if(Directory.Exists(dir))Directory.Delete(dir,true);}
            }
            Check(0,"W 12:00:00.001 warning","",1,true);
            Check(0,"W 14:55:30.991 warning\r\n"+qt+"\r\n","",2,true);
            Check(0,qt,qt,2,false);
            Check(0,qt,fatal,2,false);
            Check(0,qt+"\n"+fatal,"",1,false);
            Check(0,qt+" from exporter","",1,false);
            Check(1,qt,"",1,false);
            const string analytics="E 15:21:50.290 StudioKit/Analytics/Src/Blizzard/SCATokenProvider.cpp:78 Es::Blizzard::SCATokenProvider::onFinished] Failed to fetch SCA token: Host us-central1-gcp.api.snapchat.com not found";
            const string closed="E 11:22:12.550 StudioKit/Analytics/Src/Blizzard/SCATokenProvider.cpp:78 Es::Blizzard::SCATokenProvider::onFinished] Failed to fetch SCA token: Connection closed";
            var timeout=closed.Replace("Connection closed","Socket operation timed out");
            Check(0,timeout,"",2,true);
            Check(0,timeout,timeout,2,false);
            Check(0,timeout,fatal,2,false);
            Check(0,timeout+"\r\n"+fatal,"",1,false);
            Check(0,timeout.Replace("onFinished","SignProject"),"",1,false);
            Check(0,timeout+" during export","",1,false);
            Check(1,timeout,"",1,false);
            Check(0,closed,"",2,true);
            Check(0,closed+"\n"+qt,"",2,true);
            Check(0,closed,closed,2,false);
            Check(0,closed,"E 12:28:29.000 Plugin failed",2,false);
            Check(0,closed+"\n"+fatal,"",1,false);
            Check(0,closed+" by exporter","",1,false);
            Check(0,"E 11:22:12.550 LensExporter: Connection closed","",1,false);
            Check(1,closed,"",1,false);
            const string profile="E 18:20:16.745 StudioPlugins/MyLenses/Impl/Src/UserProfileProvider.cpp:47 (@def-pool5) Es::MyLenses::getProfile] Failed to fetch user profile: failed to connect to all addresses; last error: UNAVAILABLE: Operation timed out, attempt: 1, retrying in 481 ms";
            Check(0,profile,"",2,true);
            Check(0,profile+"\r\n"+qt+"\r\n","",2,true);
            Check(0,profile,profile,2,false);
            Check(0,profile,fatal,2,false);
            Check(0,profile+"\n"+fatal,"",1,false);
            Check(0,profile.Replace("UserProfileProvider","Exporter"),"",1,false);
            Check(0,profile.Replace("Operation timed out","Permission denied"),"",1,false);
            Check(0,profile+" more information","",1,false);
            Check(1,profile,"",1,false);
            Check(0,analytics,"",2,true);
            Check(0,analytics,analytics,2,false);
            Check(0,analytics+"\n"+fatal,"",1,false);
            Check(0,analytics+" during export","",1,false);
            Check(1,analytics,"",1,false);
            const string prefix="E 03:40:21.259 StudioKit/Analytics/Src/Blizzard/SCATokenProvider.cpp:58 Es::Blizzard::SCATokenProvider::onReadyRead] Failed to fetch SCA token: ";
            const string partial=prefix+"[json.exception.parse_error.101] parse error at line 1, column 10: last read: sample";
            Assert.AreEqual(prefix+"[response removed]\r\n"+fatal,LensBuild.SafeExportLog(partial+"\r\n"+fatal));
            Check(0,partial+"\n"+partial,"",2,true);
            Check(0,partial,partial,2,false);
            Check(0,partial+"\n"+fatal,"",1,false);
            Check(0,partial.Replace("Blizzard/","Exporter/"),"",1,false);
            Check(0,prefix+"Unknown failure","",1,false);
            Check(1,partial,"",1,false);
        }

        [Test]
        public void ProjectActionsIncludeIndirectReferencesButExcludeCopies()
        {
            var asset=ScriptableObject.CreateInstance<UnityEngine.InputSystem.InputActionAsset>();
            UnityEngine.InputSystem.InputActionAsset clone=null;
            UnityEngine.InputSystem.InputActionReference link=null;
            try{
                var map=UnityEngine.InputSystem.InputActionSetupExtensions.AddActionMap(asset,"Game");
                var select=UnityEngine.InputSystem.InputActionSetupExtensions.AddAction(map,"Select",binding:"<Pointer>/press");
                UnityEngine.InputSystem.InputActionSetupExtensions.AddActionMap(asset,"Menu");
                clone=UnityEngine.InputSystem.InputActionAsset.FromJson(asset.ToJson());
                link=UnityEngine.InputSystem.InputActionReference.Create(select);
                var inputs=new ActionCatalog(new BuildReport());
                Assert.IsFalse(inputs.References(null));
                Assert.IsFalse(inputs.References(asset));
                inputs.Reference(new UnityEngine.InputSystem.InputActionProperty(link),"Scene input");
                Assert.IsTrue(inputs.References(asset));
                Assert.IsFalse(inputs.References(clone));
                Assert.That(inputs.data[inputs.Asset(asset)]["maps"].Count(),Is.EqualTo(2));
                Assert.That(inputs.data.Count(t=>(string)t["type"]=="action"),Is.EqualTo(1));
            }
            finally{
                if(link)UnityEngine.Object.DestroyImmediate(link);
                if(clone)UnityEngine.Object.DestroyImmediate(clone);
                UnityEngine.Object.DestroyImmediate(asset);
            }
        }

        static BuildOptions Profile()=>new BuildOptions
        {
            mode=BuildMode.Live, pairingKey=Guid.NewGuid().ToString("N")
        };

        [Test]
        public void DynamicFontMetricsKeepEveryPrintableWidthAndBearingAcrossPages()
        {
            var font=Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            var material=font.material;
            var atlas=material.mainTexture;
            var revision=atlas.updateCount;
            var chars=new string(Enumerable.Range(32,95).Select(x=>(char)x).ToArray());
            // These four styles overflow one Unity cache. At 256 pt a single
            // row also spans two sample pages.
            var sizes=new[]{64,72,80,88,96,100,112,120,128,196,256};
            var boxes=new Newtonsoft.Json.Linq.JObject();
            var rows=SceneCompiler.Metrics(font,chars,sizes,true,boxes);
            Assert.That(font.material,Is.SameAs(material));
            Assert.That(material.mainTexture,Is.SameAs(atlas));
            Assert.That(atlas.updateCount,Is.EqualTo(revision));
            Assert.That(rows.Count,Is.EqualTo(sizes.Length));
            foreach(var size in sizes){
                var key=size.ToString(System.Globalization.CultureInfo.InvariantCulture);
                for(int variant=0;variant<4;variant++){
                    var advances=(string)rows[key][variant][2];
                    var bounds=(string)boxes[key][variant];
                    Assert.That(advances.Length,Is.EqualTo(chars.Length));
                    Assert.That(bounds.Length,Is.EqualTo(chars.Length*4));
                    for(int i=0;i<chars.Length;i++){
                        if(advances[i]<=48||i>0&&(bounds[4*i+2]<=4352||bounds[4*i+3]<=4352))
                            Assert.Fail($"Missing metrics for '{chars[i]}' at {key} pt, style {(FontStyle)variant}");
                    }
                }
            }
            // The end of a large pass must agree with sampling that row first.
            var referenceBoxes=new Newtonsoft.Json.Linq.JObject();
            var direct=SceneCompiler.Metrics(font,chars,new[]{256},true,referenceBoxes);
            Assert.That(Newtonsoft.Json.Linq.JToken.DeepEquals(rows["256"],direct["256"]));
            Assert.That(Newtonsoft.Json.Linq.JToken.DeepEquals(boxes["256"],referenceBoxes["256"]));
            Assert.That(atlas.updateCount,Is.EqualTo(revision));
        }

        [Test]
        public void GeneratedPassMustResolveToOneNamedAssetBeforeSigning()
        {
            const string script="// @input Asset.Material fingers\n// @input Asset.Texture sceneColor\n// @input Asset.RenderMesh environment\n";
            const string stage="      fingers: !<reference.Material> 111-222\n      sceneColor: !<reference.Texture> 333-444\n      environment: !<reference.RenderMesh> 555-666\n";
            var roots=new[]{"- !<Material/111-222>","- !<ScreenTexture/333-444>","- !<WorldMesh/555-666>"};
            LensBuild.ValidateSurfaceInputs(script,stage,roots);
            foreach(string wrong in new[]{stage.Replace("fingers:","fingersLayer:"),stage.Replace("111-222","999-999"),
                stage.Replace("reference.Texture","reference.Material"),stage.Replace("reference.RenderMesh","reference.Texture"),
                stage.Replace("555-666","111-222"),stage+stage}){
                Assert.Throws<System.IO.InvalidDataException>(()=>LensBuild.ValidateSurfaceInputs(script,wrong,roots));
            }
            Assert.Throws<System.IO.InvalidDataException>(()=>LensBuild.ValidateSurfaceInputs(script,stage,roots.Concat(roots)));
            Assert.Throws<System.IO.InvalidDataException>(()=>LensBuild.ValidateSurfaceInputs(script+script,stage,roots));
        }

        [Test]
        public void PreservePairMetricsAndOnlyUseDefinedAssetOverrides()
        {
            var pair=new GlyphPairAdjustmentRecord(
                new GlyphAdjustmentRecord(17,new GlyphValueRecord(2,-1,-2.25f,0)),
                new GlyphAdjustmentRecord(19,new GlyphValueRecord(1.5f,-3,4,0)));
            var expected=new double[]{17,2,-1,-2.25,0,19,1.5,-3,4,0,0};
            foreach(var value in new[]{0,4,256,260,-1,3,24832,66743}){
                pair.featureLookupFlags=(FontFeatureLookupFlags)value;
                CollectionAssert.AreEqual(expected,SceneCompiler.PairMetrics(pair).Select(x=>(double)x).ToArray());
                Assert.AreEqual(value==0||value==4||value==256||value==260,SceneCompiler.ValidPairFlags(pair.featureLookupFlags));
                Assert.AreEqual(value&260,(int)SceneCompiler.DefinedPairFlags(pair.featureLookupFlags));
            }
        }

        [Test]
        public void PreserveAuthoredFixedStepUntilTheFrequencyChanges()
        {
            const float unityStep=.0199999921f;
            Assert.AreEqual((double)unityStep,SceneCompiler.FixedStep(unityStep,null));
            Assert.AreEqual((double)unityStep,SceneCompiler.FixedStep(unityStep,50));
            Assert.AreEqual((double)(1f/60),SceneCompiler.FixedStep(unityStep,60));
            Assert.Less(18*SceneCompiler.FixedStep(unityStep,50),.36);
        }

        [Test]
        public void SeparatesDisplacementFromAForegroundOverlay()
        {
            var reference=new Color(.4f,.7f,.95f);
            var d=new Color(.2f,.4f,.1f);
            var transmission=new Color(.3f,.5f,.9f);
            var flat=VfxRefraction.Encode(d,d+transmission,d+transmission*reference,reference,out bool crosses);
            Assert.IsFalse(crosses);
            Assert.AreEqual(VfxRefraction.Neutral,flat);
            var displaced=VfxRefraction.Encode(d,d+transmission,d+transmission*new Color(.43f,.64f,.2f),reference,out crosses);
            Assert.IsTrue(crosses);
            Assert.AreEqual(159,displaced.r);
            Assert.AreEqual(67,displaced.g);
            Assert.AreEqual(255,displaced.b);
            Assert.AreEqual(VfxRefraction.Neutral,VfxRefraction.Encode(d,d,d,reference,out _));
        }

        [Test]
        public void SceneSelectionIsStableDeduplicatedAndScopedToTheStandaloneWindow()
        {
            var a=new BuildOptions{additionalScenes=new[]{"Assets/B.unity","Assets/A.unity","Assets/B.unity","Assets/C.unity"},runUnityBuild=true};
            var p=PolySpecsWindow.WindowOptions(a);
            var expected=new[]{"Assets/A.unity","Assets/B.unity","Assets/C.unity"};
            CollectionAssert.AreEqual(expected,LensBuild.ExportPaths("Assets/A.unity",p));
            a.mode=BuildMode.GeometryOnly;
            a.includeBuildScenes=true;
            var preview=PolySpecsWindow.WindowOptions(a);
            Assert.IsFalse(preview.includeBuildScenes||preview.runUnityBuild);
            CollectionAssert.AreEqual(expected.Take(1),LensBuild.ExportPaths("Assets/A.unity",preview));
            Assert.IsTrue(a.includeBuildScenes&&a.runUnityBuild);
            Assert.AreEqual(4,a.additionalScenes.Length);
            a.mode=BuildMode.Standalone;
            a.includeBuildScenes=false;
            CollectionAssert.AreEqual(expected,LensBuild.ExportPaths("Assets/A.unity",PolySpecsWindow.WindowOptions(a)));
            Assert.IsTrue(LensBuild.ProjectScenePath("Assets/Game Levels/Title.unity"));
            foreach(string path in new[]{null,"","Assets/../Bad.unity","Assets/./Bad.unity","Assets//Bad.unity","Packages/Bad.unity",
                "Assets/bad\\nested.unity","Assets/bad\0file.unity","Assets/Bad.unity.meta","/Assets/A.unity"}){
                Assert.IsFalse(LensBuild.ProjectScenePath(path),path);
                Assert.Throws<NotSupportedException>(()=>LensBuild.RequireLevel(path));
            }
            Assert.Throws<ArgumentNullException>(()=>VfxBaker.Begin(null));
            Assert.IsTrue(VfxBaker.PrepareAsync(a,cancellationToken:new System.Threading.CancellationToken(true)).IsCanceled);
        }

        [Test]
        public void EffectCacheValidatesBothImagesAndTheFrameLayout()
        {
            byte[] a={11,2,33},b={4,57,6};
            var layout=new Newtonsoft.Json.Linq.JObject{
                {"flow",true},{"seconds",4f/60},{"frames",new Newtonsoft.Json.Linq.JArray(0f,.375f,1f)}};
            var record=VfxBaker.SealFrames(layout,a,b);
            var read=Newtonsoft.Json.Linq.JObject.Parse(record.ToString(Newtonsoft.Json.Formatting.None));
            Assert.IsTrue(VfxBaker.ValidFrames(read,a,b));
            Assert.IsFalse(VfxBaker.ValidFrames(read,b,b));
            Assert.IsFalse(VfxBaker.ValidFrames(read,a,null));
            Assert.IsFalse(VfxBaker.ValidFrames(read,a,a));
            Assert.IsFalse(VfxBaker.ValidFrames(layout,a,b));
            read["frames"][0]=.25;
            Assert.IsFalse(VfxBaker.ValidFrames(read,a,b));
            layout.Remove("flow");
            var simple=VfxBaker.SealFrames(layout,a,null);
            Assert.IsTrue(VfxBaker.ValidFrames(simple,a,null));
            Assert.IsFalse(VfxBaker.ValidFrames(simple,a,b));
        }

        [Test]
        public void CanceledPreparationMakesNoScenesAndDoesNotInterruptAnotherBake()
        {
            var count=SceneManager.sceneCount;
            bool waiting=VfxBaker.Busy;
            var work=VfxBaker.PrepareAsync(false,cancellationToken:new System.Threading.CancellationToken(true));
            Assert.IsTrue(work.IsCanceled);
            Assert.AreEqual(count,SceneManager.sceneCount);
            Assert.AreEqual(waiting,VfxBaker.Busy);
        }

        [Test]
        public void EmptyProjectNeedsNoGraphicsOrFrames()
        {
            var prev=SceneManager.GetActiveScene();
            var other=EditorSceneManager.NewPreviewScene();
            try{
                var work=VfxBaker.PrepareSceneAsync(other,new BuildOptions{includeBuildScenes=false});
                Assert.That(work.IsCompletedSuccessfully);
                Assert.IsFalse(VfxBaker.Busy);
                Assert.AreEqual(0,VfxBaker.Baked+VfxBaker.Cached+VfxBaker.Errors+VfxBaker.Empty);
                Assert.AreEqual(prev,SceneManager.GetActiveScene());
            }finally{
                EditorSceneManager.ClosePreviewScene(other);
            }
        }

        [Test]
        public void BakesDelayedEmissionsWithoutAllocatingTheirBlankFrames()
        {
            var w=new VfxBaker.CaptureWindow();
            for(int i=0;i<147;i++)Assert.IsFalse(w.Sample(false));
            for(int i=0;i<38;i++)Assert.IsTrue(w.Sample(true));
            for(int i=0;i<4;i++)Assert.IsFalse(w.Sample(false));
            Assert.IsFalse(w.Sample(true));
            Assert.IsTrue(w.Complete&&w.Loop);
            Assert.AreEqual(147,w.Lead);
            Assert.AreEqual(38,w.Length);
            Assert.AreEqual(4,w.Gap);
        }

        [Test]
        public void CaptureTerminatesForEmptySingleAndContinuousEffects()
        {
            var w=new VfxBaker.CaptureWindow();
            for(int i=0;i<240;i++)Assert.IsFalse(w.Sample(false));
            Assert.IsTrue(w.Complete&&!w.Loop);
            Assert.AreEqual(0,w.Length);
            w=default;
            for(int i=0;i<36;i++)w.Sample(i<9);
            Assert.IsTrue(w.Complete&&!w.Loop);
            Assert.AreEqual(9,w.Length);
            w=default;
            for(int i=0;i<60;i++)Assert.IsTrue(w.Sample(true));
            Assert.IsTrue(w.Complete&&w.Loop);
            Assert.AreEqual(60,w.Length);
        }

        [Test]
        public void PlayerCompilerDistinguishesAnUnavailableBackendFromScriptErrors()
        {
            var capture=new PolySpecs.Editor.ScriptCompiler.PlayerDiagnostics();
            const string msg="Failed to compile player scripts because the player build support for 'MacStandaloneSupport' is not installed.";
            string Read()=>capture.MissingBuildSupport(BuildTarget.StandaloneOSX,ScriptingImplementation.IL2CPP);
            capture.Receive(msg,"",LogType.Warning);
            capture.Receive(msg.Replace("MacStandaloneSupport","/private/folder"),msg,LogType.Error);
            capture.Receive("prefix "+msg,"private stack",LogType.Error);
            Assert.IsNull(Read());
            capture.Receive(msg+"\n","private stack",LogType.Error);
            StringAssert.Contains("IL2CPP",Read());
            StringAssert.Contains("MacStandaloneSupport",Read());
            StringAssert.DoesNotContain("private",Read());
            Assert.IsEmpty(capture.Summary());
        }

        [Test]
        public void PlayerCompilerReportKeepsBoundedProjectLocationsOnly()
        {
            var errors=new PolySpecs.Editor.ScriptCompiler.PlayerDiagnostics();
            const string source="Assets/Player UI/Modes.cs(50,13): error CS0103: The name 'Menu' does not exist";
            errors.Receive(source,"",LogType.Warning);
            errors.Receive("Assets/../Local.cs(1,2): error CS4100: skip","",LogType.Error);
            errors.Receive("Compiler exception","/ExampleProject/"+source,LogType.Exception);
            Assert.IsEmpty(errors.Summary());
            errors.Receive("/ExampleProject/"+source+"\n"+source+"\n"+@"C:\Local\Packages\tools\Code.cs(17,1): error CS0246: Details",
                "private stack",LogType.Error);
            Assert.AreEqual("CS0103 Assets/Player UI/Modes.cs(50,13), CS0246 Packages/tools/Code.cs(17,1)",errors.Summary());
            for(int i=0;i<80;i++)errors.Receive("Assets/V"+i+".cs(1,1): error CS1000","",LogType.Error);
            Assert.IsTrue(errors.Summary().EndsWith("CS1000 Assets/V2.cs(1,1)",StringComparison.Ordinal));
        }

        [TestCase(0,1.5f,false)]
        [TestCase(1,-2f,true)]
        [TestCase(2,.7f,false)]
        public void OfflinePolygonRetainsUnityCellsAndHoleWithoutActivatingSource(int reason,float scale,bool delaunay)
        {
            var source=new GameObject("Hidden polygon",typeof(Rigidbody2D),typeof(PolygonCollider2D));
            try{
                var rb=source.GetComponent<Rigidbody2D>();
                rb.bodyType=RigidbodyType2D.Static;
                source.transform.localScale=new Vector3(scale,1.35f,1);
                source.transform.SetPositionAndRotation(new Vector3(-7,.5f,0),Quaternion.Euler(0,0,15));
                var collider=source.GetComponent<PolygonCollider2D>();
                collider.useDelaunayMesh=delaunay;
                collider.offset=new Vector2(.27f,-.36f);
                collider.pathCount=2;
                var outer=new[]{new Vector2(-2,-2),new Vector2(-2,2),new Vector2(2,2),new Vector2(2,-2)};
                var inner=new[]{new Vector2(-1,-1),new Vector2(1,-1),new Vector2(1,1),new Vector2(-1,1)};
                collider.SetPath(0,outer);
                collider.SetPath(1,inner);
                if(reason==0)collider.enabled=false;
                if(reason==1)source.SetActive(false);
                if(reason==2)rb.simulated=false;
                var count=EditorSceneManager.previewSceneCount;
                var group=new PhysicsShapeGroup2D();
                group.AddCircle(Vector2.zero,1);
                int pieces=SceneCompiler.PreviewPolygon(collider,group,out var inverse);
                Assert.AreEqual(count,EditorSceneManager.previewSceneCount);
                Assert.AreEqual(reason!=0,collider.enabled);
                Assert.AreEqual(reason!=1,source.activeSelf);
                Assert.AreEqual(reason!=2,rb.simulated);
                CollectionAssert.AreEqual(outer,collider.GetPath(0));
                CollectionAssert.AreEqual(inner,collider.GetPath(1));
                Assert.GreaterOrEqual(pieces,4);
                var transform=inverse*group.localToWorldMatrix;
                var vertices=new System.Collections.Generic.List<Vector2>();
                float area=0;
                for(int i=0;i<pieces;i++){
                    Assert.AreEqual(PhysicsShapeType2D.Polygon,group.GetShape(i).shapeType);
                    group.GetShapeVertices(i,vertices);
                    float cross=0;
                    for(int j=0;j<vertices.Count;j++){
                        var a=(Vector2)transform.MultiplyPoint3x4(vertices[j])-collider.offset;
                        var b=(Vector2)transform.MultiplyPoint3x4(vertices[(j+1)%vertices.Count])-collider.offset;
                        cross+=a.x*b.y-a.y*b.x;
                        Assert.IsTrue(inner.Concat(outer).Any(p=>(p-a).sqrMagnitude<1e-8f),a.ToString());
                    }
                    area+=Mathf.Abs(cross)*.5f;
                }
                Assert.That(area,Is.EqualTo(12f).Within(.0001f));
                collider.enabled=rb.simulated=true;
                source.SetActive(true);
                Physics2D.SyncTransforms();
                Assert.AreEqual(pieces,SceneCompiler.ReadColliderShapes(collider,group));
                source.SetActive(false);
                source.transform.localScale=new Vector3(0,1,1);
                Assert.AreEqual(0,SceneCompiler.PreviewPolygon(collider,group,out _));
                Assert.AreEqual(0,group.shapeCount);
            }finally{UnityEngine.Object.DestroyImmediate(source);}
        }

        [Test]
        public void EmptyCollisionGeometryClearsPreviousShapeData()
        {
            var root=new GameObject("Empty composite",typeof(Rigidbody2D),typeof(CompositeCollider2D));
            try{
                var composite=root.GetComponent<CompositeCollider2D>();
                var group=new PhysicsShapeGroup2D();
                group.AddCircle(Vector2.zero,.3f);
                Assert.AreEqual(0,composite.shapeCount);
                Assert.AreEqual(0,SceneCompiler.ReadColliderShapes(composite,group));
                Assert.AreEqual(0,group.vertexCount);
                var box=root.AddComponent<BoxCollider2D>();
                Physics2D.SyncTransforms();
                Assert.AreEqual(1,SceneCompiler.ReadColliderShapes(box,group));
                Assert.AreEqual(4,group.vertexCount);
                box.enabled=false;
                Physics2D.SyncTransforms();
                Assert.AreEqual(0,SceneCompiler.ReadColliderShapes(box,group));
                Assert.AreEqual(0,group.shapeCount);
            }finally{UnityEngine.Object.DestroyImmediate(root);}
        }

        [TestCase(100000000L,25000000L)]
        [TestCase(0L,1L)]
        [TestCase(23000000L,23000000L)]
        public void ClampsTheFinalBudget(long requested,long expected)
        {
            var profile=Profile();
            profile.budgetBytes=requested;
            var report=LensBuild.Analyze(profile);
            Assert.IsFalse(report.Failed);
            Assert.IsFalse(report.accepted,"Analysis cannot certify an unsigned package.");
            Assert.AreEqual(expected,report.budgetBytes);
            StringAssert.DoesNotContain(profile.pairingKey,report.ToJson());
        }

        [TestCase("E Q F1 F12 9 Shift",1.75f,null)]
        [TestCase("E Q F1 F12 9 Shift Esc",0,"PS312")]
        [TestCase("Space E Mouse1 Mouse2 Backspace PageUp",0,null)]
        [TestCase("Enter Return PgDown F15 Joystick8Button19 JoystickButton0 Mouse6",0,null)]
        [TestCase("0 Alpha0 Comma RightControl LeftArrow Keypad0 KeypadPlus",0,null)]
        [TestCase("E F16",0,"PS312")]
        [TestCase("Joystick8Button20",0,"PS312")]
        [TestCase("Mouse7",0,"PS312")]
        [TestCase("None",0,"PS312")]
        [TestCase("",.01f,"PS311")]
        [TestCase("E Q",float.NaN,"PS311")]
        public void ChecksFlatPanelOptions(string keys,float aspect,string issue)
        {
            var profile=Profile();
            profile.screenKeys=keys;
            profile.displayAspect=aspect;
            var report=LensBuild.Analyze(profile);
            Assert.AreEqual(issue!=null,report.Failed,report.ToJson());
            if(issue!=null)Assert.IsTrue(report.issues.Any(i=>i.code==issue));
        }

        [TestCase(-1)]
        [TestCase(32769)]
        public void RejectsInvalidLogicalScreenWidth(int width)
        {
            var profile=Profile();
            profile.viewportWidth=width;
            var report=LensBuild.Analyze(profile);
            Assert.IsTrue(report.Failed&&report.issues.Any(i=>i.code=="PS311"),report.ToJson());
        }

        [TestCase(-1f)]
        [TestCase(float.PositiveInfinity)]
        [TestCase(float.NaN)]
        public void RejectsInvalidLogicalDensity(float dpi)
        {
            var profile=Profile();
            profile.viewportDpi=dpi;
            var report=LensBuild.Analyze(profile);
            Assert.IsTrue(report.Failed&&report.issues.Any(i=>i.code=="PS311"),report.ToJson());
        }

        [TestCase(0f)]
        [TestCase(221.75f)]
        public void LogicalDensityIsExplicit(float dpi)
        {
            var compiler=new SceneCompiler(new BuildOptions{mode=BuildMode.Standalone,viewportDpi=dpi},new BuildReport());
            Assert.AreEqual(dpi,(float?)compiler.data["viewportDpi"]??0f);
            Assert.AreEqual(dpi==0f,compiler.data["viewportDpi"]==null);
        }

        [TestCase(960,960,0,960)]
        [TestCase(960,1440,0,0)]
        [TestCase(1440,960,0,0)]
        [TestCase(960,960,720,720)]
        public void ScreenDocumentsShareOneLogicalGrid(int first,int second,int requested,int expected)
        {
            var panels=new UnityEngine.UIElements.PanelSettings[2];
            var hosts=new GameObject[2];
            try{
                for(int i=0;i<2;i++){
                    var panel=panels[i]=ScriptableObject.CreateInstance<UnityEngine.UIElements.PanelSettings>();
                    panel.scaleMode=UnityEngine.UIElements.PanelScaleMode.ScaleWithScreenSize;
                    panel.referenceResolution=new Vector2Int(i==0?first:second,600);
                    var host=hosts[i]=new GameObject("Panel "+i);
                    host.SetActive(false);
                    host.AddComponent<UnityEngine.UIElements.UIDocument>().panelSettings=panel;
                    host.SetActive(true);
                }
                var report=new BuildReport();
                var compiler=new SceneCompiler(new BuildOptions{gameView=true,displayAspect=1.6f,viewportWidth=requested,includeAudio=false},report);
                compiler.Capture();
                Assert.IsFalse(report.Failed,report.ToJson());
                Assert.AreEqual(expected,(int?)compiler.data["viewportWidth"]??0);
            }finally{
                foreach(var host in hosts)if(host)UnityEngine.Object.DestroyImmediate(host);
                foreach(var panel in panels)if(panel)UnityEngine.Object.DestroyImmediate(panel);
            }
        }

        [TestCase(RenderMode.ScreenSpaceCamera)]
        [TestCase(RenderMode.ScreenSpaceOverlay)]
        public void LogicalWidthOverridesAutomaticCanvasSize(RenderMode mode)
        {
            var camera=new GameObject("UI camera",typeof(Camera));
            var go=new GameObject("Canvas",typeof(RectTransform),typeof(Canvas),typeof(CanvasScaler));
            try{
                var canvas=go.GetComponent<Canvas>();
                canvas.renderMode=mode;
                if(mode==RenderMode.ScreenSpaceCamera)canvas.worldCamera=camera.GetComponent<Camera>();
                Canvas.ForceUpdateCanvases();
                var report=new BuildReport();
                var compiler=new SceneCompiler(new BuildOptions{gameView=true,displayAspect=4f/3,viewportWidth=640,includeAudio=false},report);
                compiler.Capture();
                Assert.IsFalse(report.Failed,report.ToJson());
                Assert.AreEqual(640,(int?)compiler.data["viewportWidth"]);
            }finally{
                UnityEngine.Object.DestroyImmediate(go);
                UnityEngine.Object.DestroyImmediate(camera);
            }
        }

        [Test]
        public void CameraCanvasUsesItsPixelWidthForScreenAndScaler()
        {
            var root=new GameObject("UI camera",typeof(Camera));
            var ui=new GameObject("Camera canvas",typeof(RectTransform),typeof(Canvas),typeof(CanvasScaler));
            try{
                root.tag="MainCamera";
                var cam=root.GetComponent<Camera>();
                cam.orthographic=true;
                var canvas=ui.GetComponent<Canvas>();
                canvas.renderMode=RenderMode.ScreenSpaceCamera;
                canvas.worldCamera=cam;
                canvas.planeDistance=5;
                ui.GetComponent<CanvasScaler>().scaleFactor=2;
                Canvas.ForceUpdateCanvases();
                Assert.Greater(canvas.pixelRect.width,0);
                var report=new BuildReport();
                var compiler=new SceneCompiler(new BuildOptions{includeAudio=false},report);
                compiler.Capture();
                Assert.IsFalse(report.Failed,report.ToJson());
                Assert.AreEqual(Mathf.RoundToInt(canvas.pixelRect.width),(int?)compiler.data["viewportWidth"]);
            }finally{
                UnityEngine.Object.DestroyImmediate(ui);
                UnityEngine.Object.DestroyImmediate(root);
            }
        }

        [Test]
        public void NewGameScreenFitsTheDistanceAndAspect()
        {
            var root=new GameObject("Automatic screen",typeof(Camera),typeof(PolyScreen));
            try
            {
                root.tag="MainCamera";
                var cam=root.GetComponent<Camera>();
                cam.depth=12;
                cam.orthographic=true;
                var panel=root.GetComponent<PolyScreen>();
                panel.aspectRatio=16f/9f;
                Assert.AreEqual(0f,panel.widthMeters);
                var report=new BuildReport();
                var compiler=new SceneCompiler(new BuildOptions{includeAudio=false},report);
                compiler.Capture();
                Assert.IsFalse(report.Failed,report.ToJson());
                Assert.IsFalse(report.issues.Any(i=>i.code=="PS318"));
                Assert.IsNull(compiler.data["screenWidth"]);
                Assert.That((float)compiler.data["screenDistance"],Is.EqualTo(55).Within(.001f));
            }
            finally{UnityEngine.Object.DestroyImmediate(root);}
        }

        [TestCase(false,true,true,true)]
        [TestCase(false,false,true,false)]
        [TestCase(false,true,false,false)]
        [TestCase(true,true,true,true)]
        public void ResolvesAuthoredScreenAndBuildOverrides(bool force,bool buildPoke,bool scenePoke,bool expected)
        {
            var root=new GameObject("Test game screen",typeof(Camera),typeof(PolyScreen));
            try
            {
                root.tag="MainCamera";
                root.GetComponent<Camera>().depth=12;
                var panel=root.GetComponent<PolyScreen>();
                root.GetComponent<Camera>().orthographic=true;
                panel.aspectRatio=1.6f;panel.distanceMeters=.56f;panel.widthMeters=.46f;
                panel.allowPoke=scenePoke;
                var profile=new BuildOptions{screenPoke=buildPoke,includeAudio=false};
                if(force){
                    profile.screenDistance=.73f;profile.screenWidth=.52f;profile.displayAspect=1.4f;
                    profile.screenControls=ScreenControls.Movement;
                }
                var report=new BuildReport();
                var compiler=new SceneCompiler(profile,report);
                compiler.Capture();
                Assert.IsFalse(report.Failed,report.ToJson());
                Assert.IsFalse(report.issues.Any(i=>i.code=="PS003"));
                var doc=compiler.data;
                Assert.That((bool)doc["display"]);
                Assert.That((float)doc["aspect"],Is.EqualTo(force?1.4f:1.6f).Within(.001f));
                Assert.That((float)doc["screenDistance"],Is.EqualTo(force?73:56).Within(.001f));
                Assert.That((float)doc["screenWidth"],Is.EqualTo(force?52:46).Within(.001f));
                Assert.IsTrue(report.issues.Any(i=>i.code=="PS318"));
                Assert.AreEqual(expected,(bool?)doc["screenPoke"]??true);
                Assert.AreEqual(!force,(bool?)doc["pointerOnly"]??false);
            }
            finally{UnityEngine.Object.DestroyImmediate(root);}
        }

        [TestCase("authored",true)]
        [TestCase("build",true)]
        [TestCase("volume",false)]
        [TestCase("world",false)]
        [TestCase("runtime",true)]
        public void KeepsPerspectiveCameraPlacementExplicit(string source,bool display)
        {
            GameObject root=null;
            try
            {
                if(source!="runtime"){
                    root=new GameObject("Perspective",typeof(Camera)){tag="MainCamera"};
                    var camera=root.GetComponent<Camera>();
                    camera.depth=12;
                    camera.orthographic=false;
                    camera.fieldOfView=67;
                    if(source=="authored")root.AddComponent<PolyScreen>().aspectRatio=1.7f;
                    if(source=="volume")root.AddComponent<PolyVolume>();
                }
                bool force=source=="build"||source=="runtime"||source=="volume";
                var options=new BuildOptions{
                    gameView=force,displayAspect=force?1.4f:0f,screenWidth=source=="runtime" ? .84f:0f,
                    screenControls=ScreenControls.Driving,includeAudio=false
                };
                var report=new BuildReport();
                var compiler=new SceneCompiler(options,report);
                // The runner may supply a default camera in its untitled scene.
                // Pass the same null reference as a bundled scene without one.
                if(source=="runtime")
                    compiler.Placement(compiler.data,SceneManager.GetActiveScene(),null,null);
                else compiler.Capture();
                Assert.IsFalse(report.Failed,report.ToJson());
                var doc=compiler.data;
                Assert.AreEqual(display,(bool?)doc["display"]??false);
                Assert.That((float)doc["ortho"],Is.Zero);
                Assert.AreEqual(source=="runtime",(int)doc["camera"]==0);
                Assert.That((float)doc["fov"],Is.EqualTo(source=="runtime"?40:67).Within(.001f));
                if(display){
                    Assert.That((float)doc["aspect"],Is.EqualTo(force?1.4f:1.7f).Within(.001f));
                    Assert.IsTrue((bool)doc["xr"]["hands"]);
                    if(source!="runtime")Assert.AreEqual("Driving",(string)doc["panelInput"]["mode"]);
                    Assert.IsFalse((bool?)doc["pointerOnly"]??false);
                }
                if(source=="runtime"){
                    Assert.IsTrue(report.issues.Any(i=>i.code=="PS318"));
                    Assert.That((float)doc["screenWidth"],Is.EqualTo(84).Within(.001f));
                }
            }
            finally{if(root)UnityEngine.Object.DestroyImmediate(root);}
        }

        [TestCase("volume","PS001")]
        [TestCase("secondary","PS001")]
        [TestCase("aspect","PS311")]
        [TestCase("distance","PS314")]
        [TestCase("width","PS314")]
        [TestCase("tiny","PS314")]
        public void ValidatesSceneScreen(string conflict,string expected)
        {
            var root=new GameObject("Invalid screen",typeof(Camera),typeof(PolyScreen));
            try
            {
                root.tag="MainCamera";
                root.GetComponent<Camera>().depth=12;
                var panel=root.GetComponent<PolyScreen>();
                root.GetComponent<Camera>().orthographic=true;
                if(conflict=="volume")root.AddComponent<PolyVolume>();
                if(conflict=="secondary"){
                    var other=new GameObject("Main",typeof(Camera)){tag="MainCamera"};
                    other.transform.SetParent(root.transform);
                    other.GetComponent<Camera>().depth=16;
                }
                if(conflict=="aspect")panel.aspectRatio=float.PositiveInfinity;
                if(conflict=="width")panel.widthMeters=3.01f;
                if(conflict=="tiny")panel.widthMeters=.04f;
                if(conflict=="distance")panel.distanceMeters=.22f;
                var report=LensBuild.Analyze(new BuildOptions{includeAudio=false});
                Assert.IsTrue(report.Failed,report.ToJson());
                Assert.IsTrue(report.issues.Any(i=>i.code==expected),report.ToJson());
            }
            finally{UnityEngine.Object.DestroyImmediate(root);}
        }

        [TestCase(RigidbodyConstraints.FreezePositionZ,true,false)]
        [TestCase(RigidbodyConstraints.FreezeRotationX,true,true)]
        [TestCase(RigidbodyConstraints.FreezeRotationX,false,false)]
        public void FlagsOverlappingHingeLocks(RigidbodyConstraints locks,bool preprocess,bool warning)
        {
            var root=new GameObject("Test hinge locks",typeof(Camera),typeof(BoxCollider),typeof(Rigidbody));
            try
            {
                root.GetComponent<Rigidbody>().constraints=locks;
                root.AddComponent<HingeJoint>().enablePreprocessing=preprocess;
                var report=LensBuild.Analyze(new BuildOptions{native=true,includeAudio=false});
                Assert.AreEqual(warning,report.issues.Any(i=>i.code=="PS317"),report.ToJson());
                Assert.IsFalse(report.Failed,report.ToJson());
            }
            finally{UnityEngine.Object.DestroyImmediate(root);}
        }

        [TestCase(PhysicsBackend3D.Adaptive,true,false,false,false,null)]
        [TestCase(PhysicsBackend3D.Adaptive,true,true,false,true,null)]
        [TestCase(PhysicsBackend3D.Adaptive,true,false,true,true,null)]
        [TestCase(PhysicsBackend3D.Compact,true,true,true,false,"PS316")]
        [TestCase(PhysicsBackend3D.Adaptive,false,true,true,false,"PS316")]
        [TestCase(PhysicsBackend3D.PhysX,false,false,false,false,"PS315")]
        [TestCase(PhysicsBackend3D.PhysX,true,false,false,true,null)]
        public void SelectsNativePhysicsAndRejectsUnsupportedJoints(
            PhysicsBackend3D backend,bool native,bool dynamic,bool hinge,bool expected,string issue)
        {
            // The test runner already creates an untitled test scene. Keep
            // the probe under a single owned root and restore it in finally.
            var root=new GameObject("Physics selection test");
            try
            {
                root.AddComponent<Camera>();
                var linkage=new GameObject("Test linkage",typeof(BoxCollider));
                linkage.transform.SetParent(root.transform);
                var body=linkage.AddComponent<Rigidbody>();
                body.isKinematic=!dynamic;
                if(hinge)body.gameObject.AddComponent<HingeJoint>();
                var options=new BuildOptions{physics3D=backend,native=native,includeAudio=false};
                var report=LensBuild.Analyze(options);
                Assert.AreEqual(expected,report.physX,report.ToJson());
                Assert.AreEqual(issue!=null,report.Failed,report.ToJson());
                if(issue!=null)Assert.IsTrue(report.issues.Any(i=>i.code==issue),report.ToJson());
            }
            finally
            {
                UnityEngine.Object.DestroyImmediate(root);
            }
        }

        [TestCase(640,360,false,false,null)]
        [TestCase(1536,768,false,false,"PS178")]
        [TestCase(512,512,true,false,"PS178")]
        [TestCase(512,512,false,true,"PS184")]
        public void ReviewRenderTargets(int width,int height,bool mip,bool randomWrite,string issue)
        {
            var root=new GameObject("View",typeof(Camera));
            var target=new RenderTexture(width,height,16,RenderTextureFormat.ARGB32){
                name="Review surface",useMipMap=mip,enableRandomWrite=randomWrite
            };
            try{
                root.GetComponent<Camera>().targetTexture=target;
                var report=LensBuild.Analyze(new BuildOptions{includeAudio=false,warningsAsErrors=true});
                var found=report.issues.Where(i=>i.path==target.name&&(i.code=="PS178"||i.code=="PS184")).Select(i=>i.code);
                if(issue==null)Assert.IsEmpty(found,report.ToJson());
                else{
                    CollectionAssert.Contains(found,issue,report.ToJson());
                    Assert.IsTrue(report.Failed);
                }
            }finally{
                UnityEngine.Object.DestroyImmediate(root);
                UnityEngine.Object.DestroyImmediate(target);
            }
        }

        [TestCase("",false)]
        [TestCase("OnClick",true)]
        public void DistinguishesAnUnusedEventSlotFromABrokenReceiver(string name,bool broken)
        {
            var scene=EditorSceneManager.NewPreviewScene();
            try
            {
                var root=new GameObject("Press",typeof(RectTransform)){hideFlags=HideFlags.HideAndDontSave};
                SceneManager.MoveGameObjectToScene(root,scene);
                var button=root.AddComponent<Button>();
                using(var entry=new SerializedObject(button))
                {
                    var slots=entry.FindProperty("m_OnClick.m_PersistentCalls.m_Calls");
                    slots.arraySize=1;
                    var slot=slots.GetArrayElementAtIndex(0);
                    slot.FindPropertyRelative("m_MethodName").stringValue=name;
                    slot.FindPropertyRelative("m_CallState").intValue=2;
                    entry.ApplyModifiedPropertiesWithoutUndo();
                }
                var report=new BuildReport();
                var compiler=new SceneCompiler(new BuildOptions(),report);
                compiler.Callbacks("Press",button.onClick,button,"m_OnClick");
                Assert.AreEqual(broken,report.issues.Any(i=>i.code=="PS218"),report.ToJson());
            }
            finally
            {
                EditorSceneManager.ClosePreviewScene(scene);
            }
        }
    }
}
