using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class ResourceProbe : MonoBehaviour
    {
        public GameObject nested;
        void Awake() { nested=Resources.Load<GameObject>("PolySpecsNestedProbe/Leaf"); }
    }
}
