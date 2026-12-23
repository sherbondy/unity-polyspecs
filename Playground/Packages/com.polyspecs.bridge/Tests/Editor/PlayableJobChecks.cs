using System.Linq;
using System.Reflection;
using NUnit.Framework;
using Newtonsoft.Json.Linq;
using PolySpecs.Editor;
using UnityEngine;
using UnityEngine.Animations;
using UnityEngine.Playables;

namespace PolySpecs.Checks.Editor
{
    public sealed class PlayableJobChecks
    {
        struct Explicit : IAnimationJob
        {
            public TransformStreamHandle grip;
            public PropertyStreamHandle scale;
            void IAnimationJob.ProcessRootMotion(AnimationStream stream)
            {
                stream.velocity *= scale.GetFloat(stream);
            }
            void IAnimationJob.ProcessAnimation(AnimationStream stream)
            {
                var before = grip.GetLocalPosition(stream);
                grip.SetLocalPosition(stream,before + Vector3.right * stream.deltaTime);
            }
        }
        struct Human : IAnimationJob
        {
            public void ProcessRootMotion(AnimationStream stream) {}
            public void ProcessAnimation(AnimationStream stream)
            {
                if (!stream.isHumanStream) return;
                var person = stream.AsHuman();
                person.bodyLocalPosition += Vector3.up;
                person.SolveIK();
            }
        }

        static void Bind(PlayableGraph graph,Animator animator,Transform child)
        {
            var job = new Explicit
            {
                grip = animator.BindStreamTransform(child),
                scale = animator.BindCustomStreamProperty("Stride",CustomStreamPropertyType.Float)
            };
            var playable = AnimationScriptPlayable.Create(graph,job);
            playable.SetJobData(playable.GetJobData<Explicit>());
        }
        static void Stack(PlayableGraph graph,Animator animator,Transform child)
        {
            Bind(graph,animator,child);
            var p = AnimationScriptPlayable.Create(graph,new Human(),2);
            p.SetProcessInputs(false);
            AnimationScriptPlayable.Create(graph,new Human(),1);
        }

        static ScriptCompiler Compile(string name,int expected)
        {
            var report = new BuildReport();
            var compiler = new ScriptCompiler(report);
            // A scene component normally registers its player assembly.
            // The callback and both nested jobs live in this fixture instead.
            compiler.Register(typeof(PlayableJobChecks));
            compiler.RegisterCallback(typeof(PlayableJobChecks).GetMethod(name,
                BindingFlags.Static | BindingFlags.NonPublic));
            compiler.Compile();
            Assert.IsFalse(report.issues.Any(i => i.severity == "error"),
                string.Join("\n",report.issues.Select(i => i.message)));
            Assert.IsTrue(compiler.UsesAnimationJobs && compiler.UsesJobs &&
                compiler.UsesAnimator && compiler.UsesPlayables && compiler.UsesClipPlayables);
            var callbacks = (JObject) compiler.types["$animationJobs"];
            Assert.AreEqual(expected,callbacks.Count);
            foreach (var pair in callbacks.Properties())
            {
                var targets = (JObject) pair.Value;
                Assert.AreEqual(2,targets.Count);
                int motion = (int) targets["ProcessRootMotion"];
                int pose = (int) targets["ProcessAnimation"];
                Assert.GreaterOrEqual(motion,0);
                Assert.GreaterOrEqual(pose,0);
                Assert.AreNotEqual(motion,pose);
            }
            return compiler;
        }

        [Test] public void ExplicitAnimationJobRootsSurviveStripping()
        {
            var compiler = Compile(nameof(Bind),1);
            Assert.IsFalse(compiler.UsesHumanoidIK);
        }
        [Test] public void DistinctJobsPullInHumanStreamsOnce()
        {
            var compiler = Compile(nameof(Stack),2);
            Assert.IsTrue(compiler.UsesHumanoidIK && compiler.UsesHumanMotion);
        }
    }
}
