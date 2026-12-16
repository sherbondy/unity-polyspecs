using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    // uGUI and world text share advances, break metrics and face identity.
    // The separate TextCore pass collects embeddable faces for FontEngine.
    internal sealed partial class SceneCompiler
    {
        readonly List<Font> typefaces=new List<Font>();
        int Face(Font font)
        {
            if(!font)return -1;
            int index=typefaces.IndexOf(font);
            if(index>=0)return index;
            typefaces.Add(font);
            return typefaces.Count-1;
        }

        static JObject Metrics(Font font,string chars,IEnumerable<int> requested,bool styles)
        {
            var rows=new JObject();
            using var generator=new TextGenerator();
            var settings=new TextGenerationSettings{
                font=font,scaleFactor=1,color=Color.white,lineSpacing=1,
                horizontalOverflow=HorizontalWrapMode.Overflow,verticalOverflow=VerticalWrapMode.Overflow,
                generationExtents=new Vector2(16384,0)
            };
            // Look for non-additive pairs at a large size, then only sample
            // those pairs in individual rows. There is no runtime font engine.
            settings.fontSize=font.dynamic?64:0;
            var pairSet=new List<string>();
            var basic=chars.Substring(0,Math.Min(95,chars.Length));
            var baseWidths=basic.Select(c=>generator.GetPreferredWidth(c.ToString(),settings)).ToArray();
            for(int i=0;i<basic.Length;i++)for(int j=0;j<basic.Length;j++){
                var pair=basic[i].ToString()+basic[j];
                float combined=generator.GetPreferredWidth(pair,settings);
                if(combined!=baseWidths[i]+baseWidths[j])pairSet.Add(pair);
            }
            var advances=new StringBuilder(chars.Length);
            foreach(var size in requested){
                var variants=new JArray();
                for(int variant=0;variant<(styles&&font.dynamic?4:1);variant++){
                    var style=(FontStyle)variant;
                    settings.fontSize=font.dynamic?size:0;
                    settings.fontStyle=style;
                    var single=generator.GetPreferredHeight("A",settings);
                    var pair=generator.GetPreferredHeight("A\nA",settings);
                    // Offset by 48 to keep control characters, quotes and
                    // backslashes out of nearly all encoded metric rows.
                    advances.Clear();
                    if(font.dynamic)font.RequestCharactersInTexture(chars,size,style);
                    foreach(char letter in chars){
                        bool found=font.GetCharacterInfo(letter,out var info,font.dynamic?size:0,style);
                        advances.Append((char)(48+(found?Mathf.Clamp(info.advance,0,4096):-1)));
                    }
                    var adjustments=new JObject();
                    foreach(var key in pairSet){
                        int a=advances[key[0]-32]-48,b=advances[key[1]-32]-48;
                        if(a<0||b<0)continue;
                        float adjustment=generator.GetPreferredWidth(key,settings)-a-b;
                        if(adjustment!=0)adjustments[key]=adjustment;
                    }
                    var metrics=new JArray(single,pair-single,advances.ToString());
                    if(adjustments.HasValues)metrics.Add(adjustments);
                    variants.Add(metrics);
                }
                rows[size.ToString(System.Globalization.CultureInfo.InvariantCulture)]=variants;
            }
            return rows;
        }

        void CaptureTypography(JArray nodes)
        {
            var world=CollectWorldText(nodes);
            bool active=scripts.UsesTypography||world;
            bool measure=scripts.MeasuresText;
            bool allSizes=scripts.ResizesText;
            bool styles=scripts.RestylesText;
            var sizes=new SortedSet<int>();
            var chars=new SortedSet<char>(worldLetters);
            if(scripts.Creates("UI.Text"))sizes.Add(14);
            if(scripts.LegacyFont)data["legacyFont"]=Face(Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf"));
            for(int i=0;i<nodes.Count;i++){
                var node=(JObject)nodes[i];
                if(node["ui"] is not JObject ui||!objects[i])continue;
                var target=objects[i];
                if(target.TryGetComponent<Text>(out var label)){
                    active=true;
                    int font=Face(label.font);
                    bool fit=label.resizeTextForBestFit;
                    float pixels=Mathf.Max(.01f,label.pixelsPerUnit);
                    ui["legacy"]=new JObject{
                        {"face",font},{"fontSize",label.fontSize},{"fontStyle",(int)label.fontStyle},
                        {"alignment",(int)label.alignment},{"lineSpacing",label.lineSpacing},
                        {"horizontalOverflow",(int)label.horizontalOverflow},{"verticalOverflow",(int)label.verticalOverflow},
                        {"supportRichText",label.supportRichText},{"alignByGeometry",label.alignByGeometry},
                        {"resizeTextForBestFit",fit},{"resizeTextMinSize",label.resizeTextMinSize},
                        {"resizeTextMaxSize",label.resizeTextMaxSize},{"pixelsPerUnit",pixels}
                    };
                    sizes.Add(Mathf.Clamp(Mathf.RoundToInt(label.fontSize*pixels),1,256));
                    if(fit){
                        sizes.Add(Mathf.Clamp(Mathf.RoundToInt(label.resizeTextMaxSize*pixels),1,256));
                        measure=allSizes=true;
                    }
                    if(ui["intrinsic"]!=null&&(target.GetComponent<ContentSizeFitter>()||
                        target.parent&&target.parent.GetComponent<LayoutGroup>()||scripts.MeasuresLayout))measure=true;
                    styles|=label.fontStyle!=FontStyle.Normal;
                    if(label.supportRichText&&(label.text.Contains("<b>")||label.text.Contains("<i>")))styles=true;
                    foreach(char c in label.text)if(c>=127&&!char.IsSurrogate(c)&&chars.Count<256)chars.Add(c);
                }
                if(ui["ray"]==null)continue;
                foreach(var effect in target.GetComponents<Shadow>()){
                    active=true;
                    if(ui["effects"]==null)ui["effects"]=new JArray();
                    ((JArray)ui["effects"]).Add(new JObject{
                        {"type",effect is Outline?"UI.Outline":"UI.Shadow"},{"enabled",effect.enabled},
                        {"effectColor",V(effect.effectColor)},{"effectDistance",V(effect.effectDistance)},
                        {"useGraphicAlpha",effect.useGraphicAlpha}
                    });
                    if(node["parts"]!=null)data["graphicEffects"]=true;
                }
            }
            if(!active&&typefaces.Count==0)return;
            allSizes|=world&&scripts.ResizesText;
            data["typography"]=true;
            if(allSizes){
                for(int i=1;i<=64;i++)sizes.Add(i);
                foreach(int i in new[]{68,72,80,88,96,100,112,120,128})sizes.Add(i);
            }
            var fonts=new JArray();
            string repertoire=new string(Enumerable.Range(32,95).Select(x=>(char)x).Concat(chars).ToArray());
            foreach(var font in typefaces){
                var item=new JObject{{"name",font.name},{"dynamic",font.dynamic},{"lineHeight",font.lineHeight},
                    {"ascent",font.ascent},{"fontSize",font.fontSize}};
                bool shape=worldFaces.Contains(font);
                if(measure||shape){
                    var choices=shape?sizes.Concat(worldSizes):sizes.AsEnumerable();
                    var desired=font.dynamic?choices.Append(Math.Max(1,font.fontSize)).Distinct().OrderBy(size=>size).AsEnumerable():
                        new[]{Math.Max(1,font.fontSize)};
                    item["rows"]=Metrics(font,repertoire,desired,styles||shape&&worldStyles);
                    if(shape)PackWorldFont(font,item,repertoire,desired);
                }
                fonts.Add(item);
            }
            if(measure||world)data["characters"]=repertoire;
            data["fonts"]=fonts;
        }
    }
}
