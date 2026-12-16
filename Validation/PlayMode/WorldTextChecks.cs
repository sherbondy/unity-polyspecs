using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class WorldTextChecks
    {
        [UnityTest]
        public IEnumerator FontAndRenderer()
        {
            var client=new GameObject("Client");
            var authored=new GameObject("Authored").AddComponent<TextMesh>();
            authored.transform.SetParent(client.transform,false);
            authored.transform.localPosition=new Vector3(0,.08f,.8f);
            authored.fontSize=48;authored.characterSize=.013f;authored.anchor=TextAnchor.MiddleCenter;
            authored.alignment=TextAlignment.Center;authored.text="<color=#00d3aa>To</color> the stars";
            var trial=client.AddComponent<WorldTextTrial>();trial.authored=authored;
            try{
                yield return null;
                Assert.IsTrue(trial.complete,"After "+trial.checks+" checks "+trial.failure);
                Debug.Log("World text checks "+trial.checks+", measurements "+trial.count);
                Assert.Greater(trial.count,200);
                Assert.Greater(trial.checks,100);
                if(Application.isBatchMode&&new DirectoryInfo(Path.GetDirectoryName(Application.dataPath)).Name=="SampleLab"){
                    Directory.CreateDirectory("Builds");
                    using var output=new BinaryWriter(File.Create("Builds/worldtext.values"));
                    output.Write(trial.checks);
                    for(int i=0;i<trial.count;i++)output.Write(trial.samples[i]);
                }
            }finally{Object.Destroy(client);}
        }
    }
}
