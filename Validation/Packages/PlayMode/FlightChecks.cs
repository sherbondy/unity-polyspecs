#if UNITY_EDITOR
using System.Collections;
using UnityEngine.TestTools;
namespace PolySpecs.Measurements
{
    public sealed class FlightChecks
    {
        [UnityTest] public IEnumerator Motion() => PackageChecks.Exercise("Flight");
    }
}
#endif
