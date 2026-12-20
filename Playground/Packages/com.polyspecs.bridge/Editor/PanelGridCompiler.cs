using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UIE=UnityEngine.UIElements;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
#if UNITY_6000_7_OR_NEWER
        static JArray GridTracks(IEnumerable<UIE.GridTrackSize> entries)
        {
            if(entries==null)return new JArray();
            var result=new JArray();
            foreach(var item in entries){
                if(result.Count>=4096)throw new NotSupportedException("A panel grid can contain at most 4,096 tracks per axis.");
                result.Add(new JObject{
                    {"$struct",true},{"$type","UIElements.GridTrackSize"},
                    {"kind",item.isMinmax?1:item.isFitContent?2:item.isAutoFill?3:item.isAutoFit?4:0},
                    {"minUnit",(int)item.minUnit},{"maxUnit",(int)item.maxUnit},
                    {"minValue",item.minValue},{"maxValue",item.maxValue}
                });
            }
            return result;
        }

        static JArray GridLine(UIE.GridLine value)=>new JArray(value.line,value.span);

        static void GridProperties(JObject node,UIE.IResolvedStyle s,UIE.IStyle style=null)
        {
            node["gridColumnStart"]=GridLine(s.gridColumnStart);
            node["gridColumnEnd"]=GridLine(s.gridColumnEnd);
            node["gridRowStart"]=GridLine(s.gridRowStart);
            node["gridRowEnd"]=GridLine(s.gridRowEnd);
            node["gridAutoFlow"]=(int)s.gridAutoFlow;
            node["justifyItems"]=(int)s.justifyItems;
            node["justifySelf"]=(int)s.justifySelf;
            node["gridAutoColumns"]=GridTracks(s.gridAutoColumns);
            node["gridAutoRows"]=GridTracks(s.gridAutoRows);
            // Inline C# can pass whole tracks directly. For the initial
            // UXML snapshot, the resolved template is in pixels. A runtime
            // sheet overrides it with its original repeat and track units.
            IEnumerable<UIE.GridTrackSize> columns=style?.gridTemplateColumns.value;
            IEnumerable<UIE.GridTrackSize> rows=style?.gridTemplateRows.value;
            node["gridTemplateColumns"]=GridTracks(columns??s.gridTemplateColumns?.Select(UIE.GridTrackSize.Pixels));
            node["gridTemplateRows"]=GridTracks(rows??s.gridTemplateRows?.Select(UIE.GridTrackSize.Pixels));
        }

        void CaptureGrid(UIE.VisualElement item,JObject node)
        {
            var s=item.resolvedStyle;
            var parent=item.hierarchy.parent;
            if(s.display!=UIE.DisplayStyle.Grid&&parent?.resolvedStyle.display!=UIE.DisplayStyle.Grid&&
                s.gridColumnStart.isAuto&&s.gridColumnEnd.isAuto&&s.gridRowStart.isAuto&&s.gridRowEnd.isAuto)return;
            data["panelGrid"]=true;
            GridProperties(node,s,item.style);
            if(parent?.resolvedStyle.display==UIE.DisplayStyle.Grid){
                var p=parent.resolvedStyle;
                bool Stretch(UIE.Align self,UIE.Align ancestor)=>
                    (self==UIE.Align.Auto?ancestor:self) is UIE.Align.Auto or UIE.Align.Stretch;
                node["gridStretched"]=new JArray(Stretch(s.justifySelf,p.justifyItems),Stretch(s.alignSelf,p.alignItems));
            }
        }
#endif
    }
}
