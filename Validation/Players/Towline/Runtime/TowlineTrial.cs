using System;
using UnityEngine;
using Unity.XR.CoreUtils;
using UnityEngine.XR.Interaction.Toolkit.Inputs.Readers;
using UnityEngine.XR.Interaction.Toolkit.Locomotion;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Movement;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Teleportation;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Turning;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Gravity;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Climbing;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Jump;

// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class TowlineTrial : MonoBehaviour
{
    public XRBodyTransformer motor;
    public LocomotionMediator mediator;
    public GravityProvider gravity;
    public JumpProvider jump;
    public ClimbProvider climb;
    public ClimbInteractable rung;
    public TwoHandedGrabMoveProvider pair;
    public GrabMoveProvider left,right;
    public XRRayInteractor first,second;
    public CharacterController controller;
    int tick,anchors,before,after,takeoffs,landings;
    float high;
    Transform rig;
    Vector3 entry;
    bool seenGround;

    public int count, stage, checks;
    public int[] sections = new int[14];
    public float[] samples = new float[8192];
    public string failure;
    public bool complete;

    void Check(bool success, string reason)
    {
        checks++;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Note(float x)
    {
        if (!float.IsFinite(x)) failure = "Nonfinite measurement";
        samples[count++] = x;
    }

    void Note(bool b) => Note(b ? 1f : 0f);
    void Note(Vector3 p) { Note(p.x); Note(p.y); Note(p.z); }
    void Note(Quaternion q) { Note(q.x); Note(q.y); Note(q.z); Note(q.w); }
    void End() => sections[stage++] = count;

    void Start()
    {
        rig=motor.xrOrigin.Origin.transform;
        motor.beforeApplyTransformations+=b=>before++;
        motor.afterApplyTransformations+=e=>after++;
        climb.climbAnchorUpdated+=c=>anchors++;
        gravity.onGroundedChanged.AddListener(grounded=>{
            if(grounded)landings++;
            else takeoffs++;
        });
        Check(left.controllerTransform!=right.controllerTransform,"Separate controllers");
        Check(!gravity.useGravity&&pair.enabled,"Initial settings");
        left.grabMoveInput.QueueManualState(true,1);
    }

    void Record()
    {
        Note(rig.position); Note(rig.rotation); Note(rig.localScale);
        Note(left.controllerTransform.position); Note(right.controllerTransform.position);
        Note(left.IsGrabbing()); Note(right.IsGrabbing()); Note(left.canMove); Note(right.canMove);
        Note((int)left.locomotionState); Note((int)pair.locomotionState);
        Note((int)climb.locomotionState); Note((int)jump.locomotionState); Note((int)gravity.locomotionState);
        Note(anchors); Note(climb.climbAnchorInteractable==rung);
        Note(climb.climbAnchorInteractor==first); Note(climb.climbAnchorInteractor==second);
        Note(jump.CanJump()); Note(jump.isJumping); Note(jump.IsPausingGravity());
        Note(gravity.isGrounded); Note(gravity.IsGravityBlocked());
        Note(takeoffs); Note(landings); Note(before); Note(after);
        Note(controller.center); Note(controller.height); Note((int)controller.collisionFlags);
        Check(before==after,"Pending movement callbacks");
    }

    void LateUpdate()
    {
        if(complete||!string.IsNullOrEmpty(failure))return;
        tick++;
        Record();
        switch(stage)
        {
            case 0:
                if(tick<2)return;
                Check(left.IsGrabbing()&&!right.IsGrabbing(),"Grab input");
                entry=rig.position;
                break;
            case 1:
                if(tick<=6){left.controllerTransform.localPosition+=new Vector3(.02f,-.01f,.025f);return;}
                Check(Vector3.Distance(entry,rig.position)>.12f,"One hand moves the rig");
                right.grabMoveInput.QueueManualState(true,1);
                break;
            case 2:
                Check(left.IsGrabbing()&&right.IsGrabbing(),"Pinch with two hands");
                Check(!left.canMove&&!right.canMove,"Shared control");
                break;
            case 3:
                if(tick<=12){
                    left.controllerTransform.localPosition+=new Vector3(.002f,-.003f,.006f);
                    right.controllerTransform.localPosition+=new Vector3(.012f,-.003f,-.006f);
                    return;
                }
                Check(Mathf.Abs(Quaternion.Dot(rig.rotation,Quaternion.identity))<.998f,"Two-hand rotation");
                Check(Mathf.Abs(rig.localScale.x-1)>.05f,"Two-hand scale");
                break;
            case 4:
                left.controllerTransform.localPosition=new Vector3(-1,1.35f,.2f);
                right.controllerTransform.localPosition=new Vector3(1,1.35f,.2f);
                break;
            case 5:
                Check(Mathf.Abs(rig.localScale.x-pair.minimumScale)<.0002f,"Minimum scale");
                left.controllerTransform.localPosition=new Vector3(-.04f,1.35f,.2f);
                right.controllerTransform.localPosition=new Vector3(.04f,1.35f,.2f);
                break;
            case 6:
                Check(Mathf.Abs(rig.localScale.x-pair.maximumScale)<.0002f,"Maximum scale");
                left.grabMoveInput.QueueManualState(false,0);
                right.grabMoveInput.QueueManualState(false,0);
                break;
            case 7:
                if(tick<3)return;
                Check(!pair.isLocomotionActive&&left.canMove&&right.canMove,"Two-hand release");
                rig.localScale=Vector3.one;
                rig.rotation=Quaternion.identity;
                rig.position=Vector3.zero;
                entry=rig.position;
                climb.StartClimbGrab(rung,first);
                break;
            case 8:
                if(tick<=8){first.transform.localPosition+=new Vector3(.02f,-.035f,.015f);return;}
                Check(climb.climbAnchorInteractor==first&&climb.climbAnchorInteractable==rung,"First grip");
                Check(Mathf.Abs(rig.position.x-entry.x)<.001f&&Mathf.Abs(rig.position.z-entry.z)<.001f&&rig.position.y-entry.y>.2f,"Climb axis mask");
                climb.StartClimbGrab(rung,second);
                entry=rig.position;
                break;
            case 9:
                if(tick<=6){second.transform.localPosition+=Vector3.down*.045f;return;}
                Check(climb.climbAnchorInteractor==second&&rig.position.y-entry.y>.2f,"Second grip");
                climb.FinishClimbGrab(second);
                break;
            case 10:
                Check(climb.climbAnchorInteractor==first,"Return to first grip");
                climb.FinishClimbGrab(first);
                break;
            case 11:
                if(tick<3)return;
                Check(!climb.isLocomotionActive&&anchors>=3,"Release climb");
                motor.enabled=false;
                motor.useCharacterControllerIfExists=true;
                motor.enabled=true;
                gravity.useGravity=true;
                gravity.ResetFallForce();
                break;
            case 12:
                seenGround|=gravity.isGrounded;
                if(tick<27)return;
                Check(seenGround&&gravity.isGrounded&&jump.CanJump()&&rig.position.y<.05f,"Land on the ground");
                jump.jumpInput.QueueManualState(true,1);
                entry=rig.position;
                break;
            case 13:
                high=Mathf.Max(high,rig.position.y-entry.y);
                if(tick==3)jump.jumpInput.QueueManualState(false,0);
                if(tick<52)return;
                Check(high>.5f&&gravity.isGrounded&&takeoffs>0&&landings>=2&&Mathf.Abs(rig.position.y-entry.y)<.05f,"Jump and land");
                Check(!jump.isJumping&&jump.CanJump(),"Jump reset");
                Note(high);
                complete=true;
                break;
        }
        End();
        tick=0;
    }
}
