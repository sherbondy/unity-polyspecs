using System;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;
using UIE=UnityEngine.UIElements;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        int PanelTypeface(Font font)
        {
            if(!font||!Standalone)return -1;
            string path=AssetDatabase.GetAssetPath(font);
            if(!path.StartsWith("Assets/",StringComparison.Ordinal)&&
                !path.StartsWith("Packages/",StringComparison.Ordinal))return -1;
            if(AssetImporter.GetAtPath(path) is TrueTypeFontImporter source&&!source.includeFontData)return -1;
            data["panelSurfaces"]=true;
            data["painter"]=true;
            data["panelMetrics"]=data["panelSelection"]=true;
            panelTypefaces.Add(font);
            worldFaces.Add(font);
            return Face(font);
        }

        // A static TextCore atlas can keep the source GUID only in Editor
        // metadata. Use it for shaping when the importer permits embedding.
        // Keep the player-visible source property independent of this lookup.
        static Font PanelSource(UnityEngine.TextCore.Text.FontAsset asset)
        {
            if(!asset)return null;
            if(asset.sourceFontFile)return asset.sourceFontFile;
            var guid=new SerializedObject(asset).FindProperty("m_SourceFontFileGUID")?.stringValue;
            string path=string.IsNullOrEmpty(guid)?"":AssetDatabase.GUIDToAssetPath(guid);
            return string.IsNullOrEmpty(path)?null:AssetDatabase.LoadAssetAtPath<Font>(path);
        }
        bool CapturePanelFont(ScriptableObject asset,JObject fields,string path)
        {
            if(asset.GetType()!=typeof(UnityEngine.TextCore.Text.FontAsset))return false;
            var face=(UnityEngine.TextCore.Text.FontAsset)asset;
            var index=PanelTypeface(PanelSource(face));
            if(index>=0){
                fields["panelSource"]=new JObject{{"$font",index}};
                if(face.sourceFontFile)fields["m_SourceFontFile"]=new JObject{{"$font",index}};
            }else{
                report.Warn("PS195",path,"Font asset "+asset.name+" has no embeddable source face. Check the fallback typeface and glyph coverage in Preview.");
            }
            return true;
        }

        void CapturePanelText(UIE.TextElement label,JObject node)
        {
            var style=label.resolvedStyle;
            var face=style.unityFontDefinition;
            var font=face.font?face.font:face.fontAsset?PanelSource(face.fontAsset):style.unityFont;
            if(Standalone&&face.fontAsset&&face.fontAsset.GetType()==typeof(UnityEngine.TextCore.Text.FontAsset)&&
                AssetDatabase.Contains(face.fontAsset)&&AssetDatabase.GetAssetPath(face.fontAsset).StartsWith("Assets/",StringComparison.Ordinal))
                node["panelFontAsset"]=Reference(face.fontAsset,label.name+"/font");
            var index=PanelTypeface(font);
            if(index>=0){
                node["panelFont"]=index;
                if(style.fontSize>0&&style.fontSize<=256)worldSizes.Add(Mathf.RoundToInt(style.fontSize));
                worldStyles|=style.unityFontStyleAndWeight!=FontStyle.Normal;
                foreach(char c in label.text??string.Empty)
                    if(c>=127&&!char.IsSurrogate(c)&&worldLetters.Count<1024)worldLetters.Add(c);
            }
            if(float.IsFinite(style.letterSpacing)&&style.letterSpacing!=0)node["letterSpacing"]=style.letterSpacing;
            if(float.IsFinite(style.wordSpacing)&&style.wordSpacing!=0)node["wordSpacing"]=style.wordSpacing;
            if(float.IsFinite(style.unityParagraphSpacing)&&style.unityParagraphSpacing!=0)node["unityParagraphSpacing"]=style.unityParagraphSpacing;
        }

        void EnablePanelCurves()
        {
            data["panelCurves"]=data["panelMeshes"]=data["painter"]=data["buffers"]=true;
        }
#if UNITY_6000_7_OR_NEWER
        static JArray SavedCurvature(UIE.Curvature curve)=>curve==UIE.Curvature.None()?new JArray():
            new JArray(curve.x.value,(int)curve.x.unit,curve.y.value,(int)curve.y.unit);
#endif
        void CaptureSurface(UIE.VisualElement element,JObject node)
        {
            var style=element.resolvedStyle;
            if(element is UIE.TextElement label)CapturePanelText(label,node);
#if UNITY_6000_7_OR_NEWER
            if(style.unityCurvature!=UIE.Curvature.None()){
                EnablePanelCurves();
                node["unityCurvature"]=SavedCurvature(style.unityCurvature);
            }
            var gradient=style.backgroundImage.gradient;
            if(!gradient.IsEmpty()){
                data["panelSurfaces"]=true;
                node["gradient"]=SavedGradient(gradient);
                node["tint"]=V(style.unityBackgroundImageTintColor);
            }
            var shadow=style.boxShadow;
            if(shadow.color.a>0){
                data["panelSurfaces"]=true;
                node["boxShadow"]=SavedShadow(shadow);
            }
            if(style.zIndex.keyword==UIE.StyleKeyword.Undefined){
                node["zIndex"]=style.zIndex.value;
                data["panelSurfaces"]=true;
            }
#endif
        }
#if UNITY_6000_7_OR_NEWER
        static JObject SavedGradient(UIE.BackgroundGradient g)
        {
            // USS retains unspecified positions and directions to corners.
            // They cannot be resolved in pixels until the element is laid out.
            var corner=typeof(UIE.BackgroundGradient).GetField("m_AngleIsToCorner",StyleMembers);
            var auto=typeof(UIE.BackgroundGradientStop).GetField("m_PositionIsAuto",StyleMembers);
            return new JObject{
                {"type",(int)g.type},{"angle",g.angle},{"corner",corner?.GetValue(g) is true},
                {"shape",(int)g.shape},{"size",(int)g.size},{"position",V(g.position)},
                {"stops",new JArray(g.stops.Select(stop=>new JObject{
                    {"color",V(stop.color)},{"position",float.IsFinite(stop.position)?stop.position:0f},
                    {"positionIsPercent",stop.positionIsPercent},{"auto",auto?.GetValue(stop) is true}
                }))}
            };
        }
        static JObject SavedShadow(UIE.BoxShadow value)=>new JObject{
            {"color",V(value.color)},{"offset",V(value.offset)},{"blurRadius",value.blurRadius},
            {"spreadRadius",value.spreadRadius},{"inset",value.inset}
        };
#endif
    }
}
