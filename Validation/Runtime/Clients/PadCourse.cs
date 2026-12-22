using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;

// Drive all four unmodified Simple Demo scenes with one packet stream.
// Observe the player, the newly instantiated projectiles, and their first
// independent movement. Never set a gameplay field or call Fire/Move.
public abstract class PadCourse : HallTrial
{
    public Transform avatar;
    Gamepad gamepad;
    InputSettings.UpdateMode saved;
    Vector3 spawn,forward;
    int tick;
    readonly List<Rigidbody> observed=new List<Rigidbody>();
    bool checkedPath;
    Vector3 first;

#if UNITY_EDITOR
    public override void Prepare(string assets,Camera camera){
        if(!camera||camera.name!="Player")throw new InvalidOperationException("Use an Input System Simple Demo scene.");
        avatar=camera.transform;
    }
#endif
    protected void Awake(){
        try{
            saved=InputSystem.settings.updateMode;
            InputSystem.settings.updateMode=InputSettings.UpdateMode.ProcessEventsManually;
            gamepad=InputSystem.AddDevice<Gamepad>("Arcade");
            spawn=avatar.position;forward=avatar.forward;
            Check(Gamepad.current==gamepad);
            Check(Gamepad.all.IndexOf(d=>d==gamepad)>=0);
        }catch(Exception ex){Fail(ex);}
    }
    protected void Update(){
        if(complete||failure!=null)return;
        try{
            ++tick;
            var value=new GamepadState();
            if(tick>=6&&tick<22)value.leftStick=Vector2.up;
            if(tick>=18&&tick<29)value.rightStick=new Vector2(1,.25f);
            if(tick>=36&&tick<51)value.leftStick=new Vector2(-.6f,.4f);
            if(tick>=39&&tick<56)value.rightStick=new Vector2(-1,-.25f);
            if(tick>=62&&tick<74)value.leftStick=Vector2.down;
            if(tick==12||tick==13||tick==31||tick==59||tick==60)value=value.WithButton(GamepadButton.South);
            InputSystem.QueueStateEvent(gamepad,value);
            InputSystem.Update();
        }catch(Exception ex){Fail(ex);}
    }
    protected void LateUpdate(){
        if(complete||failure!=null||tick==0)return;
        try{
            var position=avatar.position;
            Check(gamepad.added);
            Add(position);Add(avatar.forward);Add(avatar.up);
            if(tick==24)Check(Vector3.Distance(spawn,position)>2f);
            if(tick==31)Check(Vector3.Angle(forward,avatar.forward)>10);
            var bodies=FindObjectsByType<Rigidbody>();
            foreach(var body in bodies){
                if(!body.name.StartsWith("SimpleProjectile")||observed.Contains(body))continue;
                observed.Add(body);
                // Fire assigns the Transform after Instantiate. Rigidbody.position
                // may still be the prefab pose until the next physics step.
                if(observed.Count==1)first=body.transform.position;
                Check(body.mass>0&&body.useGravity);
                Check(body.GetComponent<MeshRenderer>().enabled);
                Add(tick);Add(body.position);Add(body.transform.position);Add(body.transform.forward);
                Add(body.transform.localScale);Add(body.mass);
            }
            Add(observed.Count);
            if(!checkedPath&&observed.Count>0&&Vector3.Distance(observed[0].transform.position,first)>.3f){
                checkedPath=true;
                Check(Vector3.Dot(observed[0].transform.position-first,observed[0].transform.forward)>0);
            }
            if(tick==80){
                Check(observed.Count==3);
                Check(checkedPath);
                InputSystem.RemoveDevice(gamepad);
                InputSystem.settings.updateMode=saved;
                Finish();return;
            }
            if(tick%5==0)Mark();
        }catch(Exception ex){Fail(ex);}
    }
}
