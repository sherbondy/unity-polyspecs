#if UNITY_6000_7_OR_NEWER
using UnityEngine;

// Put both runtimes on the same random stream before Spawner.Awake.
// This component contains no movement, collision or steering code.
[DefaultExecutionOrder(-30000)]
public sealed class FlockSeed : MonoBehaviour
{
    void Awake() => Random.InitState(7661);
}
#endif
