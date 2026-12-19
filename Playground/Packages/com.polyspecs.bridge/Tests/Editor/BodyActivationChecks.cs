using NUnit.Framework;
using PolySpecs.Editor;
using UnityEngine;

namespace PolySpecs.Checks.Editor
{
    public sealed class BodyActivationChecks
    {
        [Test]
        public void ActorSettingsFollowInstantiationWithoutOverwritingIntentionalZeroLimits()
        {
            var go=new GameObject("Pooled pilot");
            try
            {
                go.SetActive(false);
                var rb=go.AddComponent<Rigidbody>();
                go.AddComponent<BoxCollider>();
                rb.mass=2;
                rb.useGravity=false;
                rb.constraints=RigidbodyConstraints.FreezeRotationX;
                var compile=new SceneCompiler(new PolySpecs.Editor.BuildOptions(),new BuildReport());
                var inactive=compile.Body3D(rb);
                Assert.AreEqual(2f,(float)inactive["mass"]);
                Assert.AreEqual(0,(int)inactive["gravity"]);
                Assert.AreEqual((int)RigidbodyConstraints.FreezeRotationX,(int)inactive["constraints"]);
                Assert.IsTrue((bool)inactive["massDirty"]);
                foreach(var key in new[]{"iterations","velocityIterations","sleepThreshold",
                    "maxAngularVelocity","maxLinearVelocity","depenetration"})Assert.IsNull(inactive[key],key);
                go.SetActive(true);
                Assert.AreEqual(Physics.defaultSolverIterations,rb.solverIterations);
                Assert.AreEqual(Physics.defaultSolverVelocityIterations,rb.solverVelocityIterations);
                rb.sleepThreshold=0;
                rb.maxAngularVelocity=0;
                rb.maxLinearVelocity=3;
                rb.solverIterations=9;
                rb.solverVelocityIterations=4;
                var active=compile.Body3D(rb);
                Assert.AreEqual(0f,(float)active["maxAngularVelocity"]);
                Assert.AreEqual(0f,(float?)active["sleepThreshold"]??Physics.sleepThreshold);
                Assert.AreEqual(3f,(float)active["maxLinearVelocity"]);
                Assert.AreEqual(9,(int?)active["iterations"]??Physics.defaultSolverIterations);
                Assert.AreEqual(4,(int?)active["velocityIterations"]??Physics.defaultSolverVelocityIterations);
            }
            finally
            {
                Object.DestroyImmediate(go);
            }
        }
    }
}
