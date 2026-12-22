using System;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.UI;

// Unity's In-Game Hints sample. The authored player has a ten-metre
// pickup ray. Walk to a cube and aim down with the gamepad. The original
// game handles focus, material override, pickup, release and help text.
[DefaultExecutionOrder(-30000)]
public sealed class ReachTrial : HallTrial
{
    public Transform player;
    public Rigidbody cube;
    public Text hint;
#if UNITY_EDITOR
    public override void Prepare(string assets,Camera camera){
        player=camera.transform;
        cube=GameObject.Find("Cube (20)").GetComponent<Rigidbody>();
        hint=GameObject.Find("HelpText").GetComponent<Text>();
    }
#endif
    Gamepad pad;
    int tick;
    InputSettings.UpdateMode mode;
    Vector3 atThrow;
    void Awake(){
        try{
            mode=InputSystem.settings.updateMode;
            InputSystem.settings.updateMode=InputSettings.UpdateMode.ProcessEventsManually;
            pad=InputSystem.AddDevice<Gamepad>("Arcade");
            Check(pad.added);
        }catch(Exception error){Fail(error);}
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            tick++;
            var state=new GamepadState();
            if(tick>=6&&tick<47)state.leftStick=Vector2.right;
            if(tick>=47&&tick<123)state.leftStick=Vector2.up;
            if(tick>=54&&tick<103)state.rightStick=Vector2.down;
            if(tick==128||tick==143)state=state.WithButton(GamepadButton.South);
            if(tick>=131&&tick<138)state.leftStick=Vector2.left;
            InputSystem.QueueStateEvent(pad,state);
            InputSystem.Update();
        }catch(Exception error){Fail(error);}
    }
    void TextState(){
        var text=hint.text;
        Check(!string.IsNullOrEmpty(text));
        Add(text.Length);
        for(int i=0;i<text.Length;i++)Add(text[i]);
    }
    void LateUpdate(){
        if(complete||failure!=null||tick==0)return;
        try{
            if(tick%8==0){
                Add(tick);Add(player.position);Add(player.forward);
                Add(cube.isKinematic);Add(cube.transform.parent==player);
            }
            if(tick>=123){
                Add(cube.position);Add(cube.transform.position);
                Add(cube.linearVelocity);Add(cube.angularVelocity);
            }
            if(tick==4||tick==124||tick==129||tick==139||tick==143||tick==156){
                TextState();
                if(Physics.Raycast(player.position,player.forward,out var hit,10)){
                    Add(true);Add(hit.collider.gameObject.isStatic);
                    Add(hit.transform==cube.transform);Add(hit.distance);Add(hit.point);
                }else Add(false);
                if(tick==4){
                    Check(!cube.isKinematic);
                    Check(Vector3.Distance(cube.position,player.position)>12);
                }
                if(tick==124){
                    Check(hint.text.Contains("pick object up"));
                    var block=new MaterialPropertyBlock();
                    cube.GetComponent<Renderer>().GetPropertyBlock(block);
                    Check(!block.isEmpty);
                    Add(block.GetColor("_Color"));
                    Check(cube.transform.parent==null);
                }
                if(tick==129||tick==139){
                    Check(hint.text.Contains("throw object")&&hint.text.Contains("drop object"));
                    Check(cube.transform.parent==player&&cube.isKinematic);
                    Check(Vector3.Distance(cube.transform.localPosition,Vector3.forward*3)<.001f);
                    Add(cube.transform.position);Add(cube.transform.localPosition);
                    atThrow=cube.transform.position;
                }
                if(tick>=143)Check(cube.transform.parent==null&&!cube.isKinematic);
                if(tick==156){
                    Check(Vector3.Dot(cube.position-atThrow,player.forward)>1);
                    InputSystem.RemoveDevice(pad);
                    InputSystem.settings.updateMode=mode;
                    Finish();return;
                }
                Mark();
            }
        }catch(Exception error){Fail(error);}
    }
}
