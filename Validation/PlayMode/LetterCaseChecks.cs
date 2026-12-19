#if UNITY_EDITOR
using System.Collections;
using System.Collections.Generic;
using System.IO;
using NUnit.Framework;
using TMPro;
using UnityEditor;
using UnityEngine;
using UnityEngine.TestTools;
using UnityEngine.TextCore.LowLevel;

namespace PolySpecs.Measurements
{
    public sealed class LetterCaseChecks
    {
        [UnityTest]
        public IEnumerator DynamicFontSelection()
        {
            var original=Resources.Load<TMP_FontAsset>(LetterCaseTrial.Primary);
            var face=AssetDatabase.LoadAssetAtPath<Font>(LetterCaseTrial.FontPath);
            Assert.IsTrue(original&&face,"Import TMP Essential Resources and the test font.");
            var camera=new GameObject("Reader").AddComponent<Camera>();
            var primary=Object.Instantiate(original);
            var fallback=TMP_FontAsset.CreateFontAsset(face,90,9,GlyphRenderMode.SDFAA,1024,1024,AtlasPopulationMode.Dynamic,true);
            var client=new GameObject("Client");
            var trial=client.AddComponent<LetterCaseTrial>();
            try{
                primary.fallbackFontAssetTable=new List<TMP_FontAsset>{fallback};
                trial.caption=LetterCaseTrial.Display(camera,primary);
                for(int i=0;i<12&&!trial.complete&&string.IsNullOrEmpty(trial.failure);i++)yield return null;
                Assert.IsTrue(trial.complete,"After "+trial.checks+" checks "+trial.failure);
                Assert.AreSame(fallback,trial.caption.textInfo.characterInfo[1].fontAsset);
                Assert.AreEqual(240,trial.count);
                Assert.AreEqual(20,trial.checks);
                Debug.Log("LetterCase checks "+trial.checks+", measurements "+trial.count);
                if(Application.isBatchMode&&new DirectoryInfo(Path.GetDirectoryName(Application.dataPath)).Name=="Playground"){
                    Directory.CreateDirectory("Builds");
                    using var output=new BinaryWriter(File.Create("Builds/lettercase.values"));
                    output.Write(trial.checks);
                    for(int i=0;i<trial.count;i++)output.Write(trial.samples[i]);
                }
            }finally{
                if(trial.caption)Object.Destroy(trial.caption.transform.parent.gameObject);
                Object.Destroy(client);
                Object.Destroy(camera.gameObject);
                Object.Destroy(primary);
                if(fallback){
                    Object.Destroy(fallback.material);
                    foreach(var atlas in fallback.atlasTextures)if(atlas)Object.Destroy(atlas);
                    Object.Destroy(fallback);
                }
            }
        }
    }
}
#endif
