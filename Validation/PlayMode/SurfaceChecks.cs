using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class SurfaceChecks
    {
        [UnityTest]
        public IEnumerator ColorAttachments()
        {
            var client=new GameObject("Client");
            var trial=client.AddComponent<SurfaceTrial>();
            var ink=new Material(Shader.Find("Universal Render Pipeline/Unlit")){name="Tile",color=Color.red};
            var model=GameObject.CreatePrimitive(PrimitiveType.Cube);
            model.name="Template";
            model.GetComponent<Renderer>().enabled=false;
            model.GetComponent<Renderer>().sharedMaterial=ink;
            trial.tile=model.GetComponent<MeshFilter>().sharedMesh;
            trial.ink=ink;
            try{
                for(int i=0;i<12&&!trial.complete&&trial.failure==null;i++)yield return null;
                Assert.IsTrue(trial.complete,"After "+trial.checks+" checks "+trial.failure);
                Debug.Log("Surface checks "+trial.checks+", measurements "+trial.count);
                Assert.Greater(trial.count,70);
                Assert.Greater(trial.checks,20);
                if(Application.isBatchMode&&new DirectoryInfo(Path.GetDirectoryName(Application.dataPath)).Name=="SampleLab"){
                    Directory.CreateDirectory("Builds");
                    using var output=new BinaryWriter(File.Create("Builds/surface.values"));
                    output.Write(trial.checks);
                    for(int i=0;i<trial.count;i++)output.Write(trial.samples[i]);
                }
            }finally{Object.Destroy(model);Object.Destroy(ink);Object.Destroy(client);}
        }
    }
}
