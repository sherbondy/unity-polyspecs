using System;
using UnityEngine;
using TMPro;
using System.IO;
using System.Reflection;
using UnityEngine.TextCore.LowLevel;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class LexiconTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[4];
    public float[] samples = new float[4096];
    public string failure;
    public bool complete;
    void Check(bool success, string reason)
    {
        checks++;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Note(float x)
    {
        if (!float.IsFinite(x)) failure = "Nonfinite measurement";
        samples[count++] = x;
    }

    void Note(bool b) => Note(b ? 1f : 0f);
    void Note(Vector2 v) { Note(v.x); Note(v.y); }
    void Note(Vector3 v) { Note(v.x); Note(v.y); Note(v.z); }
    void Note(Quaternion v) { Note(v.x); Note(v.y); Note(v.z); Note(v.w); }
    void Note(Rect v) { Note(v.x); Note(v.y); Note(v.width); Note(v.height); }
    void End() => sections[stage++] = count;

    public Font sourceFont;
    void Start() {
        var t=typeof(TMP_FontAsset).Assembly.GetType("TMPro.TMP_DynamicFontAssetUtilities",true);
        var r=t.GetNestedType("FontReference",BindingFlags.Public);
        var lookup=t.GetMethod("TryGetSystemFontReference",new[]{typeof(string),typeof(string),r.MakeByRefType()});
        Check(lookup!=null,"lookup table");
        Note(lookup!=null); End();

        Check(sourceFont,"import");
        string family=null,style=null;
        foreach(string path in Font.GetPathsToOSFonts()){
            if(!path.EndsWith(".ttf",StringComparison.OrdinalIgnoreCase)||!File.Exists(path))continue;
            if((int)FontEngine.LoadFontFace(path)!=0)continue;
            var info=FontEngine.GetFaceInfo();
            FontEngine.UnloadFontFace();
            if(string.IsNullOrEmpty(info.familyName)||info.styleName!="Regular")continue;
            family=info.familyName;style=info.styleName;break;
        }
        Check(!string.IsNullOrEmpty(family),"regular face");
        object[] args={family,style,null};
        var ok=(bool)lookup.Invoke(null,args);
        Note(ok);
        Check(ok,"family");
        var face=args[2];
        Note((string)r.GetField("familyName").GetValue(face)==family);
        Note((string)r.GetField("styleName").GetValue(face)=="Regular");
        int faceIndex=(int)r.GetField("faceIndex").GetValue(face);Note(faceIndex>=0);
        End();
        string file=(string)r.GetField("filePath").GetValue(face);
        Note(File.Exists(file));Note((int)FontEngine.LoadFontFace(file,40,faceIndex));
        Note(FontEngine.GetFaceInfo().familyName==family);
        Note((int)FontEngine.UnloadFontFace());
        End();
        args[0]="Missing Family___556"; args[1]=null;
        Note(!(bool)lookup.Invoke(null,args));
        Note((string)r.GetField("filePath").GetValue(args[2])==null);
        End(); complete=true;
    }
}
