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
        static int RendererSlot(Camera camera)
        {
            var extra=camera?camera.GetComponents<Behaviour>().FirstOrDefault(c=>c&&c.GetType().FullName=="UnityEngine.Rendering.Universal.UniversalAdditionalCameraData"):null;
            int index=-1;
            if(extra)
            {
                using var state=new SerializedObject(extra);
                index=state.FindProperty("m_RendererIndex")?.intValue??-1;
            }
            return index;
        }
        internal static Object RendererData(Camera camera)
        {
            var pipeline=GraphicsSettings.currentRenderPipeline;
            if(!pipeline)return null;
            using var settings=new SerializedObject(pipeline);
            var renderers=settings.FindProperty("m_RendererDataList");
            if(renderers==null||!renderers.isArray||renderers.arraySize==0)return null;
            int index=RendererSlot(camera);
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
        // The 2D renderer builds its own SortingSettings. Even Default
        // means camera projection here, independent of the camera's stored
        // transparencySortMode. Preserve slots for SetRenderer at runtime.
        static JObject RendererSorting(RenderPipelineAsset pipeline)
        {
            if(!pipeline)return null;
            using var settings=new SerializedObject(pipeline);
            var renderers=settings.FindProperty("m_RendererDataList");
            if(renderers==null||!renderers.isArray||renderers.arraySize==0)return null;
            var slots=new JArray();
            bool found=false;
            for(int i=0;i<renderers.arraySize;i++){
                var asset=renderers.GetArrayElementAtIndex(i).objectReferenceValue;
                if(!asset){slots.Add(JValue.CreateNull());continue;}
                using var renderer=new SerializedObject(asset);
                var mode=renderer.FindProperty("m_TransparencySortMode");
                if(mode==null){slots.Add(JValue.CreateNull());continue;}
                var entry=new JObject{{"mode",mode.intValue}};
                if(mode.intValue==(int)TransparencySortMode.CustomAxis)
                    entry["axis"]=V(renderer.FindProperty("m_TransparencySortAxis")?.vector3Value??Vector3.up);
                slots.Add(entry);
                found=true;
            }
            return found?new JObject{{"index",settings.FindProperty("m_DefaultRendererIndex")?.intValue??0},{"slots",slots}}:null;
        }

        static void SortDistance(Camera camera,JObject projection)
        {
            var sorting=RendererSorting(GraphicsSettings.currentRenderPipeline);
            if(sorting!=null)projection["rendererSorting"]=sorting;
            var index=RendererSlot(camera);
            if(index>=0)projection["rendererIndex"]=index;
            if(camera.transparencySortMode!=TransparencySortMode.Default)
                projection["sortMode"]=(int)camera.transparencySortMode;
            if(camera.transparencySortAxis!=Vector3.forward)projection["sortAxis"]=V(camera.transparencySortAxis);
            if(GraphicsSettings.transparencySortMode!=TransparencySortMode.Default){
                projection["graphicsSortMode"]=(int)GraphicsSettings.transparencySortMode;
                if(GraphicsSettings.transparencySortMode==TransparencySortMode.CustomAxis)
                    projection["graphicsSortAxis"]=V(GraphicsSettings.transparencySortAxis);
            }
        }
    }
}
