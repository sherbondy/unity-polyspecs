using System;
using System.IO;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json;
using UnityEditor;
using UnityEngine;
using UnityEngine.TextCore.LowLevel;

if(!Application.isBatchMode || Application.isPlaying ||
   Directory.GetParent(Application.dataPath).Name!="CompatLab")
    throw new Exception("Use the private CompatLab Unity project.");
var inputs=AssetDatabase.FindAssets("t:Font",new[]{"Assets"}).Select(AssetDatabase.GUIDToAssetPath)
    .Where(p=>p.EndsWith(".ttf")||p.EndsWith(".otf")).OrderBy(p=>p,StringComparer.Ordinal);
var files=new List<object>();
int total=0;
try
{
    FontEngine.InitializeFontEngine();
    foreach(var file in inputs)
    {
        var font=AssetDatabase.LoadAssetAtPath<Font>(file);
        if(!(AssetImporter.GetAtPath(file) is TrueTypeFontImporter imp)||!imp.includeFontData)continue;
        var result=new List<object>();
        foreach(int size in new[]{12,16,32,48,86,133})
        {
            if(FontEngine.LoadFontFace(font,size)!=FontEngineError.Success)
                throw new Exception("Cannot open test font at "+size);
            var metrics=FontEngine.GetFaceInfo();
            var glyphs=new List<object>();
            foreach(int flags in new[]{0,1,2,8,10,32,34,32768})
            foreach(var ch in " .+-TAg9éΩßWmpij")
            {
                bool found=FontEngine.TryGetGlyphWithUnicodeValue(ch,(GlyphLoadFlags)flags,out var glyph);
                glyphs.Add(new{ch,flags,found,glyph});
                total++;
            }
            result.Add(new{size,metrics,glyphs});
        }
        files.Add(new{file,result});
    }
}
finally {FontEngine.UnloadFontFace();}
Directory.CreateDirectory("Builds");
File.WriteAllText("Builds/font-probe.json",JsonConvert.SerializeObject(files));
return new {fonts=files.Count,total};
