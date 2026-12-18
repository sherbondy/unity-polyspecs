# Connect a grid with XRI

Rotate copper paths until the yellow sun lights three stars. Lightwell is a small Unity game with three puzzles, an undo stack and a hint that follows the powered path. Its 25 board positions share four wire meshes.

## Play Lightwell

Start at the sun on the left. Turn the center tile once to reach the star on the right. Choose **Poke** for the next corner. **Hint** marks a tile and tells you how many times to turn it. **Undo** reverses a turn, even after the last star lights up. **Next** loads the next puzzle.

The browser draws a diagram from the exported Unity meshes, rotations and material state. The C# game handles each selection, finds connected paths and updates the score. **Ray** sends a simulated pinch from a distance. **Poke** moves an index tip through the target with the ray pointed away. Both use XRI. The diagram is silent.

## Open the scene

1. Open the [starter](Arcade.md) and choose **Assets / PolySpecs Arcade / Lightwell / Lightwell.unity**. In a project with the [packages](Install.md), save your work and choose **Tools / PolySpecs / Samples / Lightwell** to generate a copy.
2. In Play Mode, try a turn, then press **Undo** and **Reset**. Check that they restore the starting layout. On the second board, **Reset** keeps you on puzzle two.
3. [Build the Lens](Build.md). In Lens Studio, test one ray and one fingertip separately. Check for a highlight on approach, a pressed face during contact and a clean release. Moving a hovering hand away should leave the turn count alone.

![The third puzzle in Unity Play Mode with a continuous mint path from the sun to each of the three stars.](../docs/public/images/well-win.png)

## Keep the collider still

Open [Lightwell.cs](https://github.com/sherbondy/unity-polyspecs/blob/main/Playground/Packages/com.polyspecs.samples/Runtime/Lightwell.cs). Each switch has an `XRSimpleInteractable`. In `OnEnable`, the game maps interaction targets to cell indices and subscribes to `selectEntered`. It removes the listeners in `OnDisable`.

```csharp
void Choose(SelectEnterEventArgs args)
{
    if (index.TryGetValue(args.interactableObject, out int cell))
        Rotate(cell);
}
```

The wire turns on a child transform. The parent holds the collider steady while [SpecsFocus](https://polyspecs.dev/api/specsfocus/) animates the face. A finger resting near the corner can complete its press without losing the target.

## Find the powered tiles

The board stores ports as four bits in north, east, south, west order. A clockwise turn shifts the bits left and wraps the high bit to north. Each cell has the index `y * 5 + x`, with the origin at the lower left.

```csharp
static int Spin(int bits) => ((bits << 1) & 15) | (bits >> 3);
```

`Connect` starts at the sun. A `Queue<Vector2Int>` holds cells to visit, and a `HashSet<Vector2Int>` records the cells already reached. A connection needs a port on both sides. Adding a coordinate to the set returns false on a second visit, so a loop in the wiring terminates. The wave of light progresses by one edge every 32 ms.

Each turn pushes its cell index onto a `Stack<int>`. Undo pops one index, turns that cell counterclockwise and runs the search again. The search only runs when the circuit changes. The animation stops updating transforms once the last wire settles.

## Make a different puzzle

Change the first array of tile indices in `Scrambled` to `new[] { 11, 11, 12, 16, 8 }`. It backs out two turns of the three-way junction to the right of the sun. Run the scene again. Try **Hint**, turn the highlighted junction twice, then complete the original three turns.

To change the wiring, edit the chains in `Circuit`. Use adjacent cells, leave the sun and all three stars at their existing positions, and keep each occupied tile to one, two or three ports. Regenerate the scene to refresh the editor layout. Keep local scene changes in a separate copy.

See the [sample](https://polyspecs.dev/samples/lightwell/) for the source, package size and Simulator replay. The [collections guide](Compute.md) covers the data types used by the search.
