#if UNITY_EDITOR
using System.Collections;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class LibraryChecks
    {
        [UnityTest] public IEnumerator Signals()=>PackageChecks.Exercise("Signals");
        [UnityTest] public IEnumerator Prism()=>PackageChecks.Exercise("Prism");
        [UnityTest] public IEnumerator Hops()=>PackageChecks.Exercise("Hops");
        [UnityTest] public IEnumerator Badges()=>PackageChecks.Exercise("Badges");
        [UnityTest] public IEnumerator Gait()=>PackageChecks.Exercise("Gait");
        [UnityTest] public IEnumerator Ticker()=>PackageChecks.Exercise("Ticker");
        [UnityTest] public IEnumerator Pipeline()=>PackageChecks.Exercise("Pipeline");
        [UnityTest] public IEnumerator Dispatch()=>PackageChecks.Exercise("Dispatch");
        [UnityTest] public IEnumerator Panels()=>PackageChecks.Exercise("Panels");
        [UnityTest] public IEnumerator Widgets()=>PackageChecks.Exercise("Widgets");
        [UnityTest] public IEnumerator Focus()=>PackageChecks.Exercise("Focus");
        [UnityTest] public IEnumerator Detail()=>PackageChecks.Exercise("Detail");
        [UnityTest] public IEnumerator Channels()=>PackageChecks.Exercise("Channels");
        [UnityTest] public IEnumerator Catalog()=>PackageChecks.Exercise("Catalog");
        [UnityTest] public IEnumerator Streams()=>PackageChecks.Exercise("Streams");
        [UnityTest] public IEnumerator Buffers()=>PackageChecks.Exercise("Buffers");
        [UnityTest] public IEnumerator Batch()=>PackageChecks.Exercise("Batch");
        [UnityTest] public IEnumerator Ribbons()=>PackageChecks.Exercise("Ribbons");
        [UnityTest] public IEnumerator Curves()=>PackageChecks.Exercise("Curves");
        [UnityTest] public IEnumerator AsyncFlow()=>PackageChecks.Exercise("AsyncFlow");
    }
}
#endif
