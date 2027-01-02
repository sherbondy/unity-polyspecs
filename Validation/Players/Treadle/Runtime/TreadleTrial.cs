using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.XR.Content.Interaction;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Inputs.Readers;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Locomotion;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Movement;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Turning;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Gravity;
using UnityEngine.XR.Interaction.Toolkit.Samples.StarterAssets;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class TreadleTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[32];
    public float[] samples = new float[2048];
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
    void Note(Vector2 v) { Note(v.x); Note(v.y); }
    void Note(Vector3 v) { Note(v.x); Note(v.y); Note(v.z); }
    void Note(Quaternion v) { Note(v.x); Note(v.y); Note(v.z); Note(v.w); }
    void Note(Rect v) { Note(v.x); Note(v.y); Note(v.width); Note(v.height); }
    void End() => sections[stage++] = count;

    public Transform origin;
    public LocomotionManager controls;
    public ControllerInputActionManager left,right;
    public GameObject comfort;
    public InputActionReference[] switches;
    float distance;

    void Start()
    {
        controls.enableFly=false;
        controls.leftHandLocomotionType=LocomotionManager.LocomotionType.MoveAndStrafe;
        controls.rightHandLocomotionType=LocomotionManager.LocomotionType.TeleportAndTurn;
        controls.leftHandTurnStyle=LocomotionManager.TurnStyle.Smooth;
        controls.rightHandTurnStyle=LocomotionManager.TurnStyle.Snap;
    }

    void Update()
    {
        if (complete) return;
        var walk=controls.dynamicMoveProvider;
        var pair=controls.twoHandedGrabMoveProvider;
        var spin=controls.smoothTurnProvider;
        var snap=controls.snapTurnProvider;
        var l=pair.leftGrabMoveProvider;
        var r=pair.rightGrabMoveProvider;
        Note(origin.localPosition); Note(origin.localRotation); Note(origin.localScale);
        Note(walk.forwardSource.rotation);
        distance=Mathf.Max(distance,origin.position.magnitude);
        Note(left.smoothMotionEnabled); Note(right.smoothMotionEnabled);
        Note(left.smoothTurnEnabled); Note(right.smoothTurnEnabled);
        Note(walk.enableFly); Note(l.enableFreeYMovement); Note(r.enableFreeYMovement);
        Note(pair.enabled); Note(l.enabled); Note(r.enabled);
        Note(pair.enableScaling); Note(spin.enableTurnAround); Note(snap.enableTurnAround);
        Note(controls.gravityProvider.useGravity); Note(comfort.activeSelf);
        foreach (var binding in switches) Note(binding.action.enabled);
        Check(switches[0].action.enabled==left.smoothMotionEnabled,"Left move action ownership");
        Check(switches[1].action.enabled==right.smoothMotionEnabled,"Right move action ownership");
        Check(switches[2].action.enabled==(!left.smoothMotionEnabled&&left.smoothTurnEnabled),"Left turn action");
        Check(switches[5].action.enabled==(!right.smoothMotionEnabled&&!right.smoothTurnEnabled),"Right snap action");
        Check(pair.enabled==controls.enableGrabMovement,"Both hands must agree with the locomotion mode");
        switch(stage)
        {
            case 0:
                walk.leftHandMovementDirection=DynamicMoveProvider.MovementDirection.HeadRelative;
                walk.rightHandMovementDirection=DynamicMoveProvider.MovementDirection.HandRelative;
                walk.leftHandMoveInput.manualValue=Vector2.up;
                break;
            case 4:
                controls.rightHandLocomotionType=LocomotionManager.LocomotionType.MoveAndStrafe;
                walk.rightHandMoveInput.manualValue=new Vector2(.35f,.7f);
                break;
            case 7:
                controls.enableFly=true;
                walk.leftHandMovementDirection=DynamicMoveProvider.MovementDirection.HandRelative;
                left.transform.localRotation=Quaternion.Euler(-20,-45,0);
                walk.leftHandMoveInput.manualValue=new Vector2(-.15f,.6f);
                break;
            case 10:
                walk.leftHandMoveInput.manualValue=Vector2.zero;
                controls.leftHandLocomotionType=LocomotionManager.LocomotionType.TeleportAndTurn;
                controls.enableComfortMode=true;
                spin.leftHandTurnInput.manualValue=Vector2.right;
                break;
            case 14:
                spin.leftHandTurnInput.manualValue=Vector2.zero;
                walk.rightHandMoveInput.manualValue=Vector2.zero;
                controls.enableFly=false;
                controls.enableGrabMovement=true;
                pair.enableScaling=true;
                break;
            case 16:
                l.grabMoveInput.QueueManualState(true,1);
                r.grabMoveInput.QueueManualState(true,1);
                break;
            case 18:
                left.transform.localPosition+=new Vector3(-.12f,0,.01f);
                right.transform.localPosition+=new Vector3(.12f,0,.01f);
                break;
            case 21:
                pair.enableScaling=false;
                left.transform.localPosition+=Vector3.left*.06f;
                right.transform.localPosition+=Vector3.right*.06f;
                break;
            case 23:
                l.grabMoveInput.QueueManualState(false,0);
                r.grabMoveInput.QueueManualState(false,0);
                break;
            case 25:
                controls.enableComfortMode=false;
                controls.enableGrabMovement=false;
                controls.leftHandTurnStyle=LocomotionManager.TurnStyle.Snap;
                controls.rightHandTurnStyle=LocomotionManager.TurnStyle.Smooth;
                controls.rightHandLocomotionType=LocomotionManager.LocomotionType.TeleportAndTurn;
                spin.enableTurnAround=false;
                snap.enableTurnAround=false;
                snap.leftHandTurnInput.manualValue=Vector2.left;
                break;
            case 27:
                snap.leftHandTurnInput.manualValue=Vector2.zero;
                controls.enabled=false;
                break;
            case 28:controls.enabled=true;break;
            case 30:Check(distance>.04f,"Movement never reached the origin");break;
        }
        End();
        complete=stage==sections.Length;
    }
}
