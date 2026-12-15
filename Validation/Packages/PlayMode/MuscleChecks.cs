#if UNITY_EDITOR
using System.Collections;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class MuscleChecks
    {
        [UnityTest] public IEnumerator Dummy()=>PackageChecks.Exercise("MuscleDummy","Muscle");
        [UnityTest] public IEnumerator Pilot()=>PackageChecks.Exercise("MusclePilot","Muscle");
        [UnityTest] public IEnumerator Teddy()=>PackageChecks.Exercise("MuscleTeddy","Muscle");
    }
}
#endif
