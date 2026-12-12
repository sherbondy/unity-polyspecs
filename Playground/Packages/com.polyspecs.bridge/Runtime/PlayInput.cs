using System;
using UnityEngine;

namespace PolySpecs
{
    /// <summary>Early main-thread pump used by the Play to Lens editor transport. Created only in Play Mode.</summary>
    [DefaultExecutionOrder(-32000), AddComponentMenu("")]
    public sealed class PlayInput : MonoBehaviour
    {
        /// <summary>Callback for draining input at the start of the frame.</summary>
        public Action BeforeUpdate { get; set; }
        /// <summary>Set false for a secondary input source that handles its own cleanup.</summary>
        public bool ResetOnDisable {get; set;}=true;
        void Update() => BeforeUpdate?.Invoke();
        void OnDisable(){if(ResetOnDisable)SpatialInput.Reset();}
    }
}
