using System;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.TextCore.LowLevel;
using UnityEngine.TextCore.Text;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        bool panelTextEffects;
        readonly System.Collections.Generic.HashSet<Font> panelTypefaces=new();

        // Keep the dynamic legacy Font and its UVs intact. Use a temporary
        // TextCore face for the distance field, with no writes to the
        // author's FontAsset, material, fallback list or atlas population mode.
        void PackPanelGlyphs(Font font,JObject item,string repertoire)
        {
            if(!(panelTextEffects||scripts.StylesPanelText)||!panelTypefaces.Contains(font)||
                item["world"] is not JObject world||world["glyphs"]?[0] is not JArray glyphs)return;
            var characters=new string(repertoire.Where((c,i)=>!char.IsWhiteSpace(c)&&glyphs[i] is JArray).ToArray());
            if(characters.Length==0)return;
            string reason="The requested glyphs do not fit a single distance atlas.";
            int side=Math.Min(1024,assets.Limit);
            foreach(int size in new[]{64,48,36,24,16}){
                if((long)size*size*characters.Length>3L*side*side)continue;
                int padding=Math.Max(4,size/6);
                FontAsset face=null;
                try{
                    face=FontAsset.CreateFontAsset(font,size,padding,GlyphRenderMode.SDFAA,side,side,
                        AtlasPopulationMode.Dynamic,false);
                    if(!face)break;
                    face.TryAddCharacters(characters,out string missing,false);
#if UNITY_6000_7_OR_NEWER
                    // TryGetGlyphMetrics supplies bearings but no atlas rect.
                    // Read placement from our temporary standard text atlas.
#pragma warning disable CS0618
                    var table=face.glyphLookupTable;
#pragma warning restore CS0618
#else
                    var table=face.characterLookupTable;
#endif
                    var atlas=face.atlasTexture;
                    if(!atlas||atlas.width<1||atlas.height<1)continue;
                    if(!string.IsNullOrEmpty(missing)&&missing.Any(font.HasCharacter)&&size>16)continue;
                    var rects=new JArray();
                    int total=0;
                    foreach(var ch in repertoire){
#if UNITY_6000_7_OR_NEWER
                        var g=face.TryGetGlyphIndex(ch,out uint index)&&table.TryGetValue(index,out var entry)?entry:null;
#else
                        var g=table.TryGetValue(ch,out var character)?character.glyph:null;
#endif
                        if(g==null||g.atlasIndex!=0){
                            rects.Add(JValue.CreateNull());continue;
                        }
                        var r=g.glyphRect;
                        var m=g.metrics;
                        rects.Add(new JArray(r.x,r.y,r.width,r.height,m.horizontalBearingX,m.horizontalBearingY));
                        if(r.width>0&&r.height>0)total++;
                    }
                    if(total==0)continue;
                    if(!string.IsNullOrEmpty(missing))
                        report.Warn("PS195",font.name,"Some panel glyphs have no distance field. Labels that use them fall back to ordinary text coverage.");
                    atlas.wrapMode=TextureWrapMode.Clamp;
                    atlas.filterMode=FilterMode.Bilinear;
                    world["field"]=new JObject{{"texture",assets.TextureId(atlas)},{"rects",rects},{"width",atlas.width},
                        {"height",atlas.height},{"size",size},{"padding",padding},{"spread",2*(padding+1)},
                        {"bold",face.boldStyleWeight*.125f},{"italic",face.italicStyleSlant*.01f}};
                    data["panelGlyphs"]=true;
                    return;
                }catch(Exception e){
                    reason=e.GetBaseException().Message;
                    break;
                }finally{
                    if(face){
                        var texture=face.atlasTexture;
                        var material=face.material;
                        UnityEngine.Object.DestroyImmediate(face);
                        if(material)UnityEngine.Object.DestroyImmediate(material);
                        if(texture)UnityEngine.Object.DestroyImmediate(texture);
                    }
                }
            }
            report.Warn("PS195",font.name,"Check panel outlines and soft shadows on fallback text. "+reason);
        }
    }
}
