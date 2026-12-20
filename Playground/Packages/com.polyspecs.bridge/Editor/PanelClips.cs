using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;
using UIE=UnityEngine.UIElements;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        // PanelRenderer paths select UXML elements, while reusable UI
        // animation clips address the same style channels on one element.
        bool PanelProperty(string s)
        {
            if(string.IsNullOrEmpty(s))return false;
            int dot=s.IndexOf('.');
            string key=dot<0?s:s.Substring(0,dot),suffix=dot<0?"":s.Substring(dot+1);
            if(key=="BoxShadow")data["panelSurfaces"]=true;
            return key switch {
                "BoxShadow"=>suffix is "blurRadius" or "spreadRadius" or "offset.x" or "offset.y" or
                    "color.r" or "color.g" or "color.b" or "color.a",
                "TextShadow"=>suffix is "blurRadius" or "offset.x" or "offset.y" or
                    "color.r" or "color.g" or "color.b" or "color.a",
                "Scale"=>suffix is "x" or "y" or "z",
                "Translate" or "TransformOrigin"=>suffix is "x.value" or "y.value" or "x.unit" or "y.unit" or "z",
                "Rotate"=>suffix is "" or "value",
                "Opacity" or "FlexGrow" or "FlexShrink" or "UnityTextOutlineWidth" or
                "BorderLeftWidth" or "BorderRightWidth" or "BorderTopWidth" or "BorderBottomWidth"=>suffix=="",
                "BackgroundColor" or "Color" or "UnityTextOutlineColor" or "UnityBackgroundImageTintColor" or
                "BorderTopColor" or "BorderRightColor" or "BorderBottomColor" or "BorderLeftColor"=>suffix is "r" or "g" or "b" or "a",
                "Width" or "Height" or "Left" or "Right" or "Top" or "Bottom" or "FontSize" or "MinWidth" or "MaxWidth" or
                "MinHeight" or "MaxHeight" or "FlexBasis" or "LetterSpacing" or "ColumnGap" or "RowGap" or "MarginLeft" or "MarginRight" or "MarginTop" or "MarginBottom" or
                "PaddingTop" or "PaddingLeft" or "PaddingBottom" or "PaddingRight" or "BorderTopLeftRadius" or
                "BorderTopRightRadius" or "BorderBottomLeftRadius" or "BorderBottomRightRadius"=>suffix is "" or "value" or "unit",
                _=>false
            };
        }
        JArray PanelClips(){
            if(data["panelClips"] is JArray clips)return clips;
            var result=new JArray();
            data["panelClips"]=result;
            Toolkit();
            return result;
        }
        string PanelKey(string source){
            int separator=source.LastIndexOf('/');
            if(separator<1||!PanelProperty(source.Substring(separator+1)))return null;
            var path=source.Substring(0,separator).Split('/');
            if(path.Any(part=>part.Length<2||part[0]!='#'))return null;
            PanelClips();
            return "panel:"+source;
        }

#if UNITY_6000_7_OR_NEWER
        readonly Dictionary<UIE.UIAnimationClip,int> uiClipIds=new Dictionary<UIE.UIAnimationClip,int>();
        JToken UIClipReference(UIE.UIAnimationClip asset,string path)
        {
            if(uiClipIds.TryGetValue(asset,out int index))return new JObject{{"$uiClip",index}};
            using var so=new SerializedObject(asset);
            var clip=so.FindProperty("m_AnimationClip")?.objectReferenceValue as AnimationClip;
            var tracks=new JArray();
            var library=PanelClips();
            if(!clip||library.Count>=2048)
                throw new NotSupportedException("Assign a valid UI Animation Clip and keep at most 2,048 in one bundle.");
            foreach(var binding in AnimationUtility.GetCurveBindings(clip)){
                string key=binding.propertyName;
                if(binding.type!=typeof(UIE.UIAnimationClip)||!string.IsNullOrEmpty(binding.path)||!PanelProperty(key)){
                    report.Warn("PS118",path,asset.name+" skips UI Animation Clip channel "+key+".");
                    continue;
                }
                var curve=AnimationUtility.GetEditorCurve(clip,binding);
                if(curve==null||curve.length==0)continue;
                tracks.Add(new JObject{{"key",key},{"curve",CurveData.Curve(curve)}});
            }
            data["curves"]=true;
            index=library.Count;
            uiClipIds.Add(asset,index);
            library.Add(new JObject{{"name",asset.name},{"length",clip.length},{"tracks",tracks}});
            return new JObject{{"$uiClip",index}};
        }
#endif
    }
}
