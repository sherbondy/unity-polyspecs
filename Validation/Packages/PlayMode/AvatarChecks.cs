#if UNITY_EDITOR
using System.Collections;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class AvatarChecks
    {
        [UnityTest] public IEnumerator Dummy()=>PackageChecks.Exercise("AvatarDummy","Avatar");
        [UnityTest] public IEnumerator Pilot()=>PackageChecks.Exercise("AvatarPilot","Avatar");
        [UnityTest] public IEnumerator Teddy()=>PackageChecks.Exercise("AvatarTeddy","Avatar");
    }
}
#endif
