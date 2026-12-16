using System.Collections;
using System.IO;
using System.Globalization;
using System.Linq;
using UnityEngine.LowLevel;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class TimersChecks
    {
        [UnityTest]
        public IEnumerator RepeatCalls()
        {
            var old=Time.captureDeltaTime;
            Time.captureDeltaTime=1f/60f;
            yield return null;
            yield return null;
            var client=new GameObject("Client");
            // Add the scene before Unity's startup pass. The test runner
            // itself executes between Update and LateUpdate.
            TimersTrial trial=null;
            double previous=Time.timeAsDouble,previousFixed=Time.fixedTimeAsDouble;
            var saved=PlayerLoop.GetCurrentPlayerLoop();
            var loop=PlayerLoop.GetCurrentPlayerLoop();
            var initialize=new PlayerLoopSystem{
                type=typeof(TimersChecks),
                updateDelegate=()=>{if(!trial)trial=client.AddComponent<TimersTrial>();}
            };
            loop.subSystemList=new[]{initialize}.Concat(loop.subSystemList).ToArray();
            try{
                previous=Time.timeAsDouble;previousFixed=Time.fixedTimeAsDouble;
                PlayerLoop.SetPlayerLoop(loop);
                yield return null;
                PlayerLoop.SetPlayerLoop(saved);
                for(int i=0;i<130&&!trial.complete;i++)yield return null;
                Debug.Log("Capture epoch "+previous.ToString("R")+" "+previousFixed.ToString("R")+" first "+trial.epoch.ToString("R")+" "+trial.fixedEpoch.ToString("R")+" nodes "+string.Join(",",trial.delays.Select(v=>v.ToString("R"))));
                Assert.IsTrue(trial.complete,"After "+trial.checks+" checks "+trial.failure);
                Debug.Log("Timers checks "+trial.checks+", measurements "+trial.count);
                Assert.Greater(trial.count,70);
                Assert.Greater(trial.checks,20);
                if(Application.isBatchMode&&new DirectoryInfo(Path.GetDirectoryName(Application.dataPath)).Name=="SampleLab"){
                    Directory.CreateDirectory("Builds");
                    File.WriteAllText("Builds/timers.clock","["+previous.ToString("R",CultureInfo.InvariantCulture)+","+
                        previousFixed.ToString("R",CultureInfo.InvariantCulture)+"]");
                    using var output=new BinaryWriter(File.Create("Builds/timers.values"));
                    output.Write(trial.checks);
                    for(int i=0;i<trial.count;i++)output.Write(trial.samples[i]);
                }
            }finally{PlayerLoop.SetPlayerLoop(saved);Time.captureDeltaTime=old;Object.Destroy(client);}
        }
    }
}
