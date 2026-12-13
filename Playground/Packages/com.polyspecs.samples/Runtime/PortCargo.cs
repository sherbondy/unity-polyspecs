using UnityEngine;

namespace PolySpecs.Arcade
{
    /// <summary>Report the contacted dock from the crate's own rigidbody.</summary>
    public sealed class PortCargo : MonoBehaviour
    {
        public PortShift crane;
        void OnCollisionEnter(Collision other){crane.Arrived(other.collider);}
    }
}
