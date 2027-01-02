# Place a game on a table

Tide Bell is a two-scene Unity sample. Play a short boat course with either hand, then use AR Foundation to place the same game on a real surface and remember its location.

## Play Tide Bell

Aim at the gold bell. Pinch or click to send the boat there. You can drag to change course. Light all three rings, then press the water to play again.

The browser preview runs the exported C# game and draws its mesh triangles on a canvas. Choose a hand to change the origin of the ray. Click, tap or drag across the water. You can also tab to a bell and press Enter. **Sound on** plays the Unity-generated notes. The room and anchor service are only used by the tracked scene.

## Import the sample

1. Open the [Arcade starter](Arcade.md) or [install the packages](Install.md), including **PolySpecs Arcade**. Use Unity 6.7 LTS.
2. In **Window / Package Management / Package Manager**, select **Unity Registry**. Install **AR Foundation 6.7.1**. The sample uses the Input System. Set **Active Input Handling** to **Input System Package (New)** or **Both**.
3. Under **In Project**, select **PolySpecs Arcade → Samples → Tide Bell → Import**. Save your scene and wait for scripts to compile.
4. Choose **Tools / PolySpecs / Samples / Tide Bell / Practice board**. The builder opens a new Unity scene under **Assets** and generates the meshes and chimes alongside it. Repeating this step makes another copy.
5. Enter Play Mode. Click each gold ring in turn. You should hear a different note at each bell. Test a restart after **Harbor lit**.

![Unity camera view of the practice scene with the skiff at the bottom of the dial and the first target highlighted in gold.](../docs/public/images/tide-unity.png)

Exit Play Mode and [export a standalone Lens](Start.md#3-build-and-inspect). Open its generated project in Lens Studio. Run the **Simulator** to check steering and restart. The practice board works without room tracking.

![Lens Studio Preview of Tide Bell after ringing the first bell. The completed ring is mint and the next target is gold.](../docs/public/images/tide-lens.jpg)

## Place the harbor

1. Choose **Tools / PolySpecs / Samples / Tide Bell / Tracked tabletop**. Leave the scene at one metre per Unity unit. The XR Origin uses **Device**, with an enabled **Tracked Pose Driver** set to **Rotation And Position** on the camera.
2. Open **Tools / PolySpecs / Build and Preview**, select **Standalone game** and analyze the scene. Keep it world locked. Leave **Follow Camera** and **Follow Viewer** off. Review [build diagnostics](https://polyspecs.dev/diagnostics/#PS475) and build.
3. [Preview the same Lens on SPECS](Device.md). Scan a clear, flat table. Aim inside its measured boundary, at least 20 cm from every edge. The dashed mint circle shows where the 38 cm tray fits. A detected plane is an estimate. Keep the real space clear.
4. Pinch once to place the tray. Release before steering. Walk around the table and check that the board stays in place as you move your head. Ring one bell. When tracking is lost the sample hides the game. Resuming a tracked pose should bring the same round back.
5. To move, hold a pinch outside the water for 1.6 seconds. Release early to cancel. A completed hold erases this game's saved anchor and returns to surface selection.

## Test a saved location

**Saved** means the provider saved the anchor and the game kept its ID. **This session** lets you keep playing without a durable save. With **Saved** visible, close the Lens, open the same Lens again and scan the table. Check the center and rotation against a fixed mark. A new run starts with zero bells. A board at the room origin, a jump to the viewer or a different position is a failed restore even if the ID matches.

The Simulator confirmed the storage operations. Both trackers remained in **Initializing** during the test. Physical plane detection, pose stability and restoration after relaunch are open device checks. Use the practice board to test steering without a localized room.

## Adapt an existing Unity scene

Start with one [XR Origin](https://docs.unity3d.com/Packages/com.unity.xr.core-utils@6.0/api/Unity.XR.CoreUtils.XROrigin.html), a tracked main camera and an **AR Session**. Put **AR Plane Manager**, **AR Raycast Manager** and **AR Anchor Manager** on the origin. Set **Detection Mode** to **Horizontal** for a tabletop. Set **Match Frame Rate** off. Preserve the camera offset hierarchy when moving the origin.

Use a ray in Unity world space. An Input System hand pointer is relative to the tracking space. Transform its origin and direction once through the camera offset. A screen pointer can go through `Camera.ScreenPointToRay`. Use one path per press so a pinch and its projected tap cannot place two copies.

The following method is from the sample. `hits` is a reusable `List<ARRaycastHit>`. `Inside` checks the distance to each segment in `ARPlane.boundary` so the rim stays inside the measured surface.

```csharp
bool Locate(out Pose point)
{
    point=Pose.identity;
    if(!rays.Raycast(game.aim,hits,TrackableType.PlaneWithinPolygon))return false;
    foreach(var hit in hits)
    {
        var plane=planes.GetPlane(hit.trackableId);
        if(!plane||plane.trackingState!=TrackingState.Tracking||
            plane.alignment!=PlaneAlignment.HorizontalUp||!Inside(plane,hit.pose.position))continue;
        var forward=Vector3.ProjectOnPlane(hit.pose.position-game.eye.transform.position,Vector3.up);
        if(forward.sqrMagnitude<.01f)forward=Vector3.forward;
        point=new Pose(hit.pose.position,Quaternion.LookRotation(forward));
        return true;
    }
    return false;
}
```

Use the hit pose for placement. Keep movement, scoring and animation relative to the board. That way an updated anchor pose moves the course as a unit. [BellCourse.cs](https://github.com/sherbondy/unity-polyspecs/blob/main/Playground/Packages/com.polyspecs.samples/Samples~/TideBell/BellCourse.cs) implements the entire game without references to an AR manager.

### Save and reload a location

- Call `TryAddAnchorAsync(pose)`. Check `result.status.IsSuccess()`, then wait for `result.value.trackingState == TrackingState.Tracking` before showing content.
- Call `TrySaveAnchorAsync(anchor, token)`. Keep its returned `SerializableGuid` in the game save. Avoid saving the anchor's world position. The tracking origin may change on the next launch.
- Call `TryLoadAnchorAsync(id, token)` in the next session. Keep the board hidden while the tracker is initializing or lost. Retry temporary failures. Let the player choose another location if the provider can no longer resolve it.
- Use `TryRemoveAnchor` to stop tracking. Use `TryEraseAnchorAsync` to delete a saved location. Clear the game's key after successful erasure or a confirmed missing record. `PlayerPrefs.DeleteAll()` clears game preferences, including the game's key, while saved anchor records have a separate lifetime.

[TableAnchor.cs](https://github.com/sherbondy/unity-polyspecs/blob/main/Playground/Packages/com.polyspecs.samples/Samples~/TideBell/TableAnchor.cs) shows the complete flow, including save failure, tracking loss and moving the board. If adding storage to your game, handle quota errors and keep a way to list and erase the locations you create.

## Attach a game to a printed card

Use [AR Tracked Image Manager](https://docs.unity3d.com/Packages/com.unity.xr.arfoundation@6.7/manual/features/image-tracking/artrackedimagemanager.html) when a printed card should move the board. A saved anchor is useful when the board should stay in the room after you put the card away.

1. Make a separate scene with **AR Session**, **XR Origin** and one tracked camera. On the origin, add **AR Tracked Image Manager**. Create a **Reference Image Library** and assign it to the manager.
2. Add a detailed, asymmetric texture named **Harbor**. Set the library entry’s name to **Harbor** and specify the physical size. For a print 12 cm wide, enter a width of 0.12 metres. Print without scaling or cropping. Measure the picture itself, excluding any border.
3. Put this component on a separate, active object. Assign the manager and a small board with its pivot at the center. Use local XZ for the face, +Y for its outward normal and +Z for the top edge of the card. Keep the manager and this component outside the board hierarchy.
4. Build a world-locked **Standalone game**. Check **PS506** for missing textures or size errors. For **PS508**, reduce the active set to ten distinct markers or fewer across managers. The [Lens marker](https://developers.snap.com/lens-studio/api/lens-scripting/classes/Built-In.MarkerTrackingComponent.html) uses the declared height and texture aspect ratio.

```csharp
using UnityEngine;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;

public sealed class CardBoard : MonoBehaviour
{
    public ARTrackedImageManager images;
    public Transform board;

    void OnEnable()
    {
        images.trackablesChanged.AddListener(Refresh);
        ShowTrackedCard();
    }

    void OnDisable()
    {
        images.trackablesChanged.RemoveListener(Refresh);
        board.gameObject.SetActive(false);
    }

    void Refresh(ARTrackablesChangedEventArgs<ARTrackedImage> changes)
    {
        ShowTrackedCard();
    }

    void ShowTrackedCard()
    {
        foreach (var image in images.trackables)
        {
            if (image.referenceImage.name != "Harbor" ||
                image.trackingState != TrackingState.Tracking) continue;

            board.SetPositionAndRotation(image.transform.position, image.transform.rotation);
            board.gameObject.SetActive(true);
            return;
        }
        board.gameObject.SetActive(false);
    }
}
```

**Check acquisition and loss.** Move and rotate the card. Cover it, then uncover it. When tracking becomes limited the image can remain in the manager’s collection. Check `trackingState` before using its pose. The example hides the board while tracking is limited and shows it again on reacquisition. Bind by GUID when multiple entries share a name.

The [two-image comparison](../Validation/simulator/marquee.json) runs Unity’s [Image Tracking example](https://github.com/Unity-Technologies/arfoundation-demos/tree/e2abd2e3f5f947b8ea202e8a3a8580d38105a26d/Assets/ImageTracking) with controlled poses. It tests library identity, change events and spawned objects. **PS507** is a reminder to verify actual detection, scale, drift and reacquisition on the glasses.

## Add a scan of the room

Use **planes** to place a board, **feature points** to show where tracking has found detail and a **mesh** when the game needs geometry. Keep a plane or a movable practice board available until the first scan arrives. A tracking session can start without producing geometry.

### Build a surface

1. Start with **AR Session** and **XR Origin**. Create a child of the origin called **Room**. Add [AR Mesh Manager](https://docs.unity3d.com/Packages/com.unity.xr.arfoundation@6.7/api/UnityEngine.XR.ARFoundation.ARMeshManager.html) to it.
2. Create a prefab with a **Mesh Filter** and a **Mesh Renderer**. Assign a simple unlit material. Add **Mesh Collider** only if objects need to collide with the room. Keep this collider off the layers used by menu controls.
3. Set **Mesh Prefab** on the manager. Request normals if the material needs them. Use a single material and wait for an update before placing an object against the surface.
4. Build a standalone Lens. The exporter includes a readable [Lens World Mesh](https://developers.snap.com/lens-studio/features/ar-tracking/world/world-mesh-and-depth-texture). [PS523](https://polyspecs.dev/diagnostics/#PS523) flags the hardware check. On glasses, scan a wall, turn toward a table and check that the surface updates without duplicating objects. Pause the Lens, resume and check the collider again.

The [XR mesh subsystem](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/XR.XRMeshSubsystem.html) reports one combined mesh. It samples changes at most eight times a second and converts large snapshots over multiple frames. The limit per snapshot is 262,144 vertices and 524,288 triangles. A larger scan produces a warning and no usable update. The density setting can be read back. It does not change the scan resolution. Bounding volumes and per-submesh classifications are unavailable.

### Show tracked details

Add [AR Point Cloud Manager](https://docs.unity3d.com/Packages/com.unity.xr.arfoundation@6.7/api/UnityEngine.XR.ARFoundation.ARPointCloudManager.html) to **XR Origin**. To inspect acquisition, use a prefab with **AR Point Cloud** and one visualizer, or read the positions directly. Read the current points during the update. Copy the positions you need to keep.

```csharp
using UnityEngine;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;

public sealed class ScanGuide : MonoBehaviour
{
    [SerializeField] ARPointCloudManager clouds;
    [SerializeField] Transform marker;

    void Update()
    {
        foreach (var cloud in clouds.trackables)
        {
            if (cloud.trackingState != TrackingState.Tracking) continue;
            var points = cloud.positions;
            if (!points.HasValue || points.Value.Length == 0) continue;
            marker.position = cloud.transform.TransformPoint(points.Value[0]);
            marker.gameObject.SetActive(true);
            return;
        }
        marker.gameObject.SetActive(false);
    }
}
```

Assign the manager and a small sphere to **Scan Guide**. Use a separate object for the script so hiding the marker leaves the script active. This example marks the first available point. Its index can change from frame to frame. For a stable reference use a valid identifier from [ARPointCloud](https://docs.unity3d.com/Packages/com.unity.xr.arfoundation@6.7/api/UnityEngine.XR.ARFoundation.ARPointCloud.html) or place an anchor. Never treat a point as a measured surface normal.

For targeting, include `TrackableType.FeaturePoint` in the mask passed to `ARRaycastManager.Raycast`. Points within 2.5° of the ray can produce hits. Prefer a plane hit inside its boundary for placement. Check for empty results and tracking loss.

- [PS524](https://polyspecs.dev/diagnostics/#PS524) calls for an on-device check of [tracked points](https://docs.lensstudio.com/api/lens-scripting/DeviceTracking#getPointCloud). The provider can omit positions or identifiers. A cloud with missing, duplicated or imprecise identifiers has no ID array.
- [PS525](https://polyspecs.dev/diagnostics/#PS525) appears when **Point Cloud Confidence** is enabled. This private preview option uses [experimental confidence data](https://docs.lensstudio.com/api/lens-scripting/PointCloud). Leave it off for distribution. For a command-line preview use `-polyPointCloudConfidence true`. Test for an available value before reading the array.

### Check provider startup

Use the installed XR Management package. The standalone build supplies a PolySpecs loader when the scene reads `XRGeneralSettings.Instance` and no settings instance exists. Leave the project's desktop and mobile loaders in place. Check for an active loader and a running subsystem separately from checking for a nonempty scan.

The local tests use controlled geometry and point data. The Simulator session exposed the mesh provider without a room scan and reported no point tracking. Both paths still need a physical SPECS test.

## Read the world camera

Use **Camera Frames** for a game mechanic that needs pixels, such as reading a colored token. For ordinary placement on a desk, keep using raycasts. The player sees the real room through the glasses.

1. Enable [Camera Frames](Build.md#choose-camera-and-microphone-access) and export a standalone Lens.
2. In Preview, try the empty-device path. [Snap’s Camera Module](https://developers.snap.com/spectacles/about-spectacles-features/apis/camera-module) reports no cameras in Lens Studio Preview. Check stream startup, image orientation and interruption on physical SPECS.
3. For an existing [WebCamTexture](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/WebCamTexture.html) component, check `WebCamTexture.devices`, select a device, then call `Play()`. Wait for `didUpdateThisFrame` before reading pixels. Use the actual width and height when reusing a `Color32[]` with `GetPixels32`. Stop and destroy the texture when finished.
4. For an AR Foundation project, add [ARCameraManager](https://docs.unity3d.com/Packages/com.unity.xr.arfoundation@6.7/api/UnityEngine.XR.ARFoundation.ARCameraManager.html) to the tracked camera. Subscribe to `frameReceived` while the activity is visible. Disable the manager when you no longer need frames.

### Read one pixel without copying the frame

Call this helper when a new frame arrives. The first plane holds brightness for both grayscale and supported YUV streams. A value of zero can be a valid dark pixel, so use the return value to distinguish missing data.

```csharp
using UnityEngine.XR.ARFoundation;

public static class TokenReader
{
    public static bool TryCenter(ARCameraManager camera, out byte brightness)
    {
        brightness = 0;
        if (!camera.TryAcquireLatestCpuImage(out var image)) return false;
        try
        {
            if (image.planeCount == 0) return false;
            var plane = image.GetPlane(0);
            int x = image.width / 2;
            int y = image.height / 2;
            brightness = plane.data[y * plane.rowStride + x * plane.pixelStride];
            return true;
        }
        finally
        {
            image.Dispose();
        }
    }
}
```

Treat planes as borrowed data. Copies of an `XRCpuImage` share the same lifetime. Finish reading before disposal. To keep a smaller image, crop or downsample with `Convert` or `ConvertAsync`. Dispose a polling request once you have used its result. The bridge limits retained image storage to 16 MiB. Prefer the lowest resolution that works.

### Check the camera limits

- PolySpecs uses world-facing color or grayscale streaming modes up to 4,194,304 pixels. Query configurations on the target. A request can fail or a stream can be interrupted.
- Use the timestamp to identify new frames. Exposure duration depends on metadata. Check each optional property before use.
- The provider does not supply calibrated intrinsics, a depth image, a light estimate, an autofocus actuator or a camera projection matrix. Setting a request on the manager cannot guarantee that hardware feature.
- The [camera tests](../tests/ar-camera.test.mjs) exercise controlled input. A successful replay with no sensor does not certify live capture on the glasses.

## What crosses the bridge

The compiler reads scene components and translates reachable game methods. At runtime the Lens reports [tracked planes](https://developers.snap.com/lens-studio/features/ar-tracking/world/world-templates/world-tracking-planes) and [world anchors](https://developers.snap.com/lens-studio/api/lens-scripting/classes/Built-In.AnchorModule.html). PolySpecs converts the measurements to Unity metres, maps IDs to trackables, and delivers manager events and subsystem changes. Check the [AR Foundation bindings](https://polyspecs.dev/bindings/unityengine-xr-arfoundation/) and [XR subsystem bindings](https://polyspecs.dev/bindings/unityengine-xr-arsubsystems/) against the members your game uses.

| Unity path | Available in a standalone Lens | Check before relying on it |
| --- | --- | --- |
| [ARSession](https://docs.unity3d.com/Packages/com.unity.xr.arfoundation@6.7/api/UnityEngine.XR.ARFoundation.ARSession.html) | Session state, tracking reason, pause and reset | The host controls installation and display timing. Enable [Camera Frames](#read-the-world-camera) separately for opt-in image access. |
| [ARPlaneManager](https://docs.unity3d.com/Packages/com.unity.xr.arfoundation@6.7/api/UnityEngine.XR.ARFoundation.ARPlaneManager.html) | Horizontal and vertical planes, transforms, bounds, boundary events, removal and plane mesh updates | Detection and classification depend on the host. A convex outline can include unmeasured gaps. Arbitrary alignment and plane subsumption are unavailable. |
| [ARRaycastManager](https://docs.unity3d.com/Packages/com.unity.xr.arfoundation@6.7/api/UnityEngine.XR.ARFoundation.ARRaycastManager.html) | World rays, screen points, sorted plane hits and tracked raycasts | Require a tracked polygon hit for the final placement. An estimated distance does not establish a physical surface. |
| [ARAnchorManager](https://docs.unity3d.com/Packages/com.unity.xr.arfoundation@6.7/api/UnityEngine.XR.ARFoundation.ARAnchorManager.html) | Asynchronous world anchors, tracking updates, save, load, enumerate and erase, including batch operations | Test status codes and tracking state separately. Synchronous creation, attachment to plane trackables and cross-device sharing are unavailable. |
| [ARTrackedImageManager](#attach-a-game-to-a-printed-card) | Reference libraries, tracking states, image dimensions and poses | Check the physical print size. Hide content when tracking becomes limited. |
| Subsystems | Plane, raycast, tracked image and anchor changes, session-relative poses, IDs, boundary and record reads | Native pointers have no portable value. Check provider descriptors at runtime. |

## Read the test results

Two Simulator runs used the same course and alternating hand rays. Each finished both rounds and a restart. The measurements below exclude 24 startup intervals. Neither recording met both [frame targets](Performance.md) of 30 fps and a p95 of 33.33 ms. [Compare the recordings](Performance.md#compare-simulator-runs).

- The [embedded SDK](../Validation/simulator/tide-bell.json) averaged 30.080 fps with a frame p95 of 34.99 ms and a bridge update p95 of 1.44 ms. The signed test Lens was 1,206,393 bytes.
- The [Package Manager import](../Validation/simulator/tide-import.json) averaged 30.035 fps with a frame p95 of 35.53 ms and a bridge update p95 of 1.39 ms. The signed test Lens was 1,206,326 bytes.
- The [offline replay](../Validation/tide-session.json) exercised both standalone builds. A controlled surface and in-memory anchor provider tested an edge rejection, interrupted tracking, a fresh session, delayed localization and a canceled move. These tests supply synthetic measurements.
- [Unity's AR Foundation sample scripts](https://github.com/Unity-Technologies/arfoundation-samples/tree/16489599d11baf15548b1d8b632bc455c65e07ca) ran in four small scenes with a controlled table. Each used a touch, a left hand and a right hand. Inspect [single placement](../Validation/simulator/surface-single.json), [multiple placement](../Validation/simulator/surface-multiple.json), [raycast events](../Validation/simulator/surface-events.json) and [anchored placement](../Validation/simulator/surface-anchors.json).
- The [native anchor check](../Validation/simulator/surface-cycle.json) saved, resolved, enumerated and erased an anchor. The tracker reported no localized frames during two 360-frame observation windows. No device pose or frame rate is inferred from this run.
