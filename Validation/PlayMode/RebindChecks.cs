using System.Collections.Generic;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.InputSystem.Samples.RebindUI;
using UnityEngine.UI;

namespace PolySpecs.Measurements
{
    public sealed class RebindChecks : InputTestFixture
    {
        [System.Serializable] class State
        {
            public string phase,text,path,current;
            public bool enabled,key,held;
            public int performed,canceled,start,stop,controls;
            public bool ourKey;
            public float raw;
        }
        [System.Serializable] class Report
        {
            public List<State> states;
            public string saved;
        }
        [Test] public void CompareAnInteractiveOverride()
        {
            var initial=InputSystem.actions;
            Assert.IsTrue(initial);
            initial.Disable();
            var input=InputActionAsset.FromJson(initial.ToJson());
            var key=InputSystem.AddDevice<Keyboard>();
            var jump=input.FindAction("Player/Jump",true);
            var reference=InputActionReference.Create(jump);
            var root=new GameObject("Rebind",typeof(RectTransform),typeof(CanvasRenderer));
            var text=root.AddComponent<Text>();text.font=Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            var widget=root.AddComponent<RebindActionUI>();
            int performed=0,canceled=0,start=0,stop=0;
            var states=new List<State>();
            void Send(params Key[] keys){
                currentTime+=.01;
                InputSystem.QueueStateEvent(key,new KeyboardState(keys));InputSystem.Update();
            }
            void Begin(){
                widget.StartInteractiveRebind();
                Assert.IsTrue(widget.ongoingRebind.started);
                start++;
            }
            void Record(string phase){
                var b=jump.bindings[0];
                bool ourKey=false;
                foreach(var control in jump.controls) if(control==key.qKey)ourKey=true;
                states.Add(new State{phase=phase,ourKey=ourKey,controls=jump.controls.Count,raw=jump.ReadValue<float>(),text=text.text,enabled=jump.enabled,key=key.qKey.isPressed,held=jump.IsPressed(),
                    path=b.path,current=b.effectivePath,performed=performed,canceled=canceled,start=start,stop=stop});
            }
            try{
                input.devices=new InputDevice[]{key};
                input.Enable();
                widget.actionReference=reference;
                widget.bindingId=jump.bindings[0].id.ToString();
                widget.bindingText=text;widget.UpdateBindingDisplay();
                widget.stopRebindEvent.AddListener((ui,op)=>stop++);
                jump.performed+=ctx=>performed++;jump.canceled+=ctx=>canceled++;
                Send();Record("initial");
                Send(Key.Space);Record("space");Send();Record("space up");
                Begin();
                Record("waiting");
                Send(Key.Q);Record("candidate");
                currentTime+=.06;
                InputSystem.Update();
                Record("held");
                Send();Record("release");
                Send(Key.Q);Record("press");
                Send();Record("up");
                Send(Key.Q);Record("again");Send();Record("again up");
                var saved=input.SaveBindingOverridesAsJson();
                widget.ResetToDefault();Record("reset");
                input.LoadBindingOverridesFromJson(saved);Record("load");
                Begin();widget.ongoingRebind.Cancel();Record("cancel");
                widget.ResetToDefault();jump.ApplyBindingOverride(0,"");Record("empty");
                Send(Key.Space);Record("disabled");Send();
                widget.ResetToDefault();Record("restore");
                File.WriteAllText("Builds/input-binding-oracle.json",JsonUtility.ToJson(new Report{states=states,saved=saved}));
                Assert.IsNull(widget.ongoingRebind);
                Assert.IsNotEmpty(saved);
                Assert.AreEqual(3,performed);Assert.AreEqual(3,canceled);
                Assert.AreEqual(2,start);Assert.AreEqual(2,stop);
                Assert.AreEqual("Space",text.text);
                Assert.IsTrue(jump.enabled);
            }finally{
                if(widget.ongoingRebind!=null)widget.ongoingRebind.Cancel();
                Object.Destroy(root);input.Disable();InputSystem.RemoveDevice(key);
                Object.Destroy(reference);Object.Destroy(input);
            }
        }
    }
}
