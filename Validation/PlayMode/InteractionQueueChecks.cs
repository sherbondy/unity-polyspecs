using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;

namespace PolySpecs.Measurements
{
    public sealed class InteractionQueueChecks : InputTestFixture
    {
        [Test]
        public void ExerciseTimers()
        {
            var pad=InputSystem.AddDevice<Gamepad>();
            var client=new GameObject("Client");
            try{
                var trial=client.AddComponent<InteractionQueueTrial>();
                trial.Configure();
                for(int i=0;i<36;i++){
                    bool held=i==3||i>=6&&i<14||i>=17&&i<20||i>=23&&i<32;
                    float trigger=i==8||i==25?.5f:i==9||i==26?.75f:i==10?1:0;
                    currentTime=10+i*.02;
                    var stick=i>=3&&i<6||i>=8&&i<12||i==17||i>=19&&i<21||i==25?Vector2.up:
                        i>=6&&i<8||i>=14&&i<17||i==18||i==23?Vector2.right:Vector2.zero;
                    var state=new GamepadState {rightTrigger=trigger,leftStick=stick}.WithButton(GamepadButton.South,held);
                    InputSystem.QueueStateEvent(pad,state,currentTime);
                    InputSystem.Update();
                    trial.Observe();
                    Assert.IsEmpty(trial.failure??string.Empty,"Input "+i);
                }
                Assert.IsTrue(trial.complete);
                Assert.AreEqual(5184,trial.count);
                Assert.AreEqual(47,trial.checks);
                Debug.Log("InteractionQueue checks "+trial.checks+", measurements "+trial.count);
                if(Application.isBatchMode&&new DirectoryInfo(Path.GetDirectoryName(Application.dataPath)).Name=="Playground"){
                    Directory.CreateDirectory("Builds");
                    using var output=new BinaryWriter(File.Create("Builds/interactionqueue.values"));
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
