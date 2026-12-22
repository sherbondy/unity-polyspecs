using System;
using Unity.U2D.Physics;
using UnityEngine;
var w=PhysicsWorld.Create(new PhysicsWorldDefinition(false){simulationType=PhysicsWorld.SimulationType.Script});
try{
    w.drawTarget=PhysicsWorld.DrawTarget.GameView;
    w.drawOptions=PhysicsWorld.DrawOptions.AllCustom;
    w.drawFillOptions=PhysicsWorld.DrawFillOptions.All;
    w.drawThickness=1.5f;w.drawFillAlpha=.2f;w.autoClearCustom=false;
    w.DrawCircle(Vector2.zero,1,Color.cyan);
    var info=new {w.drawThickness,w.drawFillAlpha,flags=(int)w.drawFillOptions,w.autoClearCustom};
    w.ClearDraw();
    return info;
}finally{w.Destroy();}
