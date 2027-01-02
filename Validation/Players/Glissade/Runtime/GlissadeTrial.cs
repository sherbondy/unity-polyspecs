using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.XR.Hands;
using UnityEngine.InputSystem.XR;
using InputDeviceCharacteristics = UnityEngine.XR.InputDeviceCharacteristics;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class GlissadeTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[6];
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

    void Snapshot(MetaAimHand hand)
    {
        Note((int)hand.handedness);
        Note(hand.added);
        Note(hand.isTracked.isPressed);
        Note(hand.trackingState.ReadValue());
        Note(hand.devicePosition.ReadValue());
        Note(hand.deviceRotation.ReadValue());
        Note(hand.aimFlags.ReadValue());
        Note(hand.pinchStrengthIndex.ReadValue());
        Note(hand.pinchStrengthMiddle.ReadValue());
        Note(hand.pinchStrengthRing.ReadValue());
        Note(hand.pinchStrengthLittle.ReadValue());
        Note(hand.indexPressed.isPressed);
        Note(hand.middlePressed.isPressed);
        Note(hand.ringPressed.isPressed);
        Note(hand.littlePressed.isPressed);
        Note(hand.indexPressed.wasPressedThisFrame);
        Note(hand.middlePressed.wasReleasedThisFrame);
        Note(hand.ringPressed.ReadValueFromPreviousFrame());
        Note(hand.devicePosition.ReadValueFromPreviousFrame());
    }

    void Start()
    {
        var oldLeft = MetaAimHand.left;
        var oldRight = MetaAimHand.right;
        var settings = InputSystem.settings;
        var mode = settings.updateMode;
        settings.updateMode = InputSettings.UpdateMode.ProcessEventsManually;
        MetaAimHand left = null, right = null;
        try
        {
            left = MetaAimHand.CreateHand(InputDeviceCharacteristics.Left);
            right = MetaAimHand.CreateHand(InputDeviceCharacteristics.Right);
            Check(left != null && right != null && left != right, "Create both devices");
            MetaAimHand.left = left;
            MetaAimHand.right = right;
            Note(MetaAimHand.left == left);
            Note(MetaAimHand.right == right);
            Note(InputSystem.GetDevice<MetaAimHand>(CommonUsages.LeftHand) == left);
            Note(InputSystem.GetDevice<MetaAimHand>(CommonUsages.RightHand) == right);
            Note(InputControlPath.Matches("<MetaAimHand>{LeftHand}/middlePressed", left.middlePressed));
            Note(InputControlPath.Matches("<MetaAimHand>{RightHand}/littlePressed", right.littlePressed));
            Note(InputControlPath.Matches("<MetaAimHand>{RightHand}/indexPressed", left.indexPressed));
            var description = left.description;
            var descriptor = XRDeviceDescriptor.FromJson(description.capabilities);
            Note((int)descriptor.characteristics);
            Note(descriptor.inputFeatures.Count);
            foreach (var feature in descriptor.inputFeatures)
            {
                Note((int)feature.featureType);
                Note(feature.name.Length);
            }
            Check(left.handedness == Handedness.Left && right.handedness == Handedness.Right, "Left and right");
            End();

            var tracked = MetaAimFlags.Valid | MetaAimFlags.Computed;
            var p = new Pose(new Vector3(-.25f, .125f, .375f), Quaternion.identity);
            var q = new Pose(new Vector3(.375f, .1875f, .625f), new Quaternion(0, 0, 1, 0));
            left.UpdateHand(true, tracked | MetaAimFlags.MiddlePinching, p, .8f, .9f, .25f, .625f);
            right.UpdateHand(true, tracked | MetaAimFlags.RingPinching | MetaAimFlags.LittlePinching,
                q, .125f, .375f, .8125f, 1);
            Note(right.ringPressed.isPressed);
            InputSystem.Update();
            Snapshot(left);
            Snapshot(right);
            Check(left.middlePressed.isPressed && !left.indexPressed.isPressed, "Strict pressure threshold");
            End();

            right.UpdateHand(true, tracked | MetaAimFlags.IndexPinching, p, 1, .2f, .25f, .5f);
            left.UpdateHand(true, tracked | MetaAimFlags.RingPinching, q, .7f, 0, .875f, .1f);
            Snapshot(right);
            InputSystem.Update();
            Snapshot(left);
            Snapshot(right);
            Check(right.indexPressed.wasPressedThisFrame && left.middlePressed.wasReleasedThisFrame, "Button transitions");
            End();

            right.UpdateHand(false, 0, Pose.identity, 0, 0, 0, 0);
            InputSystem.Update();
            Snapshot(left);
            Snapshot(right);
            Check(left.isTracked.isPressed && !right.isTracked.isPressed, "Loss affects one device");
            End();

            right.UpdateHand(true, tracked | MetaAimFlags.DominantHand | MetaAimFlags.SystemGesture, q,
                .8125f, .8f, .625f, 0);
            InputSystem.Update();
            Snapshot(right);
            Note(right.indexPressed.wasPressedThisFrame);
            Note(right.indexPressed.ReadValueFromPreviousFrame());
            Check(right.isTracked.isPressed, "Reacquired");
            End();
        }
        finally
        {
            MetaAimHand.left = oldLeft;
            MetaAimHand.right = oldRight;
            if (left != null) InputSystem.RemoveDevice(left);
            if (right != null) InputSystem.RemoveDevice(right);
            settings.updateMode = mode;
        }
        Note(!left.added && !right.added);
        Note(oldLeft == MetaAimHand.left);
        Note(oldRight == MetaAimHand.right);
        End();
        complete = true;
    }
}
