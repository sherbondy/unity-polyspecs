using System.Runtime.CompilerServices;
using Newtonsoft.Json.Linq;
using UnityEngine;

[assembly: InternalsVisibleTo("PolySpecs.XR.Editor")]
[assembly: InternalsVisibleTo("PolySpecs.Checks.Editor")]

namespace PolySpecs.Editor
{
    // Searches shared by the scene exporter and setup menus. In a multi-scene
    // session a setup action must only reuse objects in the active scene.
    internal static class SceneObjects
    {
        internal static T[] Loaded<T>(FindObjectsInactive inactive=FindObjectsInactive.Exclude) where T:Component
        {
#if UNITY_6000_7_OR_NEWER
            return Object.FindObjectsByType<T>(inactive);
#else
            return Object.FindObjectsByType<T>(inactive,FindObjectsSortMode.None);
#endif
        }

        internal static T Active<T>() where T:Component=>InScene<T>(UnityEngine.SceneManagement.SceneManager.GetActiveScene());

        internal static T InScene<T>(UnityEngine.SceneManagement.Scene scene) where T:Component
        {
            if(!scene.IsValid()||!scene.isLoaded)return null;
            foreach(var root in scene.GetRootGameObjects()){
                if(!root.activeInHierarchy)continue;
                foreach(var component in root.GetComponentsInChildren<T>())
                    if(((component.hideFlags|component.gameObject.hideFlags)&HideFlags.DontSave)==0)return component;
            }
            return null;
        }
    }

    // Retain authored values for older projects and live Play Mode changes.
    // Manual SyncTransforms and GPU occlusion do not expose these settings.
    internal static class LegacySceneSettings
    {
#pragma warning disable CS0618
        internal static bool AutoSync3D=>Physics.autoSyncTransforms;
        internal static bool AutoSync2D=>Physics2D.autoSyncTransforms;
        internal static bool Occlusion(Camera camera)=>camera.useOcclusionCulling;
        internal static bool DynamicOcclusion(Renderer renderer)=>renderer.allowOcclusionWhenDynamic;
        internal static bool StaticFont(UnityEngine.TextCore.Text.FontAsset font)=>
            font.atlasPopulationMode==UnityEngine.TextCore.Text.AtlasPopulationMode.Static;
#pragma warning restore CS0618
    }

    // A package can retain its own player code while keeping the platform
    // input and rendering boundary at specific components. Registration
    // runs before scene traversal so the first serialized reference and
    // dynamic AddComponent calls see the same implementation.
    internal interface IPlayerLibrary
    {
        void Configure(SceneCompiler scene);
    }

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
