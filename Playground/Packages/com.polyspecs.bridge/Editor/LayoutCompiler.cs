using System;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        // Preserve the measured geometry as the initial state. The runtime
        // evaluates dirty subtrees when content changes or a prefab is added.
        void CaptureLayout(JObject ui,RectTransform rect,string path)
        {
            if(!Standalone)return;
            ui["anchorMin"]=V(rect.anchorMin);
            ui["anchorMax"]=V(rect.anchorMax);
            var layout=new JObject();
            if(rect.TryGetComponent<LayoutElement>(out var e))
            {
                layout["element"]=new JObject{
                    {"enabled",e.enabled},{"ignoreLayout",e.ignoreLayout},{"layoutPriority",e.layoutPriority},
                    {"minWidth",e.minWidth},{"minHeight",e.minHeight},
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
            if(rect.TryGetComponent<Graphic>(out var graphic)&&graphic is ILayoutElement intrinsic)
            {
                try{
                    ui["intrinsic"]=new JArray(intrinsic.minWidth,intrinsic.preferredWidth,intrinsic.flexibleWidth,
                        intrinsic.minHeight,intrinsic.preferredHeight,intrinsic.flexibleHeight,intrinsic.layoutPriority);
                }
                catch(Exception ex){
                    report.Warn("PS230",path,"Graphic did not provide intrinsic size. Set a LayoutElement. "+ex.Message);
                }
            }
            if(!layout.HasValues)return;
            ui["layout"]=layout;
            data["layout"]=true;
        }
    }
}
