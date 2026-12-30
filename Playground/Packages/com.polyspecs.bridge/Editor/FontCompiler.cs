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
        void CaptureFontEngine(bool panelOnly=false)
        {
            var faces=new JArray();
            var engine=new JObject{{"faces",faces}};
            data["fontEngine"]=engine;
            if(fallbackFaces.Count>0)engine["fallbackFonts"]=new JArray(fallbackFaces);
            var coverage=new FontCoverage((JArray)data["nodes"],data["assets"] as JArray);
            for(int i=0;i<typefaces.Count;i++){
                if(panelOnly&&data["fonts"]?[i]?["panelMetrics"]==null)continue;
                var font=typefaces[i];
                var path=AssetDatabase.GetAssetPath(font);
                if(!(AssetImporter.GetAtPath(path) is TrueTypeFontImporter importer)||!importer.includeFontData){
                    if(!panelOnly)report.Warn("PS327",font.name,"Font data is not embedded. Only existing atlases and authored metrics are available for this face.");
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
                    bool needsRecords=report.callSites.Keys.Any(k=>k.StartsWith("UnityEngine.TextCore.LowLevel.FontEngine.Get",StringComparison.Ordinal)&&k.Contains("Records("));
                    CaptureFace(font,face,needsRecords,coverage);
                }
                catch(Exception ex){report.Error("PS327",font.name,ex.GetBaseException().Message);}
            }
            if(!panelOnly){
                AddPortableFace(engine,faces,coverage);
                coverage.Report(report);
            }else if(faces.Count==0){
                data.Remove("fontEngine");
                return;
            }
            if(faces.Count>0||report.callSites.Keys.Any(k=>k.StartsWith("UnityEngine.TextCore.LowLevel.FontEngine.LoadFontFace(System.Byte[]",StringComparison.Ordinal))){
                engine["native"]=true;
                if(!options.native)report.Error("PS327",report.scene,"Enable native modules to load font faces at runtime.");
            }
        }

        // Fonts supplied by the author take precedence. Never open an OS
        // path while exporting. This final face is a portable alternative for
        // TextCore's fallback query, and has no UnityEngine.Font instance ID.
        internal static bool AppendEmoji(JArray faces,FontCoverage coverage,EmojiFallbackMode mode,bool records=false)
        {
            if(mode==EmojiFallbackMode.Disabled||mode==EmojiFallbackMode.WhenMissing&&coverage.Unresolved==0)
                return false;
            var path=Path.Combine(Format.PackageRoot,"Tools~","NotoEmoji.ttf");
            var raw=File.ReadAllBytes(path);
            var bytes=Convert.ToBase64String(raw);
            if(faces.OfType<JObject>().Any(item=>(string)item["bytes"]==bytes))return false;
            const string stem="PolySpecs-NotoEmoji";
            string file=stem+".ttf";
            for(int i=1;faces.OfType<JObject>().Any(f=>string.Equals((string)f["file"],file,StringComparison.OrdinalIgnoreCase));i++)
                file=stem+"-"+i+".ttf";
            var face=new JObject{{"font",-1},{"file",file},{"bytes",bytes}};
            FontEngine.InitializeFontEngine();
            int missing=coverage.Unresolved;
            CaptureFace(null,face,false,coverage,raw);
            if(mode==EmojiFallbackMode.WhenMissing&&missing==coverage.Unresolved)return false;
            if(records)CaptureFace(null,face,true,null,raw);
            faces.Add(face);
            return true;
        }

        void AddPortableFace(JObject engine,JArray faces,FontCoverage coverage)
        {
            const string call="UnityEngine.TextCore.Text.TextSettings.TryGetOSFallbackFontReference(";
            if(options.emojiFallback==EmojiFallbackMode.Disabled||
               !report.callSites.Keys.Any(k=>k.StartsWith(call,StringComparison.Ordinal)))return;
            if(options.emojiFallback==EmojiFallbackMode.WhenMissing&&(!options.native||!coverage.AllowsFallback))return;
            try{
                bool records=report.callSites.Keys.Any(k=>k.StartsWith("UnityEngine.TextCore.LowLevel.FontEngine.Get",StringComparison.Ordinal)&&k.Contains("Records("));
                if(AppendEmoji(faces,coverage,options.emojiFallback,records))engine["emojiFallback"]=true;
            }
            catch(Exception ex){report.Error("PS483","Noto Emoji",ex.GetBaseException().Message);}
        }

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

        // Selection works on laid-out characters. Store coverage, not font
        // outlines or a dependence on the OS font collection of the Mac.
        JObject TextLayoutFaces()
        {
            var layout=new JObject();
            FontEngine.InitializeFontEngine();
            var seen=new System.Collections.Generic.Dictionary<Font,JArray>();
            JArray Ranges(Font font)
            {
                if(!font)return null;
                if(seen.TryGetValue(font,out var cached))return cached;
                var info=new JObject();
                try{
                    CaptureFace(font,info,false,characters:true);
                }catch(Exception ex) when(ex is MissingMethodException||ex is InvalidDataException||
                    ex is TargetInvocationException||ex is NotSupportedException){
                    report.Warn("PS327",font.name,"Text selection cannot resolve missing glyphs. "+ex.GetBaseException().Message);
                }
                return seen[font]=info["coverage"] as JArray;
            }
            var fallback=Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            layout["default"]=Ranges(fallback);
            try{
                var extra=FallbackCharacterRanges();
                if(extra!=null)layout["fallback"]=extra;
            }catch(Exception ex) when(ex is MissingMethodException||ex is InvalidDataException||
                ex is TargetInvocationException||ex is NotSupportedException){
                report.Warn("PS327","Text selection","Unity fallback fonts are unavailable. "+ex.GetBaseException().Message);
            }
            var faces=new JObject();
            for(int index=0;index<typefaces.Count;index++){
                var font=typefaces[index];
                if(!font||font==fallback||!(AssetImporter.GetAtPath(AssetDatabase.GetAssetPath(font)) is
                    TrueTypeFontImporter importer)||!importer.includeFontData)continue;
                var ranges=Ranges(font);
                if(ranges!=null)faces[index.ToString(System.Globalization.CultureInfo.InvariantCulture)]=ranges;
            }
            if(faces.Count>0)layout["fonts"]=faces;
            return layout;
        }

        // Use Unity's own fallback order. IMGUI creates monochrome TextCore
        // faces for these families. Only record scalar coverage. No system
        // font files, family names or glyph images are part of the Lens.
        static JArray FallbackCharacterRanges()
        {
            var get=typeof(Font).GetMethod("GetOSFallbacks",FaceMethods,null,Type.EmptyTypes,null);
            var handle=typeof(FontEngine).Assembly.GetType("UnityEngine.TextCore.LowLevel.FontFaceHandle");
            if(handle==null||get==null)return null;
            var names=get.Invoke(null,null) as string[];
            if(names==null||names.Length==0)return null;
            var load=FaceMethod("LoadFontFace",typeof(string),typeof(string),typeof(float),handle.MakeByRefType());
            var release=FaceMethod("UnloadFontFace",handle);
            var color=FaceMethod("IsColorFontFace",handle);
            var available=new System.Collections.Generic.HashSet<int>();
            foreach(var name in names.Distinct()){
                if(string.IsNullOrEmpty(name))continue;
                object[] input={name,null,64f,null};
                if((FontEngineError)load.Invoke(null,input)!=FontEngineError.Success)continue;
                var arguments=new[]{input[3]};
                try{
                    if(!(bool)color.Invoke(null,arguments))
                        available.UnionWith(FaceCharacters(new[]{handle},arguments));
                }finally{release.Invoke(null,arguments);}
            }
            return available.Count==0?null:CompressedGlyphRanges(available);
        }

        static System.Collections.Generic.IEnumerable<int> FaceCharacters(Type[] types,object[] arguments)
        {
            var map=FaceMethod("GetCharacterMap",types).Invoke(null,arguments) as
                System.Collections.Generic.Dictionary<uint,System.Collections.Generic.List<int>>;
            if(map==null)throw new NotSupportedException("Unknown character map format.");
            return map.Where(pair=>pair.Key!=0).SelectMany(pair=>pair.Value);
        }

        static JArray CompressedGlyphRanges(System.Collections.Generic.IEnumerable<int> codes)
        {
            var ranges=new JArray();
            int first=-1,last=-1;
            foreach(var code in codes.Distinct().OrderBy(v=>v)){
                if(code<0||code>0x10ffff)continue;
                if(first<0||code!=last+1){
                    if(first>=0){ranges.Add(first);ranges.Add(last);}
                    first=code;
                }
                last=code;
            }
            if(first>=0){ranges.Add(first);ranges.Add(last);}
            return ranges;
        }

        // The newer TextCore reads features from a specific face. Its
        // handle type is internal to Unity, even for a public Font asset.
        // Pair each successful load with the matching unload overload.
        const BindingFlags FaceMethods=BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Static;
        static MethodInfo FaceMethod(string name,params Type[] parameters)=>
            typeof(FontEngine).GetMethod(name,FaceMethods,null,parameters,null)
                ??throw new MissingMethodException(typeof(FontEngine).FullName,name);

        internal static void CaptureFace(Font font,JObject face,bool needsRecords,FontCoverage coverage=null,byte[] raw=null,bool characters=false)
        {
            var handle=typeof(FontEngine).Assembly.GetType("UnityEngine.TextCore.LowLevel.FontFaceHandle");
            var types=handle==null?Type.EmptyTypes:new[]{handle};
            var release=FaceMethod("UnloadFontFace",types);
            var details=FaceMethod("GetFaceInfo",types);
            var arguments=Array.Empty<object>();
            FontEngineError status;
            if(handle==null)status=raw==null?FontEngine.LoadFontFace(font,64):FontEngine.LoadFontFace(raw,64);
            else{
                var load=FaceMethod("LoadFontFace",raw==null?typeof(Font):typeof(byte[]),typeof(float),typeof(int),handle.MakeByRefType());
                object[] input={(object)raw??font,64f,0,null};
                status=(FontEngineError)load.Invoke(null,input);
                arguments=new[]{input[3]};
            }
            if(status!=FontEngineError.Success)
                throw new InvalidDataException("Unity could not open the imported face ("+status+").");
            try{
                var info=(UnityEngine.TextCore.FaceInfo)details.Invoke(null,arguments);
                face["family"]=info.familyName;
                face["style"]=info.styleName;
                // Keep Unity's face order and family/style labels for collections.
                // Do not change the active editor face or enumerate host fonts.
                var names=typeof(FontEngine).GetMethod("GetFontFaces",FaceMethods,null,types,null);
                if(names?.Invoke(null,arguments) is string[] labels&&labels.Length>0)
                    face["faces"]=new JArray(labels);
                if(characters)face["coverage"]=CompressedGlyphRanges(FaceCharacters(types,arguments));
                coverage?.Inspect(types,arguments);
                if(needsRecords)CaptureFeatures(face,types,arguments);
            }finally{release.Invoke(null,arguments);}
        }

        // Capture design units once for each imported face. Flatten the
        // numeric records to keep the per-Lens cost small.
        static void CaptureFeatures(JObject face,Type[] types,object[] arguments)
        {
            foreach(var kind in new[]{"LigatureSubstitution","PairAdjustment","MarkToBaseAdjustment","MarkToMarkAdjustment"}){
                var method=FaceMethod("GetAll"+kind+"Records",types);
                if(!(method.Invoke(null,arguments) is Array records)||records.Length==0)continue;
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
