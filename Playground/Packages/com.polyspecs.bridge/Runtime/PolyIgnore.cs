using UnityEngine;
namespace PolySpecs
{
    /// <summary>Exclude this object and its descendants from standalone builds and live mirroring.</summary>
    [DisallowMultipleComponent, AddComponentMenu("PolySpecs/Exclude subtree")]
    public sealed class PolyIgnore : MonoBehaviour { }
}
