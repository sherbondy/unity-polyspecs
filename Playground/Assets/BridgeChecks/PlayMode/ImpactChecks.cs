#if UNITY_EDITOR
using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;

namespace PolySpecs.Checks
{
    public sealed class ImpactChecks
    {
        [UnityTest]
        public IEnumerator ContinuousAndDiscreteImpactsKeepIncomingVelocityAndImpulse()
        {
            var scene = SceneManager.CreateScene("Impact trial", new CreateSceneParameters(LocalPhysicsMode.Physics2D));
            var world = scene.GetPhysicsScene2D();
            try
            {
                for (int mode = 0; mode < 2; ++mode)
                {
                    var floor = new GameObject("Floor");
                    var block = new GameObject("Block");
                    SceneManager.MoveGameObjectToScene(floor, scene);
                    SceneManager.MoveGameObjectToScene(block, scene);
                    floor.transform.position = new Vector3(6 * mode, -.5f, 0);
                    floor.AddComponent<BoxCollider2D>().size = new Vector2(5, 1);
                    block.transform.position = new Vector3(6 * mode, 1, 0);
                    var body = block.AddComponent<Rigidbody2D>();
                    block.AddComponent<BoxCollider2D>();
                    var probe = block.AddComponent<ImpactProbe>();
                    body.collisionDetectionMode = (CollisionDetectionMode2D)mode;
                    body.angularVelocity = 70;
                    body.linearVelocity = new Vector2(.3f, -1);
                    Physics2D.SyncTransforms();
                    for (int i = 0; i < 20 && probe.enters == 0; ++i)
                        Assert.IsTrue(world.Simulate(.02f));
                    Assert.AreEqual(1, probe.enters);
                    Assert.AreEqual(1, probe.points);
                    var expected = mode == 0 ? new Vector2(-1.01958f, 3.40349f) : new Vector2(-1.03139f, 3.41035f);
                    Assert.Less(Vector2.Distance(probe.incoming, expected), .0001f);
                    Assert.Less(Vector2.Distance(probe.atPoint, expected), .0001f);
                    Assert.AreEqual(mode == 0 ? 2.527334f : 2.347959f, probe.impulse, .0001f);
                    Assert.AreEqual(mode == 0 ? -.04144068f : -.01500769f, probe.separation, .0001f);
                    Assert.AreEqual(.4f, probe.friction, .001f);
                    Assert.AreEqual(0, probe.bounce, .001f);
                }
            }
            finally { SceneManager.UnloadSceneAsync(scene); }
            yield return null;
        }
    }
}
#endif
