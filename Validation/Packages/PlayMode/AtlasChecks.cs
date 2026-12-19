#if UNITY_EDITOR
using System.Collections;
using UnityEngine.TestTools;
namespace PolySpecs.Measurements
{
    public sealed class AtlasChecks
    {
        [UnityTest] public IEnumerator AtlasPages() => PackageChecks.Exercise("Atlas");
    }
}
#endif
