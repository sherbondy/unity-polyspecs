using UnityEngine;

namespace PolySpecs
{
    /// <summary>Describe a two-texture full-screen material pass for a standalone game screen.</summary>
    /// <remarks>Put this component on the main camera alongside the script that calls Graphics.Blit in OnRenderImage.
    /// The mapping applies to the named shader and its first pass. The Unity shader source stays in the project.</remarks>
    [DisallowMultipleComponent, RequireComponent(typeof(Camera)), AddComponentMenu("PolySpecs/Screen Image Pass")]
    public sealed class PolyImagePass : MonoBehaviour
    {
        /// <summary>Choose how source coordinates map onto the full screen.</summary>
        public enum Sampling
        {
            /// <summary>Use the entire source image.</summary>
            Stretch,
            /// <summary>Keep the source width and center its vertical crop.</summary>
            MatchWidth,
            /// <summary>Keep the source height and center its horizontal crop.</summary>
            MatchHeight,
            /// <summary>Fill the screen and crop the longer dimension.</summary>
            Cover
        }

        /// <summary>The Unity shader passed to Graphics.Blit on the main game camera.</summary>
        public Shader shader;

        /// <summary>Texture property for the background. An empty name uses the incoming game camera image.</summary>
        public string background = "";

        /// <summary>Optional texture property for the foreground, drawn with straight alpha.</summary>
        public string overlay = "";

        /// <summary>Map each texture to the game screen. Sample outside the crop with clamped UVs.</summary>
        public Sampling sampling;
    }
}
