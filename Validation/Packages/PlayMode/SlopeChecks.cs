#if UNITY_EDITOR
using System.Collections;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class SlopeChecks
    {
        [UnityTest] public IEnumerator Dummy()=>PackageChecks.Exercise("SlopeDummy","Slope");
        [UnityTest] public IEnumerator Pilot()=>PackageChecks.Exercise("SlopePilot","Slope");
        [UnityTest] public IEnumerator Teddy()=>PackageChecks.Exercise("SlopeTeddy","Slope");
    }
}
#endif
