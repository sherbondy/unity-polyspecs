using System;
using System.IO;
using System.Linq;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.InputSystem.Utilities;
using NUnit.Framework;
using PolySpecs.Editor;

namespace PolySpecs.Checks.Editor
{
    public sealed class PreparedPlayerChecks
    {
        public static IDisposable Listen(IObservable<InputEventPtr> events,IObserver<InputEventPtr> observer)
        {
            return events.ForDevice<UnityEngine.InputSystem.Keyboard>().Take(3).Subscribe(observer);
        }

        public static UnityEngine.InputSystem.InputActionAsset CreateActions()
        {
            return UnityEngine.ScriptableObject.CreateInstance<UnityEngine.InputSystem.InputActionAsset>();
        }

        [Test] public void InputEventOperatorsKeepTheBoxedDeviceStreamAndManagedSubscriber()
        {
            var report=new BuildReport();
            var compiler=new ScriptCompiler(report);
            compiler.RegisterCallback(typeof(PreparedPlayerChecks).GetMethod(nameof(Listen)));
            var body=compiler.Compile();
            Assert.IsFalse(report.Failed,string.Join("\n",report.issues.Select(i=>i.message)));
            StringAssert.Contains("R.call(\"InputSystem.LowLevel.InputEventListener\",\"Subscribe\"",body);
            StringAssert.Contains("R.overridden(",body);
            StringAssert.Contains("InputSystem.Utilities.Observable.Take",compiler.symbols.ToString());
            StringAssert.Contains("InputSystem.Utilities.Observable.ForDevice",compiler.symbols.ToString());
        }

        [Test] public void ConstructingInputActionAssetsRetainsActionSetupAndBindingDetails()
        {
            var report=new BuildReport();
            var compiler=new ScriptCompiler(report);
            compiler.RegisterCallback(typeof(PreparedPlayerChecks).GetMethod(nameof(CreateActions)));
            compiler.Compile();
            Assert.IsFalse(report.Failed,string.Join("\n",report.issues.Select(i=>i.message)));
            Assert.IsTrue(compiler.UsesInput&&compiler.UsesActionSetup&&compiler.UsesBindingDetails);
        }

        [Test] public void InterfaceSignaturesShareImagesAcrossIntermediatePackages()
        {
            // A game implements a contract that accepts a parameter from the
            // same library it references directly. Mix in a diamond, a cycle
            // and an unrelated feature of the contract's package.
            var roots=new System.Collections.Generic.HashSet<string>(StringComparer.Ordinal){"Game","Geometry"};
            int reads=0;
            ScriptCompiler.ConnectPlayerImages(roots,name=>{
                ++reads;
                return name switch {
                    "Game"=>new[]{"Contract","Geometry","Factory"},
                    "Factory"=>new[]{"Helper","Contract"},
                    "Contract"=>new[]{"Helper","DebugUI"},
                    "Helper"=>new[]{"Contract","Geometry"},
                    "DebugUI"=>new[]{"Metrics"},
                    "Metrics"=>new[]{"DebugUI"},
                    _=>Array.Empty<string>()
                };
            });
            CollectionAssert.AreEquivalent(new[]{"Game","Contract","Factory","Helper","Geometry"},roots);
            Assert.AreEqual(7,reads);
        }

        [Test] public void DisjointRootsDoNotPullInUnrelatedAssemblies()
        {
            var roots=new System.Collections.Generic.HashSet<string>(StringComparer.Ordinal){"A","B"};
            ScriptCompiler.ConnectPlayerImages(roots,k=>k=="Shared"?Array.Empty<string>():new[]{"Shared"});
            CollectionAssert.AreEquivalent(new[]{"A","B"},roots);
        }

        class Control<T>
        {
            public virtual int Read(T value)=>0;
        }
        class Dial:Control<int>
        {
            public override int Read(int value)=>value+1;
        }
        sealed class Knob:Dial {}
        sealed class Hidden:Control<int>
        {
            public new int Read(int value)=>value-1;
        }

        [Test] public void ExportTheActualInheritedOverrideOnTheConcreteReceiver()
        {
            var compiler=new ScriptCompiler(new BuildReport());
            compiler.Register(typeof(Knob));
            compiler.RegisterOverrides(typeof(Knob),typeof(Control<int>),new[]{"Read"});
            var id=(int)compiler.types[Format.TypeKey(typeof(Knob))]["$Read"];
            Assert.AreEqual(Format.TypeKey(typeof(Dial))+".Read",(string)compiler.symbols[id]);
        }

        [Test] public void DoNotAttachANewMethodThatHidesAnEngineSlot()
        {
            var compiler=new ScriptCompiler(new BuildReport());
            compiler.Register(typeof(Hidden));
            compiler.RegisterOverrides(typeof(Hidden),typeof(Control<int>),new[]{"Read"});
            Assert.IsNull(compiler.types[Format.TypeKey(typeof(Hidden))]["$Read"]);
        }

        [Test] public void RejectAnUnresolvedBoundaryInsteadOfStrippingAllCallbacks()
        {
            var compiler=new ScriptCompiler(new BuildReport());
            compiler.Register(typeof(Knob));
            Assert.Throws<NotSupportedException>(()=>
                compiler.RegisterOverrides(typeof(Knob),typeof(Control<float>),new[]{"Read"}));
        }

        [Test] public void RejectInvalidSceneCollectionsBeforeBuilding()
        {
            Assert.Throws<ArgumentNullException>(()=>LensBuild.PreparePlayer(null));
            Assert.Throws<ArgumentException>(()=>LensBuild.PreparePlayer(Array.Empty<string>()));
            Assert.Throws<ArgumentException>(()=>LensBuild.PreparePlayer(new[]{"Assets/Test.unity","Assets/Test.unity"}));
        }

        [Test] public void PreparationRequiresEachRequestedSceneInTheCurrentBuild()
        {
            const string first="Assets/A/Level.unity",second="Assets/B/Level.unity";
            using var state=new PlayerAssetState(new[]{first,second});
            state.RecordScene(first);
            state.Read();
            Assert.AreEqual(first,state.MissingScene);
            state.RecordScene("Assets/C/Level.unity");
            state.RecordScene(first);
            state.RecordScene(first);
            Assert.AreEqual(second,state.MissingScene);
            state.Complete();
            state.RecordScene(second);
            Assert.AreEqual(second,state.MissingScene);
        }

        [Test] public void SceneProcessingAcceptsAllRequestedPathsAndExtraCallbacks()
        {
            const string first="Assets/Play.unity",second="Assets/Leave.unity";
            using var state=new PlayerAssetState(new[]{first,second});
            state.Read();
            state.RecordScene(second);
            state.RecordScene("Assets/Other.unity");
            state.RecordScene(first);
            state.Complete();
            Assert.IsNull(state.MissingScene);
        }

        [Test] public void CaptureIncludesConditionalProfilerCallsInPlayerSourceOnly()
        {
            CollectionAssert.AreEquivalent(new[]{"POLYSPECS","POLYSPECS_STANDALONE","ENABLE_PROFILER"},
                PolySpecs.Editor.ScriptCompiler.PlayerDefines(true));
            CollectionAssert.AreEquivalent(new[]{"POLYSPECS","POLYSPECS_STANDALONE"},
                PolySpecs.Editor.ScriptCompiler.PlayerDefines(false));
        }

        [Test] public void RejectAClosedPlayerAndLeaveTheCallersOptionsAlone()
        {
            var paths=Array.Empty<string>();
            var settings=new BuildOptions{preparedAssets=new PlayerAssetState(paths)};
            var state=new PreparedPlayer(paths,settings,new BuildReport());
            var options=new BuildOptions{preparedPlayer=state};
            try{
                Assert.Throws<ArgumentException>(()=>LensBuild.PreparePlayer(new[]{"Assets/Test.unity"},options));
                state.Dispose();
                state.Dispose();
                var report=LensBuild.Analyze(options);
                Assert.IsTrue(report.Failed);
                Assert.IsTrue(report.issues.Exists(i=>i.code=="PS480"&&i.message.Contains("closed")));
                Assert.IsNull(options.preparedAssets);
                Assert.AreSame(state,options.preparedPlayer);
                Assert.IsFalse(report.playerPrepared);
            }
            finally{state.Dispose();}
        }

        [Test] public void RecheckTheManifestAndSceneSetOnEveryExport()
        {
            var file=Path.Combine(Path.GetTempPath(),"PolySpecs-"+Guid.NewGuid().ToString("N")+".manifest");
            try{
                File.WriteAllText(file,"A");
                var paths=Array.Empty<string>();
                var settings=new BuildOptions{assetBundleManifestPath=file,preparedAssets=new PlayerAssetState(paths)};
                using var state=new PreparedPlayer(paths,settings,new BuildReport());
                var options=new BuildOptions{assetBundleManifestPath=file,preparedPlayer=state};
                void Rejected(string fragment){
                    var report=LensBuild.Analyze(options);
                    Assert.IsTrue(report.Failed);
                    Assert.IsTrue(report.issues.Exists(i=>i.code=="PS480"&&i.message.Contains(fragment)),report.ToJson());
                    Assert.IsNull(options.preparedAssets);
                }
                Rejected("scenes");
                options.profileFrames=true;
                Rejected("Scripting symbols");
                options.profileFrames=false;
                options.extraScriptingDefines=new[]{"COOP"};
                Rejected("Scripting symbols");
                options.extraScriptingDefines=Array.Empty<string>();
                File.WriteAllText(file,"B");
                Rejected("contents");
                File.Delete(file);
                Rejected("unavailable");
                options.assetBundleManifestPath="";
                Rejected("manifest changed");
            }
            finally{if(File.Exists(file))File.Delete(file);}
        }
    }
}
