using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Checks
{
    public sealed class ConfettiChecks
    {
        [UnityTest]
        public IEnumerator EditAndReadMeshParticles()
        {
            var mesh=ConfettiSetup.Fold();
            var mat=new Material(Shader.Find("Universal Render Pipeline/Unlit"));
            var source=ConfettiSetup.Emitter("Fold",mesh,mat);
            try
            {
                var probe=source.gameObject.AddComponent<ConfettiProbe>();probe.source=source;
                yield return null;
                Assert.AreEqual(12,probe.checks);
                Assert.AreEqual(2,source.particleCount);
            }
            finally
            {
                Object.Destroy(source.gameObject);Object.Destroy(mat);Object.Destroy(mesh);
            }
        }
    }
}
