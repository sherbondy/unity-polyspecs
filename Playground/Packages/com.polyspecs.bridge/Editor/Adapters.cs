using System.Runtime.CompilerServices;
using Newtonsoft.Json.Linq;
using UnityEngine;

[assembly: InternalsVisibleTo("PolySpecs.XR.Editor")]
[assembly: InternalsVisibleTo("PolySpecs.Checks.Editor")]

namespace PolySpecs.Editor
{
    internal interface ISceneFinalizer
    {
        void Complete(SceneCompiler scene);
    }
    internal interface IAssetAdapter
    {
        // Claim an SDK-owned ScriptableObject without importing its implementation.
        bool CaptureAsset(ScriptableObject asset,JObject fields,SceneCompiler scene,string path);
    }

    internal interface IViewAdapter
    {
        // A view effect can use a MeshRenderer as its carrier. Keep the
        // components for scripts but avoid drawing an unshaded screen quad.
        bool Replaces(MeshRenderer renderer);
        JToken CaptureSettings(object value,SceneCompiler scene,string path);
    }

    internal interface ISceneAdapter
    {
        // An adapter consumes a component only after creating an explicit portable
        // representation or reporting a diagnostic. Live mode never transmits code.
        bool Capture(Component component,JObject node,SceneCompiler scene,string path);
    }
}
