using UnityEngine;
namespace PolySpecs.Checks
{
    [RequireComponent(typeof(SpawnBody))]
    public sealed class SpawnObserver : MonoBehaviour
    {
        public SpawnBody body;
        void Awake(){body=GetComponent<SpawnBody>();body.enabled=false;}
    }
}
