using System.Collections;
using System.Collections.Generic;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using Object=UnityEngine.Object;

namespace PolySpecs.Checks
{
    public sealed class LitChecks
    {
        [UnityTest] public IEnumerator SharedMaterialAndLateVariant()
        {
            var assets=new HashSet<Object>();
            var root=new GameObject("Material test");
            var probe=root.AddComponent<LitProbe>();
            var shader=Shader.Find("Universal Render Pipeline/Lit");
            Assert.IsNotNull(shader);
            var original=new Material(shader);
            var matte=new Material(shader);
            var glass=new Material(shader){color=new Color(.1f,.5f,.7f,.45f)};
            assets.UnionWith(new Object[]{original,glass,matte});
            MeshRenderer Card(Material paint){
                var o=new GameObject("Material probe");
                o.transform.SetParent(root.transform);
                var renderer=o.AddComponent<MeshRenderer>();
                renderer.sharedMaterial=paint;
                return renderer;
            }
            try{
                foreach(var keyword in new[]{"_EMISSION","_NORMALMAP","_METALLICSPECGLOSSMAP","_OCCLUSIONMAP"})
                    original.EnableKeyword(keyword);
                foreach(var map in new[]{"_BumpMap","_MetallicGlossMap","_OcclusionMap","_EmissionMap"})
                    original.SetTexture(map,Texture2D.whiteTexture);
                original.SetFloat("_Smoothness",.18f);
                original.SetFloat("_BumpScale",1);
                probe.sample=Card(original);
                probe.sibling=Card(original);
                probe.flat=Card(glass);
                probe.switcher=Card(matte);
                for(int i=0;i<32&&probe.phase<25;i++)yield return null;
                Assert.AreEqual(7,probe.checks);
                Assert.AreEqual(8,probe.variants);
                Assert.AreEqual(5,probe.types);
                Assert.AreEqual(original,probe.sibling.sharedMaterial);
                Assert.AreNotEqual(original,probe.sample.sharedMaterial);
                Assert.That(probe.switcher.sharedMaterial.GetFloat("_BumpScale"),Is.EqualTo(.7f).Within(.001f));
                Assert.IsTrue(probe.switcher.sharedMaterial.IsKeywordEnabled("_NORMALMAP"));
                Assert.IsFalse(probe.switcher.HasPropertyBlock());
            }
            finally{
                foreach(var renderer in root.GetComponentsInChildren<MeshRenderer>())assets.Add(renderer.sharedMaterial);
                Object.Destroy(root);
                foreach(var asset in assets)Object.Destroy(asset);
            }
        }
    }
}
