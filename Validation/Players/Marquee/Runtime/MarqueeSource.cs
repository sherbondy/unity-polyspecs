#if POLYSPECS_MARQUEE_PLAYER && UNITY_STANDALONE_OSX && UNITY_6000_7_OR_NEWER && !UNITY_EDITOR
using System;
using System.Collections.Generic;
using System.Threading;
using Unity.Collections;
using UnityEngine;
using UnityEngine.XR.ARSubsystems;
using UnityEngine.XR.Management;

// The desktop-only sensor for the image trajectory in Interop/Markers.js.
// The stock AR Foundation manager consumes public subsystem changes. It owns
// trackable identity, events, object creation and changes in visibility.
public sealed class MarqueeSource : XRLoaderHelper
{
    const string Id = "PolySpecs-Marquee-Desktop";
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.BeforeSceneLoad)]
    static void Boot()
    {
        if (XRGeneralSettings.Instance && XRGeneralSettings.Instance.Manager)
            throw new InvalidOperationException("Marquee needs an isolated XR project.");
        var manager = CreateInstance<XRManagerSettings>();
        var settings = XRGeneralSettings.Instance ? XRGeneralSettings.Instance : CreateInstance<XRGeneralSettings>();
        settings.Manager = manager;
        // An in-memory test loader has no project settings asset. The
        // XR Management 6.0 player still exposes its original loader list.
#pragma warning disable CS0618
        manager.loaders.Add(CreateInstance<MarqueeSource>());
#pragma warning restore CS0618
        manager.InitializeLoaderSync();
        if (!manager.activeLoader) throw new InvalidOperationException("Image sensor did not initialize.");
    }

    public override bool Initialize()
    {
        XRImageTrackingSubsystemDescriptor.Register(new XRImageTrackingSubsystemDescriptor.Cinfo {
            id = Id, providerType = typeof(Sensor), subsystemTypeOverride = typeof(Tracker),
            supportsMovingImages = true, requiresPhysicalImageDimensions = true,
            supportsRuntimeLibraryDelegate = () => true
        });
        CreateSubsystem<XRImageTrackingSubsystemDescriptor, XRImageTrackingSubsystem>(
            new List<XRImageTrackingSubsystemDescriptor>(), Id);
        return GetLoadedSubsystem<XRImageTrackingSubsystem>() != null;
    }

    public sealed class Tracker : XRImageTrackingSubsystem { }

    sealed class References : RuntimeReferenceImageLibrary
    {
        readonly XRReferenceImageLibrary m_Source;
        public References(XRReferenceImageLibrary source) => m_Source = source;
        public override int count => m_Source ? m_Source.count : 0;
        protected override XRReferenceImage GetReferenceImageAt(int index) => m_Source[index];
    }

    public sealed class Sensor : XRImageTrackingSubsystem.Provider
    {
        RuntimeReferenceImageLibrary m_Source;
        readonly bool[] m_Seen = new bool[2], m_Visible = new bool[2];
        readonly XRTrackedImage[] m_Last = new XRTrackedImage[2];
        public override void Start() { }
        public override void Stop()
        {
            Array.Clear(m_Visible, 0, m_Visible.Length);
            Array.Clear(m_Seen, 0, m_Seen.Length);
            Array.Clear(m_Last, 0, m_Last.Length);
        }
        public override void Destroy() { Stop(); m_Source = null; }
        public override RuntimeReferenceImageLibrary imageLibrary { set => m_Source = value; }
        public override int requestedMaxNumberOfMovingImages { get; set; }
        public override int currentMaxNumberOfMovingImages => Math.Min(1, requestedMaxNumberOfMovingImages);
        public override RuntimeReferenceImageLibrary CreateRuntimeLibrary(XRReferenceImageLibrary source)
            => new References(source);
        public override Awaitable<Result<RuntimeReferenceImageLibrary>> TryCreateRuntimeLibraryAsync(
            XRReferenceImageLibrary source, CancellationToken token)
        {
            token.ThrowIfCancellationRequested();
            var completion = new AwaitableCompletionSource<Result<RuntimeReferenceImageLibrary>>();
            completion.SetResult(new Result<RuntimeReferenceImageLibrary>(new References(source)));
            return completion.Awaitable;
        }
        public override TrackableChanges<XRTrackedImage> GetChanges(XRTrackedImage initial, Allocator allocator)
        {
            var trial = UnityEngine.Object.FindFirstObjectByType<MarqueeTrial>();
            if (!trial || m_Source == null)
                return new TrackableChanges<XRTrackedImage>(0, 0, 0, allocator);
            trial.ready = true;
            int frame = trial.stage;
            var added = new List<XRTrackedImage>();
            var updated = new List<XRTrackedImage>();
            for (int i = 0; i < 2; i++)
            {
                bool detected = i == 0
                    ? frame >= 2 && frame < 6 || frame >= 9 && frame < 12 || frame >= 18 && frame < 22
                    : frame >= 6 && frame < 9 || frame >= 13 && frame < 17;
                if (!detected && !m_Visible[i]) continue;
                var pose = detected ? new Pose(new Vector3((frame - 12) / 32f, i / 4f, 1 + frame / 64f),
                    i == 0 ? Quaternion.identity : new Quaternion(0, 1, 0, 0)) : m_Last[i].pose;
                var image = m_Source[i];
                var record = new XRTrackedImage(new TrackableId(9, (ulong)i + 1), image.guid,
                    pose, image.size, detected ? TrackingState.Tracking : TrackingState.Limited,
                    IntPtr.Zero, TrackableId.invalidId);
                if (m_Seen[i]) updated.Add(record);
                else added.Add(record);
                m_Last[i] = record;
                m_Visible[i] = detected;
                m_Seen[i] = true;
            }
            var changes = new TrackableChanges<XRTrackedImage>(added.Count, updated.Count, 0, allocator, initial);
            var a = changes.added;
            var u = changes.updated;
            for (int j = 0; j < added.Count; j++) a[j] = added[j];
            for (int j = 0; j < updated.Count; j++) u[j] = updated[j];
            return changes;
        }
    }
}
#endif
