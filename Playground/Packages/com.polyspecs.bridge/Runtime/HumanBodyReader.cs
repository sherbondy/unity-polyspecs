#if UNITY_EDITOR
using UnityEngine;

namespace PolySpecs
{
    // Only installed on the transform-only preview. Unity allows reading the
    // Animator's body target during its IK pass, before constraints run.
    [ExecuteAlways,AddComponentMenu("")]
    internal sealed class HumanBodyReader:MonoBehaviour
    {
        internal bool sampled;
        internal Vector3 position;
        internal Quaternion rotation;
        void OnAnimatorIK(int layer)
        {
            var player=GetComponent<Animator>();
            position=player.bodyPosition;
            rotation=player.bodyRotation;
            sampled=true;
        }
    }
}
#endif
