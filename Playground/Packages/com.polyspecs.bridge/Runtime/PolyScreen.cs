using UnityEngine;

namespace PolySpecs
{
    /// <summary>Author the spatial game screen on the main game camera. Read at export and live snapshot time.</summary>
    [DisallowMultipleComponent, RequireComponent(typeof(Camera)), AddComponentMenu("PolySpecs/Game Screen")]
    public sealed class PolyScreen : MonoBehaviour
    {
        /// <summary>Panel width divided by height. A nonzero BuildOptions.displayAspect overrides this value.</summary>
        [Range(.1f,10f)] public float aspectRatio=1.6f;
        /// <summary>Panel distance in metres. A nonzero BuildOptions.screenDistance overrides this value.</summary>
        [Range(.25f,5f)] public float distanceMeters=.55f;
        /// <summary>Panel width in metres. Zero fits the distance and aspect. A positive BuildOptions.screenWidth overrides this value.</summary>
        [Tooltip("Leave at 0 to fit the aspect and distance. For a fixed width, enter 0.1–3 metres.")]
        [Min(0)] public float widthMeters;
        /// <summary>Allow tracked index fingertips to poke the game screen when the build profile also enables pokes.</summary>
        public bool allowPoke=true;
        /// <summary>Preserve alpha on the game panel, even when a camera clears to a solid color.</summary>
        [Tooltip("Blend the game surface over the room. Set a solid-color camera background with alpha zero for a transparent overlay.")]
        public bool transparentScreen;
        /// <summary>Use both hands as pointers when the build uses adaptive controls. Turn off for automatic movement controls.</summary>
        public bool pointerOnly=true;
    }
}
