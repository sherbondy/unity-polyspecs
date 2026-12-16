using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class GraphicsChecks
    {
        [UnityTest]
        public IEnumerator SurfaceQueries()
        {
            var client=new GameObject("Client");
            var trial=client.AddComponent<GraphicsTrial>();
            var viewer=new GameObject("Viewer");
            GraphicsTrial.Configure(trial,viewer.AddComponent<Camera>());
            var enabled=RenderSettings.fog;
            var mode=RenderSettings.fogMode;
            var density=RenderSettings.fogDensity;
            var tint=RenderSettings.fogColor;
            var start=RenderSettings.fogStartDistance;
            var end=RenderSettings.fogEndDistance;
            try{
                yield return null;
                Assert.IsTrue(trial.complete,"After "+trial.checks+" checks "+trial.failure);
                Debug.Log("Graphics checks "+trial.checks+", measurements "+trial.count);
                Assert.Greater(trial.count,70);
                Assert.Greater(trial.checks,20);
                if(Application.isBatchMode&&new DirectoryInfo(Path.GetDirectoryName(Application.dataPath)).Name=="SampleLab"){
                    Directory.CreateDirectory("Builds");
                    using var output=new BinaryWriter(File.Create("Builds/graphics.values"));
                    output.Write(trial.checks);
                    for(int i=0;i<trial.count;i++)output.Write(trial.samples[i]);
                }
            }finally{
                RenderSettings.fog=enabled;RenderSettings.fogMode=mode;
                RenderSettings.fogDensity=density;RenderSettings.fogColor=tint;
                RenderSettings.fogStartDistance=start;RenderSettings.fogEndDistance=end;
                Object.Destroy(client);Object.Destroy(viewer);
            }
        }
    }
}
