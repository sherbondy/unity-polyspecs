using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using UnityEngine.AddressableAssets;

namespace PolySpecs.Measurements
{
    public sealed class AddressChecks
    {
        [UnityTest]
        public IEnumerator DynamicKeyAndConversion()
        {
            var obj=new GameObject("Lookup");
            try
            {
                var probe=obj.AddComponent<AddressLookup>();
#if UNITY_EDITOR
                probe.crate=new AssetReferenceGameObject(UnityEditor.AssetDatabase.AssetPathToGUID(
                    "Assets/PolySpecsAddressTest/Crate.prefab"));
#endif
                float end=Time.realtimeSinceStartup+25;
                while(!probe.complete&&Time.realtimeSinceStartup<end) yield return null;
                Assert.IsTrue(probe.complete, "Timed out after "+probe.checks+" checks. "+probe.failure);
                Assert.IsTrue(string.IsNullOrEmpty(probe.failure),probe.failure);
                Assert.AreEqual(2,probe.callbacks);
                Assert.AreEqual(8,probe.checks);
            }
            finally
            {
                Object.Destroy(obj);
            }
        }

        [UnityTest]
        public IEnumerator DependencyLifetime()
        {
            var obj=new GameObject("Quay");
            try
            {
                obj.transform.position=new Vector3(.02f,.03f,.09f);
                obj.transform.rotation=Quaternion.Euler(0,30,0);
                var probe=obj.AddComponent<AddressTrial>();
#if UNITY_EDITOR
                probe.crate=new AssetReferenceGameObject(UnityEditor.AssetDatabase.AssetPathToGUID(
                    "Assets/PolySpecsAddressTest/Crate.prefab"));
#endif
                float end=Time.realtimeSinceStartup+25;
                while(!probe.complete&&Time.realtimeSinceStartup<end) yield return null;
                Assert.IsTrue(probe.complete, "Timed out after "+probe.checks+" checks. "+probe.failure);
                Assert.IsTrue(string.IsNullOrEmpty(probe.failure),probe.failure);
                Assert.AreEqual(2,probe.callbacks);
                Assert.AreEqual(1,probe.retired);
                Assert.AreEqual(32,probe.checks);
                Assert.AreEqual(0,obj.transform.childCount);
            }
            finally
            {
                Object.Destroy(obj);
            }
        }
    }
}
