using System;
using System.IO;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using NUnit.Framework;

namespace PolySpecs.Checks
{
    public class InputValueChecks : InputTestFixture
    {
        [Serializable] class Capture
        {
            public string[] names;
            public List<Sample> samples=new List<Sample>();
        }
        [Serializable] class Sample
        {
            public Vector2 stick;
            public float trigger,other;
            public bool modifier,button;
            public List<Value> values=new List<Value>();
        }
        [Serializable] class Value
        {
            public int phase;
            public bool pressed;
            public float x,y;
            public string calls;
        }
        [Test] public void RecordInputSystemAndXriSectorReference()
        {
            // Exercise only the map under test. Project-wide actions can
            // retain controls belonging to an earlier mock runtime.
            InputSystem.actions?.Disable();
            InputSystem.RegisterInteraction<UnityEngine.XR.Interaction.Toolkit.Inputs.Interactions.SectorInteraction>("Sector");
            using var map=InputProbe.Profile();
            var pad=InputSystem.AddDevice<Gamepad>();
            try{
                map.devices=new InputDevice[]{pad};
                var actions=map.actions.ToArray();
                var reference=new Capture{names=Array.ConvertAll(actions,a=>a.name)};
                var calls=new Dictionary<InputAction,string>();
                Action<InputAction.CallbackContext> log=c=>calls[c.action]+=(int)c.phase;
                foreach(var a in actions){calls[a]="";a.started+=log;a.performed+=log;a.canceled+=log;}
                map.Enable();
                void Frame(float x,float y,float trigger,float other=0,bool modifier=false,bool button=false){
                    foreach(var a in actions)calls[a]="";
                    var state=new GamepadState{leftStick=new Vector2(x,y),rightTrigger=trigger,leftTrigger=other};
                    state=state.WithButton(GamepadButton.LeftShoulder,modifier).WithButton(GamepadButton.South,button);
                    currentTime+=.05;
                    InputSystem.QueueStateEvent(pad,state);
                    InputSystem.Update();
                    var s=new Sample{stick=pad.leftStick.ReadValue(),trigger=trigger,other=other,modifier=modifier,button=button};
                    foreach(var a in actions){
                        var v=a.ReadValueAsObject();
                        var f=v is Vector2 vec?vec:new Vector2(v is float raw?raw:0,0);
                        s.values.Add(new Value{phase=(int)a.phase,pressed=a.IsPressed(),x=f.x,y=f.y,calls=calls[a]});
                    }
                    reference.samples.Add(s);
                }
                Frame(0,0,0);Frame(.2f,0,.1f);Frame(.55f,.1f,.45f,.3f,true);Frame(.8f,.4f,.55f,.2f,true,true);
                Frame(.2f,1,.9f,0,false,true);Frame(-.75f,.3f,.4f,0,false,true);Frame(0,-.93f,.25f,0,true,true);
                Frame(0,0,0);Frame(0,-1,.85f);Frame(1,0,0);Frame(0,-1,1);
                Frame(0,0,0);Frame(0,.95f,1);Frame(1,0,0);Frame(0,0,0);
#if UNITY_EDITOR
                Directory.CreateDirectory("Builds/Tests");
                File.WriteAllText("Builds/Tests/input-reference.json",JsonUtility.ToJson(reference));
#endif
                Assert.That(reference.samples[3].values[0].pressed,Is.True);
                Assert.That(reference.samples[3].values[15].phase,Is.EqualTo(3));
                Assert.That(reference.samples[3].values[21].pressed,Is.True);
            }finally{map.Disable();InputSystem.RemoveDevice(pad);}
        }
    }
}
