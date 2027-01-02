using System;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        // Use Unity's own managed coordinate and anchor algorithms. In
        // particular the 6.7 corner overloads write to the caller's span,
        // which may be a slice or stack storage, not a detached JS array.
        static bool RectBody(System.Reflection.MethodBase method)
        {
            // The one-argument overload resolves Camera.main each call.
            // Unity projects all four corners unless the canvas is an
            // overlay or no camera was supplied. Keep both player bodies.
            if(method.DeclaringType==typeof(RectTransformUtility)&&method.Name=="GetScreenRect")return true;
            if(method.DeclaringType!=typeof(RectTransform))return false;
            return method.Name is "GetRectInParentSpace" or "GetParentSize" or
                "GetLocalLeft" or "GetLocalRight" or "GetLocalTop" or "GetLocalBottom" or
                "SetLocalLeft" or "SetLocalRight" or "SetLocalTop" or "SetLocalBottom" or
                "SetAnchors" or "SetPivotAndAnchors" or "GetWorldRect" or "Contains" ||
                method.Name is "GetLocalCorners" or "GetWorldCorners" &&
                method.GetParameters().Length==1&&method.GetParameters()[0].ParameterType==typeof(Span<Vector3>);
        }

        internal bool UsesLayoutCallbacks {get;private set;}
        // Ask the same component query machinery used by GameObject for
        // ordering and assignability. Marker interfaces have no method slot.
        internal void LayoutQueries()
        {
            RequestQuery(typeof(ILayoutElement));
            RequestQuery(typeof(ILayoutIgnorer));
            RequestQuery(typeof(ILayoutGroup));
            RequestQuery(typeof(ILayoutController));
            RequestContract(typeof(ILayoutSelfController));
        }
        void RegisterLayout(Type type,JObject hooks)
        {
            if(type.IsInterface||!typeof(Component).IsAssignableFrom(type))return;
            var methods=new JObject();
            foreach(var contract in new[]{typeof(ILayoutElement),typeof(ILayoutIgnorer),typeof(ILayoutController)}){
                var actual=ResolveContract(type,contract);
                if(actual==null)continue;
                var map=type.GetInterfaceMap(actual);
                for(int i=0;i<map.TargetMethods.Length;i++){
                    var target=map.TargetMethods[i];
                    if(scripts.Contains(target.DeclaringType.Assembly))
                        methods[map.InterfaceMethods[i].Name]=Id(target);
                }
            }
            if(!methods.HasValues)return;
            hooks["$layout"]=methods;
            LayoutQueries();
            UsesLayoutCallbacks=MeasuresLayout=true;
        }
    }

    internal sealed partial class SceneCompiler
    {
        // Preserve the measured geometry as the initial state. The runtime
        // evaluates dirty subtrees when content changes or a prefab is added.
        void CaptureLayout(JObject ui,RectTransform rect,string path)
        {
            if(!Standalone)return;
            ui["anchorMin"]=V(rect.anchorMin);
            ui["anchorMax"]=V(rect.anchorMax);
#if UNITY_6000_7_OR_NEWER
            if(rect.sendChildDimensionsChange)ui["sendChildDimensionsChange"]=true;
#endif
            var layout=new JObject();
            if(rect.TryGetComponent<LayoutElement>(out var e))
            {
                layout["element"]=new JObject{
                    {"enabled",e.enabled},{"ignoreLayout",e.ignoreLayout},{"layoutPriority",e.layoutPriority},
                    {"minWidth",e.minWidth},{"minHeight",e.minHeight},
#if UNITY_6000_7_OR_NEWER
                    {"maxWidth",e.maxWidth},{"maxHeight",e.maxHeight},
#endif
                    {"preferredWidth",e.preferredWidth},{"preferredHeight",e.preferredHeight},
                    {"flexibleWidth",e.flexibleWidth},{"flexibleHeight",e.flexibleHeight}};
            }
            if(rect.TryGetComponent<LayoutGroup>(out var group))
            {
                var padding=group.padding;
                var spec=new JObject{
                    {"enabled",group.enabled},{"childAlignment",(int)group.childAlignment},
                    {"padding",new JArray(padding.left,padding.right,padding.top,padding.bottom)}};
                if(group is HorizontalOrVerticalLayoutGroup linear)
                {
                    spec["axis"]=linear is VerticalLayoutGroup?1:0;
                    spec["spacing"]=linear.spacing;
                    spec["reverseArrangement"]=linear.reverseArrangement;
                    spec["childControlWidth"]=linear.childControlWidth;
                    spec["childControlHeight"]=linear.childControlHeight;
                    spec["childScaleWidth"]=linear.childScaleWidth;
                    spec["childScaleHeight"]=linear.childScaleHeight;
                    spec["childForceExpandWidth"]=linear.childForceExpandWidth;
                    spec["childForceExpandHeight"]=linear.childForceExpandHeight;
                    layout["group"]=spec;
                }
                else if(group is GridLayoutGroup grid)
                {
                    spec["axis"]=2;
                    spec["cellSize"]=V(grid.cellSize);
                    spec["spacing"]=V(grid.spacing);
                    spec["startAxis"]=(int)grid.startAxis;
                    spec["startCorner"]=(int)grid.startCorner;
                    spec["constraint"]=(int)grid.constraint;
                    spec["constraintCount"]=grid.constraintCount;
                    layout["group"]=spec;
                }
                else report.Warn("PS230",path,"Custom layout group keeps its captured arrangement.");
            }
            if(rect.TryGetComponent<ContentSizeFitter>(out var fitter))
                layout["fit"]=new JObject{{"enabled",fitter.enabled},{"horizontalFit",(int)fitter.horizontalFit},{"verticalFit",(int)fitter.verticalFit}};
            if(rect.TryGetComponent<AspectRatioFitter>(out var ratio))
                layout["aspect"]=new JObject{{"enabled",ratio.enabled},{"aspectMode",(int)ratio.aspectMode},{"aspectRatio",ratio.aspectRatio}};
            // A LayoutElement may only override one axis. Store the graphic's
            // own values separately for the other axis and for disabled overrides.
            if(rect.TryGetComponent<Graphic>(out var graphic)&&graphic is ILayoutElement intrinsic&&
                !scripts.Compiles(graphic.GetType()))
            {
                try{
                    ui["intrinsic"]=new JArray(intrinsic.minWidth,intrinsic.preferredWidth,intrinsic.flexibleWidth,
                        intrinsic.minHeight,intrinsic.preferredHeight,intrinsic.flexibleHeight,intrinsic.layoutPriority);
#if UNITY_6000_7_OR_NEWER
                    float width=intrinsic.maxWidth,height=intrinsic.maxHeight;
                    if(!float.IsPositiveInfinity(width)||!float.IsPositiveInfinity(height)){
                        var bounds=(JArray)ui["intrinsic"];
                        bounds.Add(float.IsFinite(width)?new JValue(width):JValue.CreateNull());
                        bounds.Add(float.IsFinite(height)?new JValue(height):JValue.CreateNull());
                    }
#endif
                }
                catch(Exception ex){
                    report.Warn("PS230",path,"Graphic did not provide intrinsic size. Set a LayoutElement. "+ex.Message);
                }
            }
            if(!layout.HasValues)return;
            scripts.LayoutQueries();
            ui["layout"]=layout;
            data["layout"]=true;
        }
    }
}
