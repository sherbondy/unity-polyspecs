using System;
using UnityEngine;
using System.Collections.Generic;
using UnityEngine.XR;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class BearingTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[6];
    public float[] samples = new float[4096];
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

    readonly List<XRInputSubsystem> inputs = new List<XRInputSubsystem>();
    readonly List<XRInputSubsystemDescriptor> descriptors = new List<XRInputSubsystemDescriptor>();
    readonly List<InputDevice> devices = new List<InputDevice>();
    readonly List<Vector3> boundary = new List<Vector3>();
    XRInputSubsystem source;
    XRInputSubsystemDescriptor definition;
    InputDevice saved;
    bool valid = true;
    int changes;

    void Origin(XRInputSubsystem sender) { if (sender == source) ++changes; }
    void Edge(XRInputSubsystem sender) { valid = false; }

    bool Discover()
    {
        SubsystemManager.GetSubsystemDescriptors(descriptors);
        SubsystemManager.GetSubsystems(inputs);
        var head = InputDevices.GetDeviceAtXRNode(XRNode.Head);
        if (!head.isValid) return inputs.Count == 0 && head.subsystem == null;
        source = head.subsystem;
        if (source == null || !source.running || !inputs.Contains(source)) return false;
        definition = source.subsystemDescriptor;
        if (definition == null || !descriptors.Contains(definition) || string.IsNullOrEmpty(definition.id)) return false;
        if (definition.disablesLegacyInput || definition.Create() != source) return false;
        saved = head;
        if (!source.TryGetInputDevices(devices) || !devices.Contains(head)) return false;
        if (source.GetTrackingOriginMode() != TrackingOriginModeFlags.Device ||
            source.GetSupportedTrackingOriginModes() != TrackingOriginModeFlags.Device) return false;
        if (source.TrySetTrackingOriginMode(TrackingOriginModeFlags.Floor) ||
            !source.TrySetTrackingOriginMode(TrackingOriginModeFlags.Device)) return false;
        source.trackingOriginUpdated += Origin;
        source.boundaryChanged += Edge;
        if (source.TryGetBoundaryPoints(boundary) || boundary.Count != 0) return false;
        bool rejected = false;
        try { source.TryGetInputDevices(null); }
        catch (ArgumentNullException) { rejected = true; }
        return rejected;
    }

    void Record()
    {
        var active = XRDisplaySubsystem.activeSubsystem;
        var fallback = XRDisplaySubsystem.activeSubsystemOrStub;
        Check(active == null && fallback != null, "Display fallback");
        Note(fallback == XRDisplaySubsystem.activeSubsystemOrStub);
        Note(fallback.running);
        Note(fallback.displayRefreshRate);
        Note(fallback.fovZoomFactor);
        Note(fallback.TryGetAppGPUTimeLastFrame(out float time)); Note(time);
        Note(fallback.TryGetDroppedFrameCount(out int dropped)); Note(dropped);
        Note(fallback.TryGetFramePresentCount(out int shown)); Note(shown);
        int missing = 0;
        try { Note(fallback.TryGetDisplayRefreshRate(out float hz)); Note(hz); }
        catch (NullReferenceException) { missing |= 1; }
        try { Note(fallback.TryGetMotionToPhoton(out float lag)); Note(lag); }
        catch (NullReferenceException) { missing |= 2; }
        try { Note(fallback.TryGetCompositorGPUTimeLastFrame(out float gpu)); Note(gpu); }
        catch (NullReferenceException) { missing |= 4; }
        Note(missing);
        Note(XRSettings.isDeviceActive);
        Note(XRSettings.enabled);
        Note(XRSettings.eyeTextureResolutionScale);
        Note(XRSettings.renderViewportScale);
        Note(XRSettings.appliedRenderViewportScale);
        Note(XRSettings.occlusionMaskScale);
        Note(XRSettings.useOcclusionMesh);
        Note(XRSettings.showDeviceView);
        Note((int)XRSettings.gameViewRenderMode);
        var eyes = default(Eyes);
        Note(eyes.TryGetLeftEyePosition(out var p)); Note(p);
        Note(eyes.TryGetRightEyePosition(out p)); Note(p);
        Note(eyes.TryGetLeftEyeRotation(out var r)); Note(r);
        Note(eyes.TryGetRightEyeRotation(out r)); Note(r);
        Note(eyes.TryGetLeftEyeOpenAmount(out var open)); Note(open);
        Note(eyes.TryGetRightEyeOpenAmount(out open)); Note(open);
        Note(eyes.TryGetFixationPoint(out p)); Note(p);
        Note(eyes.Equals(default(Eyes)));
        Note(default(InputDevice).subsystem == null);
    }

    void Update()
    {
        if (complete) return;
        if (stage == 0) valid = Discover();
        if (stage == 1) {
            var fallback = XRDisplaySubsystem.activeSubsystemOrStub;
            fallback.fovZoomFactor = .6f;
            XRSettings.eyeTextureResolutionScale = .6f;
            XRSettings.renderViewportScale = .5f;
            XRSettings.occlusionMaskScale = .75f;
            XRSettings.useOcclusionMesh = true;
            XRSettings.showDeviceView = true;
            bool rejected = false;
            try { XRSettings.renderViewportScale = 1.1f; }
            catch (ArgumentOutOfRangeException) { rejected = true; }
            Check(rejected, "Viewport bounds");
            if (source != null) {
                source.trackingOriginUpdated -= Origin;
                source.boundaryChanged -= Edge;
                source.Stop();
                valid &= !source.running && !saved.isValid && !source.TryRecenter();
            }
        }
        if (stage == 2 && source != null) {
            source.Start();
            valid &= saved.isValid && source.TryGetInputDevices(devices) && devices.Contains(saved);
        }
        if (stage == 3 && source != null) {
            source.Destroy();
            SubsystemManager.GetSubsystems(inputs);
            valid &= !saved.isValid && !inputs.Contains(source);
        }
        if (stage == 4 && definition != null) {
            var next = definition.Create();
            next.Start();
            var head = InputDevices.GetDeviceAtXRNode(XRNode.Head);
            valid &= head.subsystem == next && head.isValid && !saved.isValid && !head.Equals(saved);
        }
        Record();
        Check(valid && changes == 0, "Integrated provider lifecycle");
        if (stage == 5) complete = true;
        End();
    }
}
