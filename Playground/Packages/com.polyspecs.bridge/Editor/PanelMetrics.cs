using System;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.TextCore;
using UnityEngine.TextCore.LowLevel;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        // Standard UI Toolkit wraps an assigned Font in a TextCore face
        // sampled at 90 points. Legacy TextGenerator's per-pixel, hinted
        // advances do not match that grid. Keep the two sets separate.
        static JObject PanelAdvances(Font font,string repertoire)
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
                foreach(char ch in repertoire+"\u2026\u25a1"){
                    args[offset]=(uint)ch;
                    args[offset+2]=null;
                    if(!char.IsSurrogate(ch)&&(bool)read.Invoke(null,args)){
                        var glyph=(Glyph)args[offset+2];
                        widths.Add(glyph.metrics.horizontalAdvance*glyph.scale);
                    }else widths.Add(-1);
                }
                return new JObject{{"sample",face.pointSize},{"scale",face.scale},
                    {"ascent",face.ascentLine},{"descent",face.descentLine},
                    {"height",face.lineHeight},{"advances",widths}};
            }finally{release.Invoke(null,arguments);}
        }
    }
}
