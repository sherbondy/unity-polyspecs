using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;

namespace PolySpecs.Measurements
{
    public sealed class CompositeBindingsChecks : InputTestFixture
    {
        [Test]
        public void DriveControls()
        {
            var client=new GameObject("Client");
            var pad=InputSystem.AddDevice<Gamepad>();
            try{
                var trial=client.AddComponent<CompositeBindingsTrial>();
                trial.Configure();
                for(int i=0;i<=16;i++){
                    int m=(i^(i>>1))&15;
                    if(i==16)m=0;
                    var state=new GamepadState {
                        leftTrigger=(m&1)==0?0:(m&4)!=0?1:.75f,
                        rightTrigger=(m&2)==0?0:(m&8)!=0?.625f:1
                    }.WithButton(GamepadButton.South,(m&4)!=0).WithButton(GamepadButton.East,(m&8)!=0);
                    currentTime+=.02;
                    InputSystem.QueueStateEvent(pad,state);
                    InputSystem.Update();
                    trial.Observe();
                    Assert.IsEmpty(trial.failure??string.Empty,"Input "+m+" after "+trial.checks+" checks");
                    Assert.AreEqual(i+1,trial.step,"Input "+m+" frame "+i+" read "+pad.leftTrigger.ReadValue()+" / "+pad.rightTrigger.ReadValue());
                }
                Assert.IsTrue(trial.complete);
                Assert.AreEqual(153,trial.count);
                Assert.AreEqual(134,trial.checks);
                Debug.Log("CompositeBindings checks "+trial.checks+", measurements "+trial.count);
                if(Application.isBatchMode&&new DirectoryInfo(Path.GetDirectoryName(Application.dataPath)).Name=="Playground"){
                    Directory.CreateDirectory("Builds");
                    using var output=new BinaryWriter(File.Create("Builds/compositebindings.values"));
                    output.Write(trial.checks);
                    for(int i=0;i<trial.count;i++)output.Write(trial.samples[i]);
                }
            }finally{
                Object.DestroyImmediate(client);
                InputSystem.RemoveDevice(pad);
            }
        }
    }
}
