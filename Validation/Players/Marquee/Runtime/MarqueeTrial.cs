using System;
using UnityEngine;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;
using Unity.XR.CoreUtils.Collections;
using UnityEngine.Animations;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class MarqueeTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[24];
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

    public bool ready;
    public ARTrackedImageManager manager;
    public XRReferenceImageLibrary library;
    public ImageTrackingObjectManager game;
    int entered, moved, left;
    TrackableId first, second;
    void OnEnable() => manager.trackablesChanged.AddListener(Changed);
    void OnDisable() => manager.trackablesChanged.RemoveListener(Changed);
    void Changed(ARTrackablesChangedEventArgs<ARTrackedImage> changes)
    {
        entered += changes.added.Count;
        moved += changes.updated.Count;
        left += changes.removed.Count;
    }

    void ReferenceData()
    {
        var lib = manager.referenceLibrary;
        Check(library.count == 2 && lib != null && lib.count == 2, "Reference count");
        Check(library == game.ImageLibrary && game.ImageManager == manager, "Shared library");
        Check(library[0].texture && !library[1].texture, "Texture retention");
        Note((int)library.movingImageType);
        Note(library.dataStore.Count);
        int i = 0;
        foreach (var row in library)
        {
            Check(row == lib[i] && row.specifySize && row.textureGuid != Guid.Empty, "Player image identity");
            Note(library.indexOf(row)); Note(row.name.Length); Note(row.width); Note(row.height);
            Note((int)row.movingImageType);
            var modified = new XRReferenceImageBuilder().FromReferenceImage(row).WithName("Test").Build();
            Check(modified == row && modified.name != row.name, "Image value copy");
            i++;
        }
        Check(i == 2, "Library iteration");
        var span = new ReadOnlyStructSpan<XRReferenceImage>(new[] {library[1], library[0]});
        var subset = XRReferenceImageLibrary.Create(span, MovingImageType.Static);
        Check(subset.count == 2 && subset.indexOf(library[1]) == 0 && subset[1] == library[0], "Runtime asset");
        Note(subset.count); Note((int)subset.movingImageType);
        var data = new XRTrackedImageBuilder().WithSourceImageId(library[0].guid)
            .WithTrackableId(new TrackableId(9, 8)).WithSize(library[0].size)
            .WithPose(new Pose(Vector3.up, Quaternion.identity)).WithTrackingState(TrackingState.Tracking).Build();
        Check(data.sourceImageId == library[0].guid && data.trackingState == TrackingState.Tracking, "XR image builder");
        Note(data.size); Note(data.pose.position); Note(data.parentId == TrackableId.invalidId);
    }

    void View(GameObject obj)
    {
        Note(obj != null);
        Note(obj && obj.GetComponent<NumberManager>().numberObject.activeSelf);
        Note(obj ? obj.transform.position : Vector3.zero);
        Note(obj ? obj.transform.forward : Vector3.zero);
        Note(obj ? obj.GetComponentInChildren<AimConstraint>(true).sourceCount : -1);
    }

    void LateUpdate()
    {
        if (complete || !ready || !string.IsNullOrEmpty(failure)) return;
        if (stage == 0) ReferenceData();
        Note(entered); Note(moved); Note(left);
        Note(game.NumberOfTrackedImages());
        Note(manager.trackables.count);
        Note(manager.descriptor.requiresPhysicalImageDimensions);
        foreach (var t in manager.trackables)
        {
            bool one = t.referenceImage == library[0];
            Check(one || t.referenceImage == library[1], "Unknown marker");
            if (one && first == TrackableId.invalidId) first = t.trackableId;
            if (!one && second == TrackableId.invalidId) second = t.trackableId;
            Check((one ? first : second) == t.trackableId, "Lost identity");
            Note(one); Note((int)t.trackingState); Note(t.size); Note(t.extents);
            Note(t.transform.position); Note(t.transform.forward);
        }
        View(game.spawnedOnePrefab); View(game.spawnedTwoPrefab);
        if (stage == 23)
        {
            Check(entered == 2 && moved >= 12 && left == 0, "Change distribution");
            Check(first != second && game.spawnedOnePrefab && game.spawnedTwoPrefab, "Two instances");
            Check(game.NumberOfTrackedImages() == 0, "Both markers lost");
        }
        End();
        complete = stage == sections.Length;
    }
}
