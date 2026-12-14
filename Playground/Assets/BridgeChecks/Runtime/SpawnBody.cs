using System;
using UnityEngine;
namespace PolySpecs.Checks
{
    // Neither of these types is named in the factory's method bodies.
    [DisallowMultipleComponent]
    [RequireComponent(typeof(Rigidbody2D),typeof(BoxCollider2D))]
    public sealed class SpawnBody : MonoBehaviour
    {
        [NonSerialized] public int entered,exited,updates;
        void Update()=>updates++;
        void OnTriggerEnter2D(Collider2D other){if(other.name=="Gate")entered++;}
        void OnTriggerExit2D(Collider2D other){if(other.name=="Gate")exited++;}
    }
}
