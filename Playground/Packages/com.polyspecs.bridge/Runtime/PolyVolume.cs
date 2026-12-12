using UnityEngine;

namespace PolySpecs
{
    /// <summary>Optional scene-wide physical scale and placement. Add once to the scene.</summary>
    [DisallowMultipleComponent, AddComponentMenu("PolySpecs/Volume")]
    public sealed class PolyVolume : MonoBehaviour
    {
        [Tooltip("Centimeters per Unity world unit. Reduce to fit a large scene into a tabletop volume.")]
        [Range(.1f, 500f)] public float centimetersPerUnit = 100;
        [Tooltip("Translate the volume in viewer-relative meters, +Z away from the user.")]
        public Vector3 offset;
        [Tooltip("Orient the scene relative to the main Unity camera at load time.")]
        public bool alignCamera = true;
        [Tooltip("Apply movement of the Unity perspective camera to the content, including during Play to Lens.")]
        public bool followCamera;
        [Tooltip("Keep the entire volume relative to the viewer. Leave off for world-locked placement.")]
        public bool followViewer;
        /// <summary>Place the stage relative to the current viewer again. Has no effect on authored transforms.</summary>
        public void Recenter()=>LensBridge.Send("polyspecs.recenter","");
        [Tooltip("Fixed update frequency for the portable simulation.")]
        [Range(15,120)] public int ticksPerSecond = 50;
        [Tooltip("Farthest dimension in pixels, before PNG encoding.")]
        [Range(32,2048)] public int textureLimit = 512;
    }
}
