using UnityEngine;
namespace PolySpecs.Checks
{
    [RequireComponent(typeof(SpawnToken))]
    public sealed class SpawnLink : MonoBehaviour
    {
        public SpawnToken token;
        void Awake()=>token=GetComponent<SpawnToken>();
    }
}
