using UnityEngine;

namespace PolySpecs.Measurements.Depot
{
    public sealed class DepotStation : ScriptableObject
    {
        public GameObject model;
        public Vector3 offset;
        public Quaternion rotation;
        public Bounds zone;
        public bool accessible;
        public string[] platforms;
        public float fareScale = 1;
    }
}
