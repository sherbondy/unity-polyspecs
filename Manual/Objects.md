# Create and clone objects

Spawn a component at runtime, copy its live state and remove a script without losing the rest of its GameObject. This guide covers standalone Lenses. In Play to Lens, Unity runs these calls in the Editor.

## Give a new object a behaviour

Create two scripts under **Assets** in a Unity project with PolySpecs installed. Save the first as `Pulse.cs`. The script grows a cube for one second and then removes itself.

```csharp
using UnityEngine;

public sealed class Pulse : MonoBehaviour
{
    public float speed = 1f;
    float elapsed;

    void Update()
    {
        elapsed += Time.deltaTime * speed;
        transform.localScale = Vector3.one * Mathf.Lerp(0.04f, 0.12f, elapsed);
        if (elapsed >= 1f)
            Destroy(this);
    }
}
```

Save the next script as `PulsePair.cs`. Attach it to an empty GameObject visible to the camera. Place the camera two Unity units behind it and leave the root at unit scale.

```csharp
using UnityEngine;

public sealed class PulsePair : MonoBehaviour
{
    void Start()
    {
        var cube = GameObject.CreatePrimitive(PrimitiveType.Cube);
        cube.transform.SetParent(transform, false);
        cube.transform.localPosition = Vector3.left * 0.12f;

        var first = cube.AddComponent<Pulse>();
        first.speed = 0.5f;

        var second = Instantiate(first, transform, false);
        second.transform.localPosition = Vector3.right * 0.12f;
        second.speed = 1f;
    }
}
```

Press Play. The right cube finishes after one second. The left takes two. Both stay visible after their `Pulse` components disappear. Open **Tools / PolySpecs / Build and Preview**, choose **Standalone game**, run **Analyze** and select **Build SPK**. [Open the result in Lens Studio](Start.md#3-build-and-inspect).

On an active object, `Awake` and `OnEnable` can run before `AddComponent` returns. If initialization needs assigned fields, create the object inactive, add the script, set its fields and call `SetActive(true)`.

The [installed-package run](../Validation/simulator/kit-pulse.json) checks both growth speeds and confirms both renderers survive. Only the 12 triangles of one Cube mesh went into that build.

## Keep primitive geometry small

Use a literal [`PrimitiveType` in `CreatePrimitive`](https://polyspecs.dev/bindings/unityengine/#type-gameobject--CreatePrimitive) when you know the shape. The exporter includes each requested mesh once. A selection made at runtime can require any of the six shapes, so that build keeps all six. Check the mesh and triangle counts in the build report.

| Shape | Collider on the new object |
| --- | --- |
| Cube | BoxCollider |
| Sphere | SphereCollider |
| Capsule, Cylinder | CapsuleCollider |
| Plane, Quad | MeshCollider |

The shape includes a MeshFilter, a MeshRenderer and the exported default material. In particular, a cylinder has rounded collision ends. Use a custom prefab if the contact surface has to be flat. The [six-shape comparison](../Validation/simulator/primitive.json) checks 66 Unity values, including bounds and ray hits.

## Inspect a clone

The four steps below replay the exported [SpawnProbe](https://github.com/sherbondy/unity-polyspecs/blob/main/Playground/Assets/BridgeChecks/Runtime/SpawnProbe.cs). Choose a frame to inspect the surviving components. The comparison runs at documentation build time against the recorded Unity Play Mode values.

Instantiating Token B clones its entire GameObject, including Token A and a child. Unity returns the **second component** on the clone. A later `GetComponent<SpawnToken>()` still returns the first. Use `GetComponents<T>()` to inspect both.

| State | Result on the clone |
| --- | --- |
| Public serialized field or private `[SerializeField]` | Copies its current value, including edits made since startup. |
| Array, `List<T>` or supported serializable data object | Copies the data. Writing to the clone’s list leaves the source list alone. |
| Reference to a child, component or sibling within the cloned hierarchy | Points into the new hierarchy. References outside it stay shared. |
| Private cache or `[NonSerialized]` field | Uses the fresh instance initializer or default value. |
| Persistent UnityEvent listener | Retains the exported listener and remaps its receiver. Register runtime listeners again when needed. |

The [Simulator trace](../Validation/simulator/spawn.json) checks 211 values at the ends of four frames. A separate [physics check](../Validation/simulator/factory.json) verifies two same-type references authored in the Editor and a Rigidbody2D brought in through `RequireComponent`. A disabled behaviour receives trigger enter and exit on the active object without running `Update`.

## Add dependencies

Use [`AddComponent<T>`](https://polyspecs.dev/bindings/unityengine/#type-gameobject--AddComponent) with a concrete game script or supported built-in. Inline `typeof(T)` works with `AddComponent` and the component array in `new GameObject("Pickup", typeof(Pickup))`. The compiler follows `RequireComponent` dependencies and respects `DisallowMultipleComponent` on project scripts. A duplicate can return `null`. Check before accessing the result.

The bridge can add selected collider, joint, rigidbody, 2D effector, mesh, line, particle, comfort and XR Hands components. For UI you can [build controls at runtime](Text.md#build-controls-at-runtime) or clone a configured Canvas. For complex renderers and interaction rigs, a prefab preserves the authored hierarchy. Keep the prefab reachable through a serialized reference or supported `Resources` call. For `AddComponent(Type)`, keep every possible type reachable through scene references or `typeof`. A type selected at runtime must be one of the concrete player types retained in the build. Check **PS335** before testing the branch that creates it.

## Create a runtime asset

Use [`ScriptableObject.CreateInstance<T>()`](https://polyspecs.dev/bindings/unityengine/#type-scriptableobject--CreateInstance) for an independent project data object. Inline `typeof(T)` and an unambiguous literal type name are also supported. An asset created this way runs its initializers, `Awake` and `OnEnable`. `Instantiate(asset)` copies serialized state and can call `OnBeforeSerialize` and `OnAfterDeserialize`. A reference from an asset to itself points to the copy.

Clean up runtime objects you own. Bundled source assets and prefab templates are protected. Test custom serialization, polymorphic data, third-party asset subclasses and shared managed reference graphs separately.

## Look up a live object

Use [`GetEntityId()`](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Object.GetEntityId.html) when a callback needs to find an object later in the same game session. Keep the [`EntityId`](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/EntityId.html) as a value, including in dictionaries. Converting it to a 32-bit number can lose part of its identity.

```csharp
using UnityEngine;

public sealed class FocusTarget : MonoBehaviour
{
    EntityId target;

    public void Remember(GameObject selected)
    {
        target = selected ? selected.GetEntityId() : EntityId.None;
    }

    public void Highlight()
    {
        var selected = Resources.EntityIdToObject(target) as GameObject;
        if (selected) selected.SetActive(true);
    }
}
```

`id.IsValid()` only checks that the ID is nonzero. Use [`Resources.EntityIdIsValid`](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Resources.EntityIdIsValid.html) to check whether the object still exists. After destruction, lookup returns null. Assign your own stable keys for save files and messages between devices.

For bulk queries use [`EntityIdsToObjectList`](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Resources.EntityIdsToObjectList.html) with a native array or `EntityIdsToValidArray` with native arrays or spans. The [Simulator check](../Validation/simulator/entity.json) covers 64-bit conversions, formatting, sorting, hash codes, repeated IDs and destruction.

## Track a hierarchy through a level change

A Unity 6.7 `TransformHandle` identifies a transform without keeping the GameObject alive. Cache the handle when you select an object. Check `IsValid()` again after a scene load, a pool release or a delayed `Destroy`. A destroyed handle can still differ from `TransformHandle.None`.

```csharp
using UnityEngine;

public sealed class AimMarker : MonoBehaviour
{
    TransformHandle target;

    public void Follow(GameObject item)
    {
        target = item.transformHandle;
    }

    void LateUpdate()
    {
        if (target.IsValid())
            transform.position = target.position;
    }
}
```

For a selection outline, walk `target.Subhierarchy` to include the selected object and its descendants. Use `target.DirectChildren` for just the first level. Collect targets before moving or deleting them. A change of parent can alter both the traversal order and the active state.

Use `TransformPoints` for positions, `TransformVectors` for offsets that inherit scale and `TransformDirections` for axes. The source and destination spans must have the same length. The in-place overload writes into the supplied span.

### Move a control between canvases

Call `button.transform.SetParent(menu, false)` to reuse a pooled control under a different menu. Passing `false` keeps the local transform relative to the new parent. A graphic leaves the old canvas’s draw and raycast lists before the move. An active graphic then registers with the new canvas and requests a layout, vertex and material update.

If you override `OnBeforeTransformParentChanged` or `OnTransformParentChanged` in a custom graphic, call the base method. A parent watching its immediate children can use `OnTransformChildrenChanged`. To check a hand menu, move a button between two visible canvases, aim at its old position and then [poke it in the new menu](Rig.md). Only the new position should respond.

### Work with several objects at once

Use `GameObject.InstantiateGameObjects` to fill two `NativeArray<EntityId>` buffers of the requested length. The first holds GameObject IDs and the second holds Transform IDs. Pass the GameObject IDs to `SetGameObjectsActive` or `SceneManager.MoveGameObjectsToScene`. Move only roots into a loaded scene. Dispose both arrays after use. Keep scene paths or your own save keys for the next session.

The [hierarchy check](../Validation/simulator/hierarchy.json) runs the [same C# client](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/HierarchyTrial.cs) in a macOS player and a signed Lens. It checks nested transforms, component indices, activation messages, cloning, bulk moves, destruction and additive loading. All 146 checks passed. The 503 measurements include exact event order and floating-point poses.

## Preserve shared data when cloning

Use [SerializeReference](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/SerializeReference.html) for polymorphic fields or links inside a graph. A node can refer to itself, to a different subclass or to another node already present in a list. The reference IDs belong to one serialized host.

```csharp
using System;
using UnityEngine;

[Serializable]
public abstract class Step
{
    [SerializeReference] public Step next;
}

[Serializable]
public sealed class Award : Step
{
    public int points;
}

public sealed class Route : MonoBehaviour
{
    [SerializeReference] public Step start;
    [SerializeReference] public Step[] checkpoints;
}
```

If `start` and `checkpoints[0]` point to the same Award before `Instantiate`, they should still refer to a single Award on the clone. Changing its points leaves the original alone. Use a shared ScriptableObject asset for data that must stay common to separate hosts.

The [reference test](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/ReferenceTrial.cs) checks a loop, aliases, nested persistent events and serialization callbacks. A list of Unity assets keeps shared references even when the generic field uses `[SerializeReference]`. Clones remap references to child objects inside the cloned hierarchy. It compares a reloaded scene with a runtime clone. Links are assigned before callbacks inspect them. Keep game logic independent of callback order across hosts. A host is limited to 65,536 managed references.

## Keep a dictionary on a component

In Unity 6.7, mark a dictionary field with `[SerializeField]` even when the field is public. Initialize its comparer in code. The comparer determines how a lookup behaves after a scene reload.

```csharp
using System;
using System.Collections.Generic;
using UnityEngine;

public class Stock : MonoBehaviour
{
    [SerializeField] Dictionary<string, int> amounts =
        new(StringComparer.OrdinalIgnoreCase);

    public int Count(string item) =>
        amounts.TryGetValue(item, out var n) ? n : 0;
}
```

Set a value in Unity, save the scene and reopen it. Compare `Count("Ore")` with `Count("ore")`. Instantiate the component, change the clone and confirm the original is unchanged. For a key with custom equality, test different keys that return the same hash.

The [Cargo check](../Validation/simulator/cargo.json) compares a saved scene with a live clone, including nested maps, lists, scene references, value keys and custom comparers. It checks 176 values. This covers scene and clone serialization. Check the save format separately before using a dictionary in player data.

## Restore saved values

Use a serializable data class or struct as the JSON root. Keep the type visible to the compiler through a typed call such as [JsonUtility.FromJson](https://docs.unity3d.com/ScriptReference/JsonUtility.FromJson.html). [FromJsonOverwrite](https://docs.unity3d.com/ScriptReference/JsonUtility.FromJsonOverwrite.html) leaves omitted fields in place. Place these declarations inside your script class.

```csharp
[System.Serializable]
public struct Progress
{
    public int level;
    public int coins;
}

public static class SaveGame
{
    public static Progress Award(string saved)
    {
        var progress = UnityEngine.JsonUtility.FromJson<Progress>(saved);
        object target = progress;
        UnityEngine.JsonUtility.FromJsonOverwrite("{\"coins\":10}", target);
        return (Progress)target;
    }
}
```

For `{"level":3,"coins":2}`, the returned value has level 3 and 10 coins. A struct passed as an object is boxed. Keep that object and read the result back from it. Passing a struct variable directly would overwrite a temporary copy.

The [JSON test](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/ScoreProbe.cs) covers nested records, collections, value types and 64-bit integers. Keep inline data within 20 nesting levels and 100,000 elements per array.

### Save shared objects

Mark a polymorphic or shared edge with `[SerializeReference]`. If two waypoints in a route share a destination, both references should still point to one instance after a round trip. For a loop, mark each edge that can close the cycle. Keep the concrete classes in the compiled player. The Lens only resolves known managed types.

The [save test](../Validation/simulator/savegraph.json) round-trips a route with branches, null slots and a cycle. It also calls `FromJsonOverwrite` with only the stage field and checks that the existing graph survives. The managed reference table is local to one JSON root. Use stable application IDs for links between files or scene objects that must survive a restart.

## Send a named message

Call `SendMessage` on one GameObject, `SendMessageUpwards` to visit ancestors, or `BroadcastMessage` to visit descendants. Use `nameof` or a literal name and a single receiver method accepting zero or one argument. Inactive GameObjects skip delivery. A disabled script on an active object can receive a message.

```csharp
void Flash(int strength) { Debug.Log(strength); }

void Notify()
{
    gameObject.SendMessage(nameof(Flash), 2);
    BroadcastMessage("Refresh", SendMessageOptions.DontRequireReceiver);
}
```

Overloaded receivers and dynamically built names need a direct call, a typed event or [Play to Lens](Player.md). A missing required receiver produces a log entry.

## Choose what to destroy

- [`Destroy(this)`](https://polyspecs.dev/bindings/unityengine/#type-object--Destroy) disables the running behaviour and schedules removal. In the measured `Update` case the reference still compares alive in that call and compares null by `LateUpdate`. A delay uses scaled game time.
- `Destroy(gameObject)` retires the hierarchy, including children. Repeated requests for the same object do not duplicate lifecycle callbacks.
- [`DestroyImmediate`](https://polyspecs.dev/bindings/unityengine/#type-object--DestroyImmediate) removes a supported object synchronously. Prefer `Destroy` during play. Avoid immediate removal inside physics or rendering callbacks.
- Native components have separate teardown paths. Some release resources immediately and some cannot be removed independently. Test the exact component before using it in a pool.

## Check a real script

The [PICO Spatial Samples](https://github.com/Pico-Developer/Unity-Spatial-Samples-ForProjectSwan/blob/e4699563f3b39da61488295f482395e4e5329403/Assets/Scripts/UI/MeshGenerator.cs) use a mesh generator that can delete its own script. Our private test adds the unchanged generator to twelve fresh GameObjects. Each gets a MeshFilter and MeshRenderer, generates a panel, disc or ring, then removes only the behaviour.

The [Simulator report](../Validation/simulator/workshop.json) compares 4,116 triangle indices and 8,400 scalar values covering vertices, normals and bounds. All twelve renderers survived. The test excludes the custom inspector, writing assets to disk, the rest of the PICO project and physical device performance.
