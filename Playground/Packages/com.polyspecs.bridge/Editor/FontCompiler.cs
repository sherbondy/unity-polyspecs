using System;
using System.IO;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.TextCore.LowLevel;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        // FontEngine works on the original face, independent of a Font
        // component, a SpriteAtlas or the author of the calling assembly.
        // Unity's import setting is authoritative. Never read system fonts.
        void CaptureFontEngine()
        {
            var faces=new JArray();
            var engine=new JObject{{"faces",faces}};
            data["fontEngine"]=engine;
            for(int i=0;i<typefaces.Count;i++){
                var font=typefaces[i];
                var path=AssetDatabase.GetAssetPath(font);
                if(!(AssetImporter.GetAtPath(path) is TrueTypeFontImporter importer)||!importer.includeFontData){
                    report.Warn("PS327",font.name,"Font data is not embedded. Only existing atlases and authored metrics are available for this face.");
                    continue;
                }
                var extension=Path.GetExtension(path).ToLowerInvariant();
                if(extension!=".otf"&&extension!=".ttf"&&extension!=".ttc"&&extension!=".otc"){
                    report.Warn("PS327",font.name,"Use an imported TrueType or OpenType face for runtime glyphs.");
                    continue;
                }
                var input=path;
                if(path.StartsWith("Packages/",StringComparison.Ordinal)){
                    var package=UnityEditor.PackageManager.PackageInfo.FindForAssetPath(path);
                    if(package!=null)input=Path.Combine(package.resolvedPath,path.Substring(package.assetPath.Length+1));
                }
                var file=new FileInfo(input);
                if(!file.Exists||file.Length==0||file.Length>BuildOptions.MaximumBytes){
                    report.Error("PS327",font.name,"The font source is missing or exceeds the standalone package budget.");
                    continue;
                }
                var face=new JObject{{"font",i},{"file",Path.GetFileName(path)},{"bytes",Convert.ToBase64String(File.ReadAllBytes(input))}};
                faces.Add(face);
                try{
                    FontEngine.InitializeFontEngine();
                    if(FontEngine.LoadFontFace(font,64)!=FontEngineError.Success)
                        throw new InvalidDataException("Unity could not open the imported face.");
                    var info=FontEngine.GetFaceInfo();
                    face["family"]=info.familyName;
                    face["style"]=info.styleName;
                    if(report.callSites.Keys.Any(k=>k.StartsWith("UnityEngine.TextCore.LowLevel.FontEngine.Get",StringComparison.Ordinal)&&k.Contains("Records(")))
                        CaptureFeatures(face);
                }
                catch(Exception ex){report.Error("PS327",font.name,ex.GetBaseException().Message);}
                finally{FontEngine.UnloadFontFace();}
            }
            if(faces.Count>0||report.callSites.Keys.Any(k=>k.StartsWith("UnityEngine.TextCore.LowLevel.FontEngine.LoadFontFace(System.Byte[]",StringComparison.Ordinal))){
                engine["native"]=true;
                if(!options.native)report.Error("PS327",report.scene,"Enable native modules to load font faces at runtime.");
            }
        }

        // Unity reads these in font design units. Capture the layout tables
        // once for each imported face, not once per point size or text node.
        bool warnedFeatureFlags;

        internal static FontFeatureLookupFlags DefinedPairFlags(FontFeatureLookupFlags flags)=>
            flags&(FontFeatureLookupFlags.IgnoreLigatures|FontFeatureLookupFlags.IgnoreSpacingAdjustments);

        internal static bool ValidPairFlags(FontFeatureLookupFlags flags)=>flags==DefinedPairFlags(flags);

        // Raw OpenType face queries supply two adjustments. Their Unity-only
        // lookup overrides can contain different, undefined bits on every read.
        // Never serialize those bits, even when they happen to look valid.
        // Serialized font assets go through Value and keep authored overrides.
        internal static JArray PairMetrics(GlyphPairAdjustmentRecord pair)
        {
            var row=new JArray();
            void Add(GlyphAdjustmentRecord glyph)
            {
                var value=glyph.glyphValueRecord;
                row.Add(glyph.glyphIndex);
                row.Add(value.xPlacement);row.Add(value.yPlacement);
                row.Add(value.xAdvance);row.Add(value.yAdvance);
            }
            Add(pair.firstAdjustmentRecord);Add(pair.secondAdjustmentRecord);
            row.Add((int)FontFeatureLookupFlags.None);
            return row;
        }

        // Flatten numeric records to keep the per-Lens cost small.
        static void CaptureFeatures(JObject face)
        {
            foreach(var kind in new[]{"LigatureSubstitution","PairAdjustment","MarkToBaseAdjustment","MarkToMarkAdjustment"}){
                var method=typeof(FontEngine).GetMethod("GetAll"+kind+"Records",
                    BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Static,null,Type.EmptyTypes,null);
                if(method==null)throw new MissingMethodException("Missing OpenType table reader for "+kind);
                if(!(method.Invoke(null,null) is Array records)||records.Length==0)continue;
                var rows=new JArray();
                foreach(var record in records){
                    if(record is GlyphPairAdjustmentRecord pair){
                        rows.Add(PairMetrics(pair));
                        continue;
                    }
                    var fields=JObject.FromObject(record);
                    var row=new JArray();
                    void Add(JToken value){
                        if(value is JObject nested){foreach(var p in nested.Properties())Add(p.Value);}
                        else if(value is JArray items){foreach(var item in items)Add(item);}
                        else if(value.Type==JTokenType.Float||value.Type==JTokenType.Integer)row.Add(value);
                    }
                    // The order of reflection properties is not a wire format.
                    // Select each leaf explicitly for every supported Unity.
                    if(kind=="LigatureSubstitution"){
                        if(!(fields["componentGlyphIDs"] is JArray ids)||ids.Count==0)continue;
                        Add(ids);Add(fields["ligatureGlyphID"]);
                    }else{
                        bool combining=kind=="MarkToMarkAdjustment";
                        var anchor=fields[combining?"baseMarkGlyphAnchorPoint":"baseGlyphAnchorPoint"];
                        var vector=fields[combining?"combiningMarkPositionAdjustment":"markPositionAdjustment"];
                        Add(fields[combining?"baseMarkGlyphID":"baseGlyphID"]);Add(anchor["xCoordinate"]);Add(anchor["yCoordinate"]);
                        Add(fields[combining?"combiningMarkGlyphID":"markGlyphID"]);Add(vector["xPositionAdjustment"]);Add(vector["yPositionAdjustment"]);
                    }
                    if(row.Count>0)rows.Add(row);
                }
                if(rows.Count>0)face[kind]=rows;
            }
        }
    }
}
