using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.SceneManagement;
using Object=UnityEngine.Object;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        readonly HashSet<Font> worldFaces=new HashSet<Font>();
        readonly SortedSet<int> worldSizes=new SortedSet<int>();
        readonly SortedSet<char> worldLetters=new SortedSet<char>();
        bool worldStyles;

        // A world TextMesh owns a MeshRenderer, without a user MeshFilter.
        // Keep the renderer's material separate from the Font. Replacing the
        // font alone does not replace an existing sharedMaterial in Unity.
        bool CollectWorldText(JArray nodes)
        {
            bool world=scripts.UsesWorldText;
            worldStyles=scripts.RestylesText||scripts.LiteralStyles;
            worldSizes.UnionWith(scripts.LiteralSizes);
            for(int i=0;i<nodes.Count;i++){
                if(nodes[i]["kind"]?.Value<string>()!="TextMesh"||!objects[i]||
                    !objects[i].TryGetComponent<TextMesh>(out var text))continue;
                world=true;
                int id=Face(text.font);
                if(text.font)worldFaces.Add(text.font);
                var settings=new JObject{{"face",id},{"fontSize",text.fontSize},{"fontStyle",(int)text.fontStyle},
                    {"anchor",(int)text.anchor},{"alignment",(int)text.alignment},{"richText",text.richText},
                    {"characterSize",text.characterSize},{"offsetZ",text.offsetZ},{"lineSpacing",text.lineSpacing},{"tabSize",text.tabSize}};
                if(text.TryGetComponent<MeshRenderer>(out var renderer)&&renderer.sharedMaterial&&
                    (!text.font||renderer.sharedMaterial!=text.font.material))
                    settings["surface"]=assets.Surface(renderer.sharedMaterial,text.name);
                nodes[i]["worldText"]=settings;
                if(text.fontSize>0)worldSizes.Add(text.fontSize);
                worldStyles|=text.fontStyle!=FontStyle.Normal;
                if(text.richText){
                    worldStyles|=text.text.IndexOf("<b>",StringComparison.OrdinalIgnoreCase)>=0||
                        text.text.IndexOf("<i>",StringComparison.OrdinalIgnoreCase)>=0;
                    foreach(Match m in Regex.Matches(text.text,@"<size=(\d{1,3})>",RegexOptions.IgnoreCase))
                        if(int.TryParse(m.Groups[1].Value,out var size)&&size>0)worldSizes.Add(size);
                }
                foreach(char c in text.text)
                    if(c>=127&&!char.IsSurrogate(c)&&worldLetters.Count<1024)worldLetters.Add(c);
            }
            if(!world)return false;
            data["worldText"]=true;
            data["mutableMeshes"]=editableMeshes;
            data["legacyFont"]=Face(Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf"));
            if(scripts.UsesWorldText||scripts.Creates("TextMesh"))worldFaces.UnionWith(typefaces);
            if(scripts.ChangesLabels||scripts.QueriesGlyphs)
                foreach(char c in scripts.LiteralLetters)if(worldLetters.Count<1024)worldLetters.Add(c);
            return true;
        }

        // TextGenerator rounds both preferred height and kerning. Measure
        // the actual world-space line box, including fractional leading, in
        // an isolated preview scene. Never change an authored text object.
        static JArray LineBox(Font font,int size)
        {
            var scene=EditorSceneManager.NewPreviewScene();
            try{
                var go=EditorUtility.CreateGameObjectWithHideFlags("PolySpecs line box",HideFlags.HideAndDontSave);
                SceneManager.MoveGameObjectToScene(go,scene);
                var text=go.AddComponent<TextMesh>();
                text.font=font;text.fontSize=size;text.characterSize=10;
                var renderer=go.GetComponent<MeshRenderer>();
                text.text="M";float first=renderer.localBounds.size.y;
                text.text="M\nM";float step=renderer.localBounds.size.y-first;
                // The spacing multiplier applies between successive baselines.
                // Double the first em to isolate the descent term. Rounding
                // that term through TextGenerator loses mixed-size line spacing.
                float baseline=font.ascent*size/(float)Math.Max(1,font.fontSize);
                if(font.dynamic){
                    text.text="<size="+(size*2)+">M</size>\nM";
                    float mixed=renderer.localBounds.size.y;
                    text.lineSpacing=2;
                    float descent=renderer.localBounds.size.y-mixed-step;
                    baseline=first-descent;
                }
                return new JArray(size,first,step,baseline);
            }finally{EditorSceneManager.ClosePreviewScene(scene);}
        }

        // Optional exact bearing and extent rows for Font.GetCharacterInfo.
        // UVs refer to the packed texture regardless of requested point size.
        static string Extents(Font font,string chars,int size,FontStyle style)
        {
            if(font.dynamic)font.RequestCharactersInTexture(chars,size,style);
            var data=new StringBuilder(4*chars.Length);
            void Add(int value)=>data.Append((char)(Mathf.Clamp(value,-4096,4095)+4352));
            foreach(char ch in chars){
                font.GetCharacterInfo(ch,out var g,size,style);
                Add(g.minX);Add(g.maxY);Add(g.glyphWidth);Add(g.glyphHeight);
            }
            return data.ToString();
        }

        void PackWorldFont(Font font,JObject item,string chars,IEnumerable<int> sizes)
        {
            int variants=worldStyles&&font.dynamic?4:1;
            var world=new JObject{{"names",new JArray(font.fontNames)},{"line",LineBox(font,font.dynamic?64:Math.Max(1,font.fontSize))}};
            item["world"]=world;
            if(scripts.QueriesGlyphs){
                var rows=new JObject();
                foreach(int size in sizes){
                    var entry=new JArray();
                    for(int style=0;style<variants;style++)
                        entry.Add(Extents(font,chars,font.dynamic?size:0,(FontStyle)style));
                    rows[size.ToString(System.Globalization.CultureInfo.InvariantCulture)]=entry;
                }
                world["boxes"]=rows;
            }
            var material=font.material;
            bool raster=font.dynamic&&material&&material.mainTexture is Texture2D map&&map.format==TextureFormat.Alpha8;
            if(material){
                var surface=assets.Surface(material,font.name,false,true);
                world["material"]=surface;
                surface["transparent"]=true;
                if(raster&&PackCoverage(font,chars,world,surface,variants))return;
                if(!font.dynamic&&material.mainTexture){
                    surface["texture"]=assets.TextureId(material.mainTexture);
                    var glyphs=new JArray();
                    foreach(char ch in chars)
                        glyphs.Add(font.GetCharacterInfo(ch,out var g,0)?Glyph(g,g.uvBottomLeft,g.uvBottomRight,g.uvTopLeft):JValue.CreateNull());
                    world["glyphs"]=new JArray{glyphs};
                    world["pixels"]=Math.Max(1,font.fontSize);
                    return;
                }
            }
            report.Warn("PS339",font.name,"The glyphs could not be packed into this texture budget. World labels use the Lens font. Raise the texture limit or reduce the character set.");
        }

        static JArray Glyph(CharacterInfo g,Vector2 a,Vector2 b,Vector2 c)=>
            new JArray(g.minX,g.maxY,g.glyphWidth,g.glyphHeight,a.x,a.y,b.x,b.y,c.x,c.y);

        // A dynamic Font Texture is a global, movable cache. Copy only the
        // requested coverage, in a deterministic order and with a clear gutter.
        // Sampling the three corner UVs handles rotated or upside-down glyphs.
        bool PackCoverage(Font font,string chars,JObject world,JObject material,int variants)
        {
            int size=64,limit=Math.Min(assets.Limit,1024);
            var rects=new List<(CharacterInfo g,int x,int y)>();
            int width=0,height=0;
            while(size>=8){
                rects.Clear();
                for(int style=0;style<variants;style++)font.RequestCharactersInTexture(chars,size,(FontStyle)style);
                int x=1,y=1,h=0; width=0;
                for(int style=0;style<variants;style++){
                    foreach(char ch in chars){
                        if(!font.GetCharacterInfo(ch,out var g,size,(FontStyle)style)){rects.Add((default,-1,0));continue;}
                        if(x+g.glyphWidth+1>limit){x=1;y+=h+2;h=0;}
                        rects.Add((g,x,y));
                        width=Math.Max(width,x+g.glyphWidth+1);
                        x+=g.glyphWidth+2;h=Math.Max(h,g.glyphHeight);
                    }
                }
                height=y+h+1;
                if(width>0&&width<=limit&&height<=limit)break;
                size=size*3/4;
            }
            if(size<8)return false;
            var source=(Texture2D)font.material.mainTexture;
            if(!SystemInfo.supportsAsyncGPUReadback)return false;
            var request=AsyncGPUReadback.Request(source,0);
            request.WaitForCompletion();
            if(request.hasError)return false;
            var bytes=request.GetData<byte>();
            int w=source.width,h2=source.height;
            if(bytes.Length!=w*h2)return false;
            var pixels=new Color32[width*height];
            for(int j=0;j<pixels.Length;j++)pixels[j]=new Color32(255,255,255,0);
            var glyphs=new JArray();
            bool ink=false;
            for(int style=0;style<variants;style++){
                var row=new JArray();
                for(int j=0;j<chars.Length;j++){
                    var (g,x,y)=rects[style*chars.Length+j];
                    if(x<0){row.Add(JValue.CreateNull());continue;}
                    int gw=g.glyphWidth,gh=g.glyphHeight;
                    var a=g.uvBottomLeft;
                    var right=(g.uvBottomRight-a)/Math.Max(1,gw);
                    var up=(g.uvTopLeft-a)/Math.Max(1,gh);
                    for(int v=0;v<gh;v++)for(int u=0;u<gw;u++){
                        var p=a+right*(u+.5f)+up*(v+.5f);
                        int sx=Mathf.FloorToInt(p.x*w),sy=Mathf.FloorToInt(p.y*h2);
                        if(sx<0||sx>=w||sy<0||sy>=h2)return false;
                        byte alpha=bytes[sy*w+sx];
                        pixels[(y+v)*width+x+u].a=alpha;
                        if(alpha!=0)ink=true;
                    }
                    Vector2 Uv(int px,int py)=>new Vector2((float)px/width,(float)py/height);
                    row.Add(Glyph(g,Uv(x,y),Uv(x+gw,y),Uv(x,y+gh)));
                }
                glyphs.Add(row);
            }
            if(!ink)return false;
            var atlas=new Texture2D(width,height,TextureFormat.RGBA32,false,true){
                name="Glyphs "+font.name,wrapMode=TextureWrapMode.Clamp,filterMode=FilterMode.Bilinear
            };
            try{
                atlas.SetPixels32(pixels);atlas.Apply(false);
                material["texture"]=assets.TextureId(atlas);
                world["glyphs"]=glyphs;
                world["pixels"]=size;
                return true;
            }finally{Object.DestroyImmediate(atlas);}
        }
    }
}
