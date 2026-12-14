using System;
using System.IO;
using System.Collections.Generic;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using Object=UnityEngine.Object;

namespace PolySpecs.Checks
{
    public sealed class PlayerRouteChecks : InputTestFixture
    {
        [Serializable] class Frame
        {
            public int command;
            public string key;
            public string root,child,selected;
            public bool input,device;
        }
        [Serializable] class Route { public List<Frame> frames=new List<Frame>(); }
        [Serializable] class Report { public List<Route> modes=new List<Route>(); }
        [Test] public void ComparePlayerInputReceiversAndMapActivation()
        {
            InputSystem.actions?.Disable();
            var keyboard=InputSystem.AddDevice<Keyboard>();
            var report=new Report();
            try{
                // Isolate users. Unity normally pairs a keyboard with only one user.
                for(int i=0;i<4;i++){
                    var route=new Route();report.modes.Add(route);
                    var p=PlayerRouteProbe.Create(i);
                    var asset=p.player.actions;
                    try{
                        void Event(Key key=Key.None,int command=0){
                            currentTime+=.03;
                            InputSystem.QueueStateEvent(keyboard,key==Key.None?new KeyboardState():new KeyboardState(key));
                            InputSystem.Update();
                            p.command=command;
                            p.Step();
                            route.frames.Add(new Frame{key=key==Key.None?"":key.ToString().ToLowerInvariant(),command=command,
                                root=p.calls,child=p.child.calls,selected=p.selected,input=p.input,device=p.device});
                        }
                        Event();Event(Key.D);Event(Key.W);Event();Event(Key.Space);Event();Event(Key.R);Event();
                        Event(Key.D);Event(Key.D,1);Event();Event(Key.Space);Event();Event(Key.Enter);Event();
                        Event(command:2);Event(Key.Enter);Event();Event(command:3);Event(Key.Enter);Event();
                        Event(command:4);Event(Key.W);Event();Event(command:5);Event(Key.Space);Event();Event(command:6);
                        Event(Key.Space);Event();
                    }finally{
                        Object.DestroyImmediate(p.gameObject);
                        Object.DestroyImmediate(asset);
                    }
                }
                Directory.CreateDirectory("Builds/Tests");
                File.WriteAllText("Builds/Tests/routes-reference.json",JsonUtility.ToJson(report));
                for(int i=0;i<4;i++){
                    var frames=report.modes[i].frames;
                    Assert.IsTrue(frames[0].device);
                    Assert.AreEqual("Chart",frames[9].selected);
                    Assert.IsFalse(frames[15].input);
                    Assert.AreEqual("Flight",frames[21].selected);
                    var final=frames[frames.Count-1];
                    Assert.IsTrue(final.root.Contains("T"));
                    Assert.IsTrue(final.root.Contains("R"));
                    Assert.IsTrue(final.root.Contains("H"));
                    Assert.AreEqual(i==1?final.root:"",final.child);
                }
            }finally{InputSystem.RemoveDevice(keyboard);}
        }
    }
}
