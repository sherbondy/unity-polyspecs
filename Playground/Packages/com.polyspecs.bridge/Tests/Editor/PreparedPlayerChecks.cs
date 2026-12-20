using System;
using System.IO;
using NUnit.Framework;
using PolySpecs.Editor;

namespace PolySpecs.Checks.Editor
{
    public sealed class PreparedPlayerChecks
    {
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
