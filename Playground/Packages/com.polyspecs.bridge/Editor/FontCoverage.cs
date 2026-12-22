using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.TextCore.LowLevel;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        readonly List<int> fallbackFaces=new List<int>();

        // Request only imported assets, in the order chosen for this build.
        // Loading the editor's system faces would give different results on
        // another machine and can copy files that may not be redistributed.
        internal static Font FallbackFont(string path)
        {
            if(string.IsNullOrWhiteSpace(path)||path.IndexOf('\\')>=0||
                !path.StartsWith("Assets/",StringComparison.Ordinal)&&!path.StartsWith("Packages/",StringComparison.Ordinal)||
                path.Split('/').Any(s=>s==""||s=="."||s=="..")||
                Path.GetExtension(path).ToLowerInvariant() is not (".ttf" or ".otf" or ".ttc" or ".otc"))
                return null;
            if(!(AssetImporter.GetAtPath(path) is TrueTypeFontImporter importer)||!importer.includeFontData)return null;
            return AssetDatabase.LoadAssetAtPath<Font>(path);
        }

        void AddFallbackFonts()
        {
            if(options.fallbackFontPaths==null||options.fallbackFontPaths.Length==0)return;
            foreach(string entry in options.fallbackFontPaths){
                string path=entry?.Trim();
                if(string.IsNullOrEmpty(path))continue;
                var font=FallbackFont(path);
                if(!font){
                    report.Error("PS483",path,"Select a TrueType or OpenType font in Assets or Packages and enable Include Font Data on its importer.");
                    continue;
                }
                if(!scripts.UsesFontEngine){
                    report.Warn("PS483",path,"This scene has no FontEngine calls. The extra fallback face is omitted.");
                    continue;
                }
                int index=Face(font);
                if(!fallbackFaces.Contains(index))fallbackFaces.Add(index);
            }
        }

        // Inspect initial serialized text after script and asset stripping.
        // This is a conservative absence check. A hit in an unrelated atlas
        // does not guarantee that the active text settings select that face.
        internal sealed class FontCoverage
        {
            readonly SortedDictionary<uint,string> requests=new SortedDictionary<uint,string>();
            const int MaxSamples=16384;
            bool capped;
            internal int Unresolved=>requests.Count;
            internal bool AllowsFallback { get; private set; }=true;

            internal FontCoverage(JArray nodes,JArray assets)
            {
                foreach(var node in nodes.OfType<JObject>()){
                    if(!(node["scripts"] is JArray components))continue;
                    foreach(var script in components.OfType<JObject>()){
                        if(!(script["fields"] is JObject f)||f.Property("m_fontAsset")==null&&f.Property("m_FontAsset")==null)continue;
                        var label=f["m_text"]??f["m_Text"];
                        if(label?.Type!=JTokenType.String)continue;
                        string name=(string)node["name"]??"Text";
                        foreach(uint ch in CodePoints((string)label,(bool?)(f["m_isRichText"]??f["m_RichText"])??false)){
                            if(requests.ContainsKey(ch))continue;
                            if(requests.Count==MaxSamples){capped=true;break;}
                            requests.Add(ch,name);
                        }
                    }
                }
                if(assets==null||requests.Count==0)return;
                foreach(var item in assets.OfType<JObject>()){
                    if(!(item["fields"] is JObject fields))continue;
                    var allow=fields["m_UseOSFontFallbacks"];
                    if(allow!=null&&(allow.Type==JTokenType.Integer||allow.Type==JTokenType.Boolean)&&!(bool)allow)AllowsFallback=false;
                    foreach(string key in new[]{"m_CharacterTable","m_SpriteCharacterTable"}){
                        if(!(fields[key] is JArray table))continue;
                        foreach(var glyph in table.OfType<JObject>()){
                            if(glyph["m_Unicode"]?.Type!=JTokenType.Integer)continue;
                            long code=(long)glyph["m_Unicode"];
                            if(code>=0&&code<=0x10ffff)requests.Remove((uint)code);
                        }
                    }
                }
            }

            static bool Visible(uint cp)=>cp>=0xa1&&cp<=0x10ffff&&
                !(cp>=0xd800&&cp<=0xdfff||cp==0xad||cp==0x61c||cp==0xfeff||
                  cp>=0x2000&&cp<=0x200f||cp>=0x2028&&cp<=0x202f||
                  cp>=0x2060&&cp<=0x206f||cp>=0xfe00&&cp<=0xfe0f||
                  cp>=0xe0000&&cp<=0xe007f||cp>=0xe0100&&cp<=0xe01ef);

            // Text components can store literal Unicode or four- and
            // eight-digit escapes. Preserve supplementary-plane characters.
            internal static IEnumerable<uint> CodePoints(string text,bool rich)
            {
                bool literal=false;
                for(int i=0;i<text.Length;i++){
                    char c=text[i];
                    if(rich&&c=='<'){
                        int end=text.IndexOf('>',i+1,Math.Min(256,text.Length-i-1));
                        if(end>i+1){
                            string tag=text.Substring(i+1,end-i-1);
                            if(string.Equals(tag,"/noparse",StringComparison.OrdinalIgnoreCase))literal=false;
                            else if(!literal&&string.Equals(tag,"noparse",StringComparison.OrdinalIgnoreCase))literal=true;
                            else if(literal||!char.IsLetter(tag[0])&&tag[0]!='/'&&tag[0]!='#')continue;
                            i=end;continue;
                        }
                    }
                    uint value=c;
                    if(char.IsSurrogatePair(text,i)){
                        value=(uint)char.ConvertToUtf32(text,i++);
                    }else if(c=='\\'&&i+1<text.Length){
                        int length=text[i+1]=='u'?4:text[i+1]=='U'?8:0;
                        if(length!=0&&text.Length-i>=2+length&&
                            uint.TryParse(text.Substring(i+2,length),NumberStyles.AllowHexSpecifier,CultureInfo.InvariantCulture,out uint parsed)){
                            value=parsed;
                            i+=length+1;
                        }
                    }
                    if(Visible(value))yield return value;
                }
            }

            internal void Inspect(Type[] handleTypes,object[] handle)
            {
                if(requests.Count==0)return;
                var query=FaceMethod("TryGetGlyphIndex",handleTypes.Concat(new[]{typeof(uint),typeof(uint).MakeByRefType()}).ToArray());
                object[] args=handle.Concat(new object[]{0u,0u}).ToArray();
                foreach(uint code in requests.Keys.ToArray()){
                    args[handle.Length]=code;
                    if((bool)query.Invoke(null,args)&&(uint)args[handle.Length+1]!=0)requests.Remove(code);
                }
            }

            internal void Report(BuildReport report)
            {
                if(requests.Count>0){
                    var first=requests.First();
                    string codes=string.Join(", ",requests.Keys.Take(8).Select(cp=>"U+"+cp.ToString("X4",CultureInfo.InvariantCulture)));
                    string extra=requests.Count>8?" and "+(requests.Count-8)+" more":"";
                    report.Warn("PS483",first.Value,"The exported character tables and font files have no glyph for "+codes+extra+
                        ". Add a project fallback or include a font under Scenes and code. Preview the affected text.");
                }
                if(capped)report.Warn("PS483",report.scene,"Checked the first 16,384 distinct non-ASCII characters. Preview remaining labels and dynamic text.");
            }
        }
    }
}
