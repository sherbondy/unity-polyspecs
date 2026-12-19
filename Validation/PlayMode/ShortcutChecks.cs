using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;

namespace PolySpecs.Measurements
{
    public sealed class ShortcutChecks : InputTestFixture
    {
        [Test]
        public void ExerciseSharedBindings()
        {
            var pad=InputSystem.AddDevice<Gamepad>();
            var client=new GameObject("Client");
            try{
                var trial=client.AddComponent<ShortcutTrial>();
                trial.Configure();
                for(int i=0;i<40;i++){
                    bool south=i>=3&&i<8||i>=11&&i<13||i>=15&&i<18||i==19||i>=23&&i<26||i==28||i>=32&&i<35||i==38;
                    bool east=i==2||i>=18&&i<20||i>=22&&i<26||i>=31&&i<35;
                    float trigger=i==6?.25f:i>=7&&i<=9?.6f:i==10?.8f:i>=14&&i<=17?1:0;
                    float left=i==3||i==16?.2f:i==4||i==14||i==21?.55f:i==5||i==13?.9f:i>=6&&i<10||i==15||i>=22&&i<=24||i==31?1:i==10||i==17||i==25?.4f:0;
                    bool west=i==6||i==9||i==12||i==14||i==24||i==28||i==33;
                    bool shoulder=i==4||i==8||i==12||i==16||i==21||i==25||i==32;
                    currentTime=10+i*.02;
                    var state=new GamepadState {rightTrigger=trigger,leftTrigger=left}
                        .WithButton(GamepadButton.West,west).WithButton(GamepadButton.RightShoulder,shoulder)
                        .WithButton(GamepadButton.South,south).WithButton(GamepadButton.East,east);
                    InputSystem.QueueStateEvent(pad,state,currentTime);
                    InputSystem.Update();
                    trial.Observe();
                    Assert.IsEmpty(trial.failure??string.Empty,"Input "+i);
                }
                Assert.IsTrue(trial.complete);
                Assert.AreEqual(5440,trial.count);
                Assert.AreEqual(13,trial.checks);
                Debug.Log("Shortcut checks "+trial.checks+", measurements "+trial.count);
                if(Application.isBatchMode&&new DirectoryInfo(Path.GetDirectoryName(Application.dataPath)).Name=="Playground"){
                    Directory.CreateDirectory("Builds");
                    using var output=new BinaryWriter(File.Create("Builds/shortcut.values"));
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
