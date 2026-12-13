# Choose a workflow

Use a standalone export when the game must run entirely on glasses. Use Play to Lens when you want to change a running Unity scene, use native Editor packages or test an interaction before porting the script.

## Compare the three modes

| | Standalone game | Play to Lens | Geometry only |
| --- | --- | --- | --- |
| Game logic | Supported C# compiled into the Lens | Original C# in the Unity Editor | Excluded |
| Rendering | Lens Studio | Lens Studio from scene updates | Lens Studio |
| Input | Local | Returned to Unity | No gameplay |
| Changes | Rebuild and send | Deltas and scene resync | Re-export |
| Connection during play | None required by the bridge | Required | None |
| Best first test | A full game round | A moving object or UI edit | Scale and materials |

## Standalone export

The exporter visits the active scene and follows supported references. It records transform hierarchies, visual data, colliders and recognized components. It compiles reachable C# methods to a bounded JavaScript runtime. The optional native library accelerates selected work. Lens Studio supplies tracking, rendering and platform services.

An unsupported method can block compilation even when you rarely call it. Isolate platform integrations behind explicit adapters and inspect diagnostics early. A scene that works in the Editor can still depend on unavailable shaders or libraries.

## Live development

The Editor sends a snapshot to a private player and follows with changes. SPECS supplies hand, pointer and optional surface data. Unity evaluates user code. Local visual feedback follows the current hand pose, while the state of a grabbed object comes from Unity.

Use [Play to Lens](Player.md) to test these steps. Verify a genuine device connection in the Unity panel. A local preview can connect even while the glasses are offline.

## Port an existing project

1. Work on a copy and select one short playable loop. Record how it looks and behaves in Unity.
2. Check its camera, scale, materials and meshes with a geometry export. Remove Editor-only helpers from the export tree.
3. Add a hand rig, map one input and compare the loop using live mode. Check occlusion, cancellation and a second hand.
4. Analyze a standalone build. Replace unsupported calls one at a time. Inspect the exported result after each change.
5. Compare the same sequence on SPECS. Record the exact build hash, observed issues and whether each test used live or standalone mode.

[Feature coverage](Compatibility.md) lists the known limits. The [validation results](../Validation/README.md) separate upstream inventories, isolated fixtures and actual playthroughs.
