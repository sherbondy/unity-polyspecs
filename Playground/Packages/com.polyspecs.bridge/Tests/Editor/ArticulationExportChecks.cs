using System.Linq;
using NUnit.Framework;
using PolySpecs.Editor;
using UnityEngine;
using static UnityEngine.Object;

namespace PolySpecs.Checks.Editor
{
    public sealed class ArticulationExportChecks
    {
        [TestCase(true, PhysicsBackend3D.Adaptive)]
        [TestCase(true, PhysicsBackend3D.PhysX)]
        [TestCase(true, PhysicsBackend3D.Compact)]
        [TestCase(false, PhysicsBackend3D.Adaptive)]
        public void AuthoredChainPreservesDriveUnitsAndRequiresTheNativeSolver(bool native, PhysicsBackend3D backend)
        {
            var camera = new GameObject("Hoist camera", typeof(Camera));
            var root = new GameObject("Hoist anchor");
            try {
                camera.tag = "MainCamera";
                root.SetActive(false);
                var anchor = root.AddComponent<ArticulationBody>();
                var arm = new GameObject("Hoist arm");
                arm.transform.SetParent(root.transform, false);
                arm.transform.localPosition = Vector3.up;
                var joint = arm.AddComponent<ArticulationBody>();
                joint.jointType = ArticulationJointType.RevoluteJoint;
                joint.twistLock = ArticulationDofLock.LimitedMotion;
                joint.xDrive = new ArticulationDrive {
                    lowerLimit = -55, upperLimit = 65, target = 32,
                    targetVelocity = 9, stiffness = 7, damping = 8, forceLimit = 90
                };
                joint.mass = 4;
                joint.useGravity = false;
                joint.matchAnchors = false;
                joint.parentAnchorPosition = new Vector3(.25f, 1, 0);
                root.SetActive(true);
                anchor.immovable = true;
                var report = new BuildReport();
                var compiler = new SceneCompiler(new BuildOptions {
                    native = native, physics3D = backend, includeAudio = false
                }, report);
                compiler.Capture();
                if (!native || backend == PhysicsBackend3D.Compact) {
                    Assert.IsTrue(report.Failed && report.issues.Any(i => i.code == "PS375"), report.ToJson());
                    return;
                }
                Assert.IsFalse(report.Failed, report.ToJson());
                Assert.IsTrue(report.physX);
                Assert.AreEqual(true, (bool?)compiler.data["articulations"]);
                var nodes = compiler.data["nodes"];
                var link = nodes.Single(n => (string)n["name"] == "Hoist arm")["articulation"];
                Assert.AreEqual((int)ArticulationJointType.RevoluteJoint, (int)link["jointType"]);
                Assert.AreEqual(4, (float)link["mass"]);
                Assert.IsFalse((bool)link["gravity"]);
                Assert.IsFalse((bool)link["matchAnchors"]);
                Assert.AreEqual(.25f, (float)link["parentAnchorPosition"][0]);
                Assert.AreEqual(32, (float)link["xDrive"]["target"]);
                Assert.AreEqual(9, (float)link["xDrive"]["targetVelocity"]);
                Assert.AreEqual(-55, (float)link["xDrive"]["lowerLimit"]);
                Assert.AreEqual(65, (float)link["xDrive"]["upperLimit"]);
                Assert.AreEqual(90, (float)link["xDrive"]["forceLimit"]);
                Assert.IsTrue((bool)nodes.Single(n => (string)n["name"] == "Hoist anchor")["articulation"]["immovable"]);
            } finally {
                DestroyImmediate(root);
                DestroyImmediate(camera);
            }
        }
    }
}
