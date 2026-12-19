using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class ControlPathsChecks
    {
        [UnityTest]
        public IEnumerator SampleControls()
        {
            var client=new GameObject("Client");
            var trial=client.AddComponent<ControlPathsTrial>();
            var pad=InputSystem.AddDevice<Gamepad>();
            var screen=Touchscreen.current==null?InputSystem.AddDevice<Touchscreen>():null;
            try{
                yield return null;
                Assert.IsTrue(trial.complete,"After "+trial.checks+" checks "+trial.failure);
                Debug.Log("ControlPaths checks "+trial.checks+", measurements "+trial.count);
                Assert.Greater(trial.count,3500);
                Assert.Greater(trial.checks,100);
                if(Application.isBatchMode&&new DirectoryInfo(Path.GetDirectoryName(Application.dataPath)).Name=="Playground"){
                    Directory.CreateDirectory("Builds");
                    using var output=new BinaryWriter(File.Create("Builds/controlpaths.values"));
                    output.Write(trial.checks);
                    for(int i=0;i<trial.count;i++)output.Write(trial.samples[i]);
                }
            }finally{
                if(screen!=null)InputSystem.RemoveDevice(screen);
                InputSystem.RemoveDevice(pad);
                Object.Destroy(client);
            }
        }
    }
}
