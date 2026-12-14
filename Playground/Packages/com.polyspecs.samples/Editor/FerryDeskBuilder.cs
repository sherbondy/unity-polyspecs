using System;
using UnityEditor;
using UnityEngine;
using UnityEngine.UIElements;
using Object = UnityEngine.Object;

namespace PolySpecs.Arcade.Editor
{
    public static partial class ArcadeBuilder
    {
        [MenuItem("Tools/PolySpecs/Samples/Ferry Desk")]
        static void FerryDeskMenu() => TicketOffice();

        /// <summary>Create a ticket desk with a UI Toolkit form, a virtual list and two palettes.</summary>
        public static string TicketOffice()
        {
            const string folder = "Packages/com.polyspecs.samples/Runtime/FerryDesk/";
            var tree = AssetDatabase.LoadAssetAtPath<VisualTreeAsset>(folder + "FerryDesk.uxml");
            var day = AssetDatabase.LoadAssetAtPath<StyleSheet>(folder + "Daylight.uss");
            var night = AssetDatabase.LoadAssetAtPath<StyleSheet>(folder + "Dusk.uss");
            if (!tree || !day || !night)
                throw new InvalidOperationException("Import the sample package with its Ferry Desk UXML and both style sheets.");

            var root = StartScene("Ferry Desk").gameObject;
            Object.DestroyImmediate(root.GetComponent<PolyVolume>());
            var camera = Camera.main;
            camera.orthographic = true;
            camera.orthographicSize = 3;
            camera.aspect = 18f / 11f;
            camera.backgroundColor = C("0D1C2C");
            var screen = camera.gameObject.AddComponent<PolyScreen>();
            screen.aspectRatio = 18f / 11f;
            var settings = ScriptableObject.CreateInstance<PanelSettings>();
            settings.referenceResolution = new Vector2Int(1080, 660);
            settings.scaleMode = PanelScaleMode.ScaleWithScreenSize;
            settings.screenMatchMode = PanelScreenMatchMode.Expand;
            AssetDatabase.CreateAsset(settings, dir + "/Service.asset");
            root.SetActive(false);
            var panel = root.AddComponent<UIDocument>();
            panel.panelSettings = settings;
            panel.visualTreeAsset = tree;
            root.AddComponent<FerryDesk>().Daylight = day;
            root.SetActive(true);
            return Save("Ferry Desk");
        }
    }
}
