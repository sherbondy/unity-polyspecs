using UnityEngine;

namespace PolySpecs.Measurements.Depot
{
    public sealed class GantryHub : ScriptableObject
    {
        public GantryRelay first;
        public Transform dock;
        public GameObject model;
        public GantryRelay second;
    }
}
