using System;
using UnityEngine;
using Unity.XR.CoreUtils;
using UnityEngine.XR.Interaction.Toolkit.Inputs.Readers;
using UnityEngine.XR.Interaction.Toolkit.Locomotion;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Movement;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Teleportation;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Turning;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Gravity;

// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class MooringTrial : MonoBehaviour
{
    public XRBodyTransformer motor;
    public LocomotionMediator mediator;
    public TeleportationProvider travel;
    public SnapTurnProvider snap;
    public ContinuousTurnProvider turn;
    public ContinuousMoveProvider walk;
    public CharacterController controller;
    public GravityProvider weight;

    int before,after,ordered,applied,prepared,started,finished,enter,exit;
    int wait;
    bool insert;
    XRMovableBody body;
    ApplyBodyTransformationsEventArgs observed;
    IXRBodyPositionEvaluator normal;
    IConstrainedXRBodyManipulator initial;
    MooringDrive drive;
    Slide slide;
    readonly Vector3 point = new Vector3(1.75f,.2f,-1.25f);

    // Non-Unity classes exercise package interfaces and ordinary virtual
    // calls without registering an adapter for the application.
    sealed class Align : IXRBodyPositionEvaluator
    {
        public Vector3 GetBodyGroundLocalPosition(XROrigin origin)
        {
            var p=origin.CameraInOriginSpacePos;
            return new Vector3(p.x*.5f,.125f,p.z-.2f);
        }
    }

    sealed class Slide : IConstrainedXRBodyManipulator
    {
        public XRMovableBody linkedBody { get; private set; }
        public CollisionFlags lastCollisionFlags { get; private set; }
        public bool isGrounded => linkedBody!=null;
        public int linked, released, moves;
        public void OnLinkedToBody(XRMovableBody b) { linkedBody=b; linked++; }
        public void OnUnlinkedFromBody() { linkedBody=null; released++; }
        public CollisionFlags MoveBody(Vector3 motion)
        {
            moves++;
            linkedBody.originTransform.position+=new Vector3(motion.x,0,motion.z);
            return lastCollisionFlags=CollisionFlags.Below;
        }
    }

    sealed class Mark : IXRBodyTransformation
    {
        public MooringTrial trial;
        public int digit;
        public void Apply(XRMovableBody target)
        {
            trial.body=target;
            trial.ordered=trial.ordered*10+digit;
            trial.applied++;
        }
    }
    public int count, stage, checks;
    public int[] sections = new int[18];
    public float[] samples = new float[3072];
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

    Mark Stamp(int digit) => new Mark{trial=this,digit=digit};
    void Begin(XRBodyTransformer b)
    {
        before++;
        Check(b==motor&&before==after+1,"Before event sender or pairing");
        if(insert){ insert=false; b.QueueTransformation(Stamp(1),-10); }
    }
    void Done(ApplyBodyTransformationsEventArgs e)
    {
        after++;
        Check(e.bodyTransformer==motor&&before==after,"After event sender or pairing");
        Check(observed==null||ReferenceEquals(e,observed),"Transformer event args lifetime");
        observed=e;
    }

    void Start()
    {
        motor.beforeApplyTransformations+=Begin;
        motor.afterApplyTransformations+=Done;
        normal=motor.bodyPositionEvaluator;
        initial=motor.constrainedBodyManipulator;
        Check(normal!=null&&initial is CharacterControllerBodyManipulator,"Default evaluation and constraint");
        Check(mediator.bodyTransformer==motor&&motor.xrOrigin==mediator.xrOrigin,"Mediator binding");
        drive=mediator.gameObject.AddComponent<MooringDrive>();
        drive.mediator=mediator;
        drive.transformationPriority=5;
        drive.locomotionStateChanged+=(provider,state)=>{if(state==LocomotionState.Preparing)prepared++;};
        drive.locomotionStarted+=provider=>started++;
        drive.locomotionEnded+=provider=>finished++;
        drive.beforeStepLocomotion+=provider=>enter++;
        drive.afterStepLocomotion+=provider=>exit++;
        insert=true;
        motor.QueueTransformation(Stamp(4),7);
        motor.QueueTransformation(Stamp(2),0);
        motor.QueueTransformation(Stamp(3),0);
        motor.QueueTransformation(new DelegateXRBodyTransformation(b=>{
            Check(ReferenceEquals(b,body),"Body identity");
            ordered=ordered*10+5;
        }),int.MaxValue);
    }

    void Record()
    {
        var root=motor.xrOrigin.Origin.transform;
        Note(root.position); Note(root.rotation); Note(root.localScale);
        Note(motor.xrOrigin.CameraInOriginSpacePos);
        Note(motor.bodyPositionEvaluator.GetBodyGroundLocalPosition(motor.xrOrigin));
        Note(motor.bodyPositionEvaluator.GetBodyGroundWorldPosition(motor.xrOrigin));
        Note(controller.height); Note(controller.center);
        Note((int)controller.collisionFlags);
        Note((int)drive.locomotionState); Note((int)travel.locomotionState);
        Note((int)walk.locomotionState); Note((int)turn.locomotionState); Note((int)snap.locomotionState);
        Note(before); Note(after); Note(ordered); Note(applied);
        Note(prepared); Note(started); Note(finished); Note(enter); Note(exit);
        Check(before==after,"Unbalanced transformer events");
    }

    void LateUpdate()
    {
        if(complete||!string.IsNullOrEmpty(failure))return;
        if(++wait>90){failure="Stage took too long";return;}
        var space=motor.xrOrigin;
        var root=space.Origin.transform;
        Record();
        switch(stage)
        {
            case 0:
                Check(ordered==12345&&applied==4,"Stable ordered queue including nested enqueue");
                Check(body.xrOrigin==space&&body.originTransform==root,"Movable body placement");
                Check(body.constrainedManipulator==initial&&initial.linkedBody==body,"Controller linked");
                motor.QueueTransformation(new XRBodyGroundPosition{targetPosition=point});
                break;
            case 1:
                Check(Vector3.Distance(body.GetBodyGroundWorldPosition(),point)<.0002f,"World ground position");
                motor.QueueTransformation(new XRBodyYawRotation{angleDelta=33.5f});
                motor.QueueTransformation(new XRBodyScale{uniformScale=1.25f});
                break;
            case 2:
                Check(Vector3.Distance(body.GetBodyGroundWorldPosition(),point)<.0002f&&root.localScale.x==1.25f,"Yaw and scale pivot");
                motor.QueueTransformation(new XROriginUpAlignment{targetUp=new Vector3(.1f,1,.2f).normalized});
                motor.QueueTransformation(new XRCameraForwardXZAlignment{targetDirection=Vector3.right});
                break;
            case 3:
                Check(Vector3.Dot(root.up,new Vector3(.1f,1,.2f).normalized)>.999f,"Tilted floor normal");
                motor.QueueTransformation(new XROriginUpAlignment{targetUp=Vector3.up});
                motor.QueueTransformation(new XRBodyScale{uniformScale=1});
                motor.QueueTransformation(new XRCameraForwardXZAlignment{targetDirection=Vector3.forward});
                motor.QueueTransformation(new XROriginMovement{motion=Vector3.right*.3f});
                break;
            case 4:
                Check(Mathf.Abs(controller.height-space.CameraInOriginSpaceHeight)<.0002f,"Character height follows the camera");
                motor.bodyPositionEvaluator=new Align();
                slide=new Slide();
                motor.constrainedBodyManipulator=slide;
                motor.QueueTransformation(Stamp(6),-1);
                motor.QueueTransformation(new XROriginMovement{motion=new Vector3(.18f,.3f,-.5f)});
                motor.QueueTransformation(new XROriginMovement{motion=Vector3.up*.075f,forceUnconstrained=true});
                break;
            case 5:
                Check(slide.moves==1&&slide.lastCollisionFlags==CollisionFlags.Below&&slide.isGrounded,"Constrained and direct movement");
                Check(slide.linked==1&&slide.linkedBody==body&&body.bodyPositionEvaluator is Align,"Replacement callbacks");
                var other=new XRMovableBody(space,normal);
                other.LinkConstrainedManipulator(slide);
                Check(slide.linkedBody==other&&body.constrainedManipulator==null,"Transfer between bodies");
                other.UnlinkConstrainedManipulator();
                Check(slide.linked==2&&slide.released==2,"Release count");
                motor.constrainedBodyManipulator=null;
                motor.bodyPositionEvaluator=normal;
                motor.constrainedBodyManipulator=initial;
                Check(drive.Begin()&&drive.isLocomotionActive,"Provider preparation");
                break;
            case 6:
                Check(prepared==1&&started==0&&drive.locomotionState==LocomotionState.Preparing,"Provider start gated");
                drive.allow=true;
                break;
            case 7:
                Check(started==1&&mediator.GetProviderLocomotionState(drive)==LocomotionState.Moving,"Mediator moving");
                ordered=0;
                Check(drive.Post(Stamp(2))&&drive.First(Stamp(1)),"Both provider overloads");
                break;
            case 8:
                Check(ordered==12&&enter==1&&exit==1,"Provider step order");
                Check(drive.Post(Stamp(3))&&drive.Stop()&&finished==0,"Deferred end");
                break;
            case 9:
                Check(ordered==123&&finished==1&&enter==2&&exit==2,"Provider end after application");
                travel.delayTime=0;
                Check(travel.QueueTeleportRequest(new TeleportRequest{destinationPosition=point,destinationRotation=Quaternion.Euler(0,40,0),matchOrientation=MatchOrientation.TargetUpAndForward}),"Teleport request");
                break;
            case 10:
                Check(Vector3.Distance(normal.GetBodyGroundWorldPosition(space),point)<.0002f,"Teleport destination");
                Check(Vector3.Dot(root.forward,Quaternion.Euler(0,40,0)*Vector3.forward)>.999f,"Teleport forward");
                snap.enabled=true;
                snap.rightHandTurnInput.manualValue=Vector2.right;
                break;
            case 11:
                Check(Vector3.Dot(root.forward,Quaternion.Euler(0,102,0)*Vector3.forward)>.999f,"Snap turn");
                snap.rightHandTurnInput.manualValue=Vector2.zero;
                turn.enabled=true;
                turn.leftHandTurnInput.manualValue=Vector2.left;
                break;
            case 12:
                if(wait<12)return;
                turn.leftHandTurnInput.manualValue=Vector2.zero;
                Check(Vector3.Dot(root.forward,Quaternion.Euler(0,78,0)*Vector3.forward)>.999f,"Continuous turn");
                walk.enabled=true;
                walk.rightHandMoveInput.manualValue=new Vector2(.35f,.7f);
                break;
            case 13:
                if(wait<20)return;
                Check(Vector3.Distance(normal.GetBodyGroundWorldPosition(space),point)>.6f,"Walking advanced the rig");
                walk.rightHandMoveInput.manualValue=Vector2.zero;
                break;
            case 14:
                if(wait<3)return;
                Check(!walk.isLocomotionActive&&!turn.isLocomotionActive&&!snap.isLocomotionActive,"Input release");
                motor.enabled=false;
                motor.QueueTransformation(Stamp(4));
                break;
            case 15:
                Check(ordered==123&&initial.linkedBody==null,"Disabled body stops and releases");
                motor.enabled=true;
                break;
            case 16:
                Check(ordered==1234&&body.constrainedManipulator!=null,"Resume pending work");
                motor.beforeApplyTransformations-=Begin;
                motor.afterApplyTransformations-=Done;
                motor.QueueTransformation(Stamp(5));
                break;
            case 17:
                Check(ordered==12345&&enter==exit,"Delegate removal and final ordering");
                complete=true;
                break;
        }
        End();
        wait=0;
    }
}

public sealed class MooringDrive : LocomotionProvider
{
    public bool allow;
    public override bool canStartMoving => allow;
    public bool Begin() => TryPrepareLocomotion();
    public bool Post(IXRBodyTransformation op) => TryQueueTransformation(op);
    public bool First(IXRBodyTransformation op) => TryQueueTransformation(op,-1);
    public bool Stop() => TryEndLocomotion();
}
