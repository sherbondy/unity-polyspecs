using UnityEditor;
using UnityEngine;
using UnityEngine.UIElements;

namespace PolySpecs.Arcade.Editor
{
    public static partial class ArcadeBuilder
    {
        [MenuItem("Tools/PolySpecs/Samples/Sky Dial")]
        static void SkyDialMenu() => Observatory();

        /// <summary>Build a two-control UI Toolkit game on an automatically sized spatial panel.</summary>
        public static string Observatory()
        {
            var root = StartScene("Sky Dial").gameObject;
            Object.DestroyImmediate(root.GetComponent<PolyVolume>());
            var camera = Camera.main;
            camera.orthographic = true;
            camera.orthographicSize = 3;
            camera.aspect = 1.6f;
            camera.backgroundColor = C("091020");
            var screen = camera.gameObject.AddComponent<PolyScreen>();
            screen.aspectRatio = 1.6f;
            var settings = ScriptableObject.CreateInstance<PanelSettings>();
            settings.referenceResolution = new Vector2Int(960,600);
            settings.scaleMode = PanelScaleMode.ScaleWithScreenSize;
            settings.screenMatchMode = PanelScreenMatchMode.Expand;
            AssetDatabase.CreateAsset(settings, dir + "/Observatory.asset");
            root.SetActive(false);
            root.AddComponent<UIDocument>().panelSettings = settings;
            root.AddComponent<SkyDial>();
            root.SetActive(true);
            return Save("Sky Dial");
        }
    }
}
