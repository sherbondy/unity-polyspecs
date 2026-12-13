using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class NoiseProbe : MonoBehaviour
    {
        public float plane,line;
        void Start()
        {
            plane=Mathf.PerlinNoise(43.875f,-18.25f);
            line=Mathf.PerlinNoise1D(-99.125f);
        }
    }
}
