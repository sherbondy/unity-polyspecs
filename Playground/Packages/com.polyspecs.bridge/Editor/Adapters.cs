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

    internal interface ISceneAdapter
    {
        // An adapter consumes a component only after creating an explicit portable
        // representation or reporting a diagnostic. Live mode never transmits code.
        bool Capture(Component component,JObject node,SceneCompiler scene,string path);
    }
}
