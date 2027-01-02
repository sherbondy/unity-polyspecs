using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using Newtonsoft.Json.Linq;
using UnityEditor;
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

        // Unity retains all requested glyphs until the end of the frame. A
        // synchronous export can exceed even a 4096 atlas. Build fresh Fonts
        // from serialized face data, never clone Unity's dynamic font cache.
        // Give each batch its own cache and release it before moving on.
        sealed class FontPage:IDisposable
        {
            readonly Font source;
            Font face;
            Material material;
            Texture2D texture;
            long remaining;
            // Reserve space for packing, overshoot, padding and style changes.
            const int Area=5*1024*1024;
            public FontPage(Font source)=>this.source=source;
            static long Cost(int size)=>((long)size+8)*(size+8L);
            public static int Capacity(int size)=>(int)Math.Max(1,Area/Cost(size));

            public Font Take(int size,int count)
            {
                if(!source.dynamic)return source;
                long cost=Cost(size)*count;
                if(!face||cost>remaining){
                    Dispose();
                    if(!source.material)throw new InvalidOperationException("Dynamic font has no default material.");
                    face=new Font();
                    face.hideFlags=HideFlags.HideAndDontSave;
                    texture=new Texture2D(256,256,TextureFormat.Alpha8,false,true){hideFlags=HideFlags.HideAndDontSave};
                    material=new Material(source.material){hideFlags=HideFlags.HideAndDontSave,mainTexture=texture};
                    using var serialized=new SerializedObject(face);
                    // Even a transient assignment to the source texture (e.g.
                    // CopySerialized) invalidates it in Unity's deserializer.
                    // Copy the face and fallback chain but never either cache.
                    using var original=new SerializedObject(source);
                    using var property=original.GetIterator();
                    if(property.Next(true))do{
                        switch(property.propertyPath){
                            case "m_Texture":case "m_DefaultMaterial":case "m_CharacterRects":
                            case "m_ObjectHideFlags":case "m_CorrespondingSourceObject":
                            case "m_PrefabInstance":case "m_PrefabAsset":
                                continue;
                        }
                        serialized.CopyFromSerializedProperty(property);
                    }while(property.Next(false));
                    var map=serialized.FindProperty("m_Texture");
                    var shared=serialized.FindProperty("m_DefaultMaterial");
                    if(map==null||shared==null)throw new InvalidOperationException("Unity does not expose the dynamic font cache.");
                    map.objectReferenceValue=texture;
                    shared.objectReferenceValue=material;
                    serialized.ApplyModifiedPropertiesWithoutUndo();
                    if(face.material!=material||face.material.mainTexture!=texture)
                        throw new InvalidOperationException("Cannot isolate the dynamic font atlas.");
                    remaining=Area;
                }
                remaining-=cost;
                return face;
            }

            public void Dispose()
            {
                if(face)UnityEngine.Object.DestroyImmediate(face);
                if(material)UnityEngine.Object.DestroyImmediate(material);
                if(texture)UnityEngine.Object.DestroyImmediate(texture);
                remaining=0;
            }
        }

        internal static JObject Metrics(Font font,string chars,IEnumerable<int> requested,bool styles,JObject boxes=null,bool cursors=false)
        {
            using var page=new FontPage(font);
            var rows=new JObject();
            using var generator=new TextGenerator();
            var settings=new TextGenerationSettings{
                font=page.Take(64,Math.Min(95,chars.Length)),scaleFactor=1,color=Color.white,lineSpacing=1,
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
            var extents=boxes==null?null:new StringBuilder(4*chars.Length);
            void Add(int value)=>extents.Append((char)(Mathf.Clamp(value,-4096,4095)+4352));
            foreach(var size in requested){
                var bounds=boxes==null?null:new JArray();
                var variants=new JArray();
                for(int variant=0;variant<(styles&&font.dynamic?4:1);variant++){
                    var style=(FontStyle)variant;
                    settings.fontSize=font.dynamic?size:0;
                    settings.fontStyle=style;
                    settings.font=page.Take(size,1);
                    var single=generator.GetPreferredHeight("A",settings);
                    var pair=generator.GetPreferredHeight("A\nA",settings);
                    // Capture the engine's integer baselines and cursor
                    // offsets per size and style. The native generator and
                    // TextMesh round leading and descent differently.
                    JArray layout=null;
                    if(cursors&&generator.lineCount>0&&generator.characterCount>0&&
                       generator.vertexCount>0&&settings.font.GetCharacterInfo('A',out var top,settings.fontSize,style)){
                        var info=generator.lines[0];
                        var pos=generator.characters[0].cursorPos;
                        var vertex=generator.verts[0].position;
                        layout=new JArray(info.height,info.leading,info.topY-pos.y,
                            info.topY-vertex.y+top.maxY,vertex.x-pos.x-top.minX);
                    }
                    // Offset by 48 to keep control characters, quotes and
                    // backslashes out of nearly all encoded metric rows.
                    advances.Clear();
                    extents?.Clear();
                    // Even one large rich-text run may need multiple pages.
                    // Read advances and bearings together while each is resident.
                    int capacity=FontPage.Capacity(size);
                    for(int start=0;start<chars.Length;){
                        int count=Math.Min(capacity,chars.Length-start);
                        var face=page.Take(size,count);
                        if(face.dynamic)face.RequestCharactersInTexture(chars.Substring(start,count),size,style);
                        int end=start+count;
                        for(;start<end;start++){
                            bool found=face.GetCharacterInfo(chars[start],out var g,face.dynamic?size:0,style);
                            advances.Append((char)(48+(found?Mathf.Clamp(g.advance,0,4096):-1)));
                            if(extents!=null){
                                Add(g.minX);Add(g.maxY);Add(g.glyphWidth);Add(g.glyphHeight);
                            }
                        }
                    }
                    bounds?.Add(extents.ToString());
                    var adjustments=new JObject();
                    if(pairSet.Count>0)settings.font=page.Take(size,basic.Length);
                    foreach(var key in pairSet){
                        int a=advances[key[0]-32]-48,b=advances[key[1]-32]-48;
                        if(a<0||b<0)continue;
                        float adjustment=generator.GetPreferredWidth(key,settings)-a-b;
                        if(adjustment!=0)adjustments[key]=adjustment;
                    }
                    var metrics=new JArray(single,pair-single,advances.ToString());
                    if(adjustments.HasValues||layout!=null)metrics.Add(adjustments);
                    if(layout!=null)metrics.Add(layout);
                    variants.Add(metrics);
                }
                string id=size.ToString(System.Globalization.CultureInfo.InvariantCulture);
                rows[id]=variants;
                if(boxes!=null)boxes[id]=bounds;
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
            if(scripts.UsesGenerator){
                data["textGenerator"]=true;
                worldFaces.UnionWith(typefaces);
                report.Warn("PS502","TextGenerator","Generated vertices use the packed font atlas. UV coordinates differ from the Unity font cache. Check wrapping, best fit and letters outside the packed range.");
            }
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
                    try{
                        var boxes=shape&&scripts.QueriesGlyphs?new JObject():null;
                        item["rows"]=Metrics(font,repertoire,desired,styles||shape&&worldStyles,boxes,scripts.UsesGenerator);
                        if(shape)PackWorldFont(font,item,repertoire,boxes);
                        if(shape&&data["panelMetrics"]!=null){
                            try{
                                var metrics=PanelAdvances(font,repertoire);
                                if(metrics!=null){
                                    item["panelMetrics"]=metrics;
                                    PackPanelGlyphs(font,item,repertoire);
                                }
                                else report.Warn("PS195",font.name,"No TextCore advances. Check UI text width with this font.");
                            }catch(Exception e){
                                report.Warn("PS195",font.name,"TextCore metrics unavailable. "+e.GetBaseException().Message);
                            }
                        }
                    }catch(InvalidOperationException e){
                        report.Error("PS360",font.name,e.Message);
                    }
                }
                fonts.Add(item);
            }
            if(measure||world)data["characters"]=repertoire;
            data["fonts"]=fonts;
        }
    }
}
