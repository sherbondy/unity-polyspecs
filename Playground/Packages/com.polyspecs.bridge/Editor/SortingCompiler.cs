using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        void SortingCatalog()
        {
            if(data["sorting"]==null)
                data["sorting"]=new JArray(SortingLayer.layers.Select(l=>new JArray(l.id,l.name,l.value)));
        }
        void CaptureSorting(GameObject go,JObject node)
        {
            if(!go.TryGetComponent<SortingGroup>(out var group))return;
            SortingCatalog();
            node["sortingGroup"]=new JObject{{"layer",SortingLayer.GetLayerValueFromID(group.sortingLayerID)},
                {"order",group.sortingOrder},{"root",group.sortAtRoot},{"enabled",group.enabled}};
        }
        // Renderer2DData keeps the distance settings on its renderer asset.
        // Use the camera's selected renderer without taking a URP dependency.
        internal static Object RendererData(Camera camera)
        {
            var pipeline=GraphicsSettings.currentRenderPipeline;
            if(!pipeline)return null;
            using var settings=new SerializedObject(pipeline);
            var renderers=settings.FindProperty("m_RendererDataList");
            if(renderers==null||!renderers.isArray||renderers.arraySize==0)return null;
            var extra=camera?camera.GetComponents<Behaviour>().FirstOrDefault(c=>c&&c.GetType().FullName=="UnityEngine.Rendering.Universal.UniversalAdditionalCameraData"):null;
            int index=-1;
            if(extra)
            {
                using var state=new SerializedObject(extra);
                index=state.FindProperty("m_RendererIndex")?.intValue??-1;
            }
            if(index<0||index>=renderers.arraySize)index=settings.FindProperty("m_DefaultRendererIndex")?.intValue??0;
            return index>=0&&index<renderers.arraySize?renderers.GetArrayElementAtIndex(index).objectReferenceValue:null;
        }
        internal static int? CameraTextureLayer(Camera camera)
        {
            var asset=RendererData(camera);
            if(!asset)return null;
            using var source=new SerializedObject(asset);
            if(source.FindProperty("m_UseCameraSortingLayersTexture")?.boolValue!=true)return null;
            int? id=source.FindProperty("m_CameraSortingLayersTextureBound")?.intValue;
            if(!id.HasValue||!SortingLayer.IsValid(id.Value))return null;
            return SortingLayer.GetLayerValueFromID(id.Value);
        }
        static void SortDistance(Camera camera,JObject projection)
        {
            var mode=camera.transparencySortMode;
            var axis=camera.transparencySortAxis;
            var asset=RendererData(camera);
            if(asset&&mode==TransparencySortMode.Default)
            {
                using var renderer=new SerializedObject(asset);
                mode=(TransparencySortMode)(renderer.FindProperty("m_TransparencySortMode")?.intValue??0);
                axis=renderer.FindProperty("m_TransparencySortAxis")?.vector3Value??axis;
            }
            if(mode==TransparencySortMode.Default&&GraphicsSettings.transparencySortMode!=TransparencySortMode.Default)
            {
                mode=GraphicsSettings.transparencySortMode;
                axis=GraphicsSettings.transparencySortAxis;
            }
            if(mode!=TransparencySortMode.Default)projection["sortMode"]=(int)mode;
            if(mode==TransparencySortMode.CustomAxis||axis!=Vector3.forward)projection["sortAxis"]=V(axis);
        }
    }
}
