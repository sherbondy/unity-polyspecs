using System;
using System.Linq;
using System.Collections.Generic;
using UnityEditor;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.TextCore;
using UnityEngine.TextCore.LowLevel;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        // Use the Game skin that belongs to the selected Editor. Capture its
        // geometry, not the editor theme, button textures or OS font files.
        string ControlCharacters()
        {
            var letters=Enumerable.Range(32,95).Select(x=>(char)x)
                .Concat(scripts.LiteralLetters.Where(c=>c>=127&&!char.IsSurrogate(c)))
                .Distinct().OrderBy(x=>x).Take(1119).ToArray();
            return new string(letters);
        }
        // A runtime theme can supply a face without an assigned Font or
        // FontAsset. Capture the built-in metrics, never the font file.
        void CaptureThemeMetrics()
        {
            if(data["toolkit"]==null)return;
            var font=Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            if(!font)return;
            try{
                var repertoire=ControlCharacters();
                var table=PanelAdvances(font,repertoire,true);
                if(table==null){
                    report.Warn("PS195",font.name,"TextCore cannot measure the runtime UI theme.");
                    return;
                }
                table["characters"]=repertoire;
                data["panelDefaultMetrics"]=table;
            }catch(Exception e){
                report.Warn("PS195",font.name,"No default UI theme advances. "+e.GetBaseException().Message);
            }
        }

        JObject ImmediateSkin()
        {
            var game=EditorGUIUtility.GetBuiltinSkin(EditorSkin.Game);
            var styles=new JObject();
            JArray Edges(RectOffset r)=>new JArray(r.left,r.right,r.top,r.bottom);
            foreach(var s in new[]{game.box,game.button,game.toggle,game.label,game.window,game.textField,game.textArea,
                game.horizontalSlider,game.horizontalSliderThumb,game.verticalSlider,game.verticalSliderThumb,
                game.horizontalScrollbar,game.horizontalScrollbarThumb,game.horizontalScrollbarLeftButton,
                game.horizontalScrollbarRightButton,game.verticalScrollbar,game.verticalScrollbarThumb,
                game.verticalScrollbarUpButton,game.verticalScrollbarDownButton,game.scrollView}){
                styles[s.name.ToLowerInvariant()]=new JArray(s.fixedWidth,s.fixedHeight,s.stretchWidth?1:0,s.stretchHeight?1:0,
                    s.wordWrap?1:0,s.richText?1:0,s.fontSize,(int)s.fontStyle,(int)s.alignment,(int)s.clipping,
                    (int)s.imagePosition,Edges(s.border),Edges(s.margin),Edges(s.padding),Edges(s.overflow));
            }
            string repertoire=ControlCharacters();
            var result=new JObject{{"styles",styles},{"characters",repertoire}};
            var font=game.font?game.font:Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            var faces=new JObject();
            void Read(Font source,string key)
            {
                try{
                    var data=PanelAdvances(source,repertoire,true);
                    if(data!=null)faces[key]=data;
                    else report.Warn("PS195",source.name,"Check immediate control sizes. TextCore cannot open this font.");
                }catch(Exception e){
                    report.Warn("PS195",source.name,"No immediate control advances. "+e.GetBaseException().Message);
                }
            }
            Read(font,"default");
            for(int i=0;i<typefaces.Count;i++){
                var f=typefaces[i];
                if(f&&f!=font&&AssetImporter.GetAtPath(AssetDatabase.GetAssetPath(f)) is TrueTypeFontImporter tt&&tt.includeFontData)
                    Read(f,i.ToString(System.Globalization.CultureInfo.InvariantCulture));
            }
            result["fonts"]=faces;
            return result;
        }

        // Standard UI Toolkit wraps an assigned Font in a TextCore face
        // sampled at 90 points. Legacy TextGenerator's per-pixel, hinted
        // advances do not match that grid. Keep the two sets separate.
        static JObject PanelAdvances(Font font,string repertoire,bool pairs=false)
        {
            const int sample=90;
            FontEngine.InitializeFontEngine();
            var handle=typeof(FontEngine).Assembly.GetType("UnityEngine.TextCore.LowLevel.FontFaceHandle");
            var arguments=Array.Empty<object>();
            var types=handle==null?Type.EmptyTypes:new[]{handle};
            var release=FaceMethod("UnloadFontFace",types);
            var info=FaceMethod("GetFaceInfo",types);
            var read=FaceMethod("TryGetGlyphWithUnicodeValue",
                types.Concat(new[]{typeof(uint),typeof(GlyphLoadFlags),typeof(Glyph).MakeByRefType()}).ToArray());
            if(handle==null){
                if(FontEngine.LoadFontFace(font,sample)!=FontEngineError.Success)return null;
            }else{
                var load=FaceMethod("LoadFontFace",typeof(Font),typeof(float),typeof(int),handle.MakeByRefType());
                var input=new object[]{font,(float)sample,0,null};
                if((FontEngineError)load.Invoke(null,input)!=FontEngineError.Success)return null;
                arguments=new[]{input[3]};
            }
            try{
                var face=(FaceInfo)info.Invoke(null,arguments);
                int offset=arguments.Length;
                var args=arguments.Concat(new object[]{null,GlyphLoadFlags.LOAD_NO_HINTING,null}).ToArray();
                var widths=new JArray();
                var codes=pairs?new Dictionary<uint,char>():null;
                foreach(char ch in repertoire+"\u2026\u25a1"){
                    args[offset]=(uint)ch;
                    args[offset+2]=null;
                    if(!char.IsSurrogate(ch)&&(bool)read.Invoke(null,args)){
                        var glyph=(Glyph)args[offset+2];
                        if(pairs&&glyph.index!=0&&!codes.ContainsKey(glyph.index))codes.Add(glyph.index,ch);
                        widths.Add(glyph.metrics.horizontalAdvance*glyph.scale);
                    }else widths.Add(-1);
                }
                var metrics=new JObject{{"sample",face.pointSize},{"scale",face.scale},
                    {"ascent",face.ascentLine},{"descent",face.descentLine},
                    {"height",face.lineHeight},{"advances",widths}};
                if(pairs&&face.unitsPerEM>0){
                    // Store pair advances in the same point grid as the glyphs.
                    // Exclude non-addressable glyphs, no-op pairs and duplicates.
                    var method=FaceMethod("GetAllPairAdjustmentRecords",types);
                    if(method.Invoke(null,arguments) is GlyphPairAdjustmentRecord[] records){
                        var table=new JArray();
                        var seen=new HashSet<uint>();
                        foreach(var p in records){
                            var a=p.firstAdjustmentRecord;
                            var b=p.secondAdjustmentRecord;
                            if(!codes.TryGetValue(a.glyphIndex,out char left)||!codes.TryGetValue(b.glyphIndex,out char right))continue;
                            float dx=a.glyphValueRecord.xAdvance+b.glyphValueRecord.xAdvance;
                            uint id=((uint)left<<16)|right;
                            if(dx==0||!seen.Add(id))continue;
                            table.Add(id);table.Add(dx*face.pointSize/face.unitsPerEM);
                        }
                        if(table.Count>0)metrics["pairs"]=table;
                    }
                }
                return metrics;
            }finally{release.Invoke(null,arguments);}
        }
    }
}
