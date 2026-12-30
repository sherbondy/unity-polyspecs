using System;
using UnityEngine;
using System.Collections;
using U = UnityEngine.Object;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class LadingTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[7];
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

    public TextAsset cargo;
    const string a="assets/routes/north.txt";
    const string b="assets/routes/south.txt";
    IEnumerator Start()
    {
        var bundle=AssetBundle.LoadFromMemory(cargo.bytes);
        Check(bundle && bundle.name=="coast","Mount");
        Note(bundle.Contains(a));Note(bundle.Contains(b));
        Note(bundle.GetAllAssetNames().Length);End();

        var north=bundle.LoadAsset<TextAsset>(a);
        Check(north && north.text=="Northern quay","Typed asset");
        Note(north.name=="north");Note(north.text.Length);
        Type type=north.GetType();
        Note(type==typeof(TextAsset));
        Note(bundle.LoadAsset(a,type)==north);
        Note(bundle.LoadAsset(a,typeof(U))==north);
        Note(bundle.LoadAsset(a)==north);
        Note(bundle.LoadAsset(a,typeof(Texture))==null);
        Note(bundle.LoadAsset<Texture>(b)==null);
        End();
        var child=bundle.LoadAssetWithSubAssets(a,type);
        var all=bundle.LoadAllAssets(type);
        var south=bundle.LoadAsset<TextAsset>(b);
        Check(south&&south.text=="South pier","Second file");
        Note(child.Length);Note(child[0]==north);Note(all.Length);
        Note(bundle.LoadAllAssets().Length);Note(bundle.LoadAllAssets<TextAsset>().Length);
        Note(bundle.LoadAssetWithSubAssets<TextAsset>(b)[0]==south);
        Note(bundle.LoadAllAssets<Texture>().Length);End();

        var first=bundle.LoadAssetAsync(a,typeof(U));
        var both=bundle.LoadAllAssetsAsync(type);
        var third=bundle.LoadAssetWithSubAssetsAsync<TextAsset>(a);
        var skip=bundle.LoadAssetAsync<Material>(b);
        yield return first;yield return both;yield return third;yield return skip;
        Check(first.isDone&&first.asset==north,"Request asset");
        Check(both.isDone&&both.allAssets.Length==2,"All files");
        Note(first.asset==north);Note(both.allAssets.Length); Note(third.asset==north);
        Note(third.allAssets.Length); Note(skip.isDone); Note(skip.asset==null);End();

        Note(bundle.LoadAsset("absent",type)==null);
        Note(bundle.LoadAsset("ASSETS/ROUTES/NORTH.TXT",type)==north);
        Note(bundle.LoadAsset("north.txt",type)==north);Note(bundle.LoadAsset("north",type)==north);
        Note(bundle.LoadAsset("assets/routes/north",type)==north);
        Check(bundle.LoadAsset(b,typeof(TextAsset))==south,"Other reference");End();
        int rejected=0;
        try { bundle.LoadAsset(a,(Type)null); } catch(NullReferenceException) { rejected|=1; }
        try { bundle.LoadAsset(null,type); } catch(NullReferenceException) { rejected|=2; }
        try { bundle.LoadAsset("",type); } catch(ArgumentException) { rejected|=4; }
        Note(rejected);
        Check(rejected==7,"Validation");End();
        bundle.Unload(false);
        Check(north&&south&&north!=south,"Keep loaded");
        Note(north.text.Length); Note(south.text.Length);End();
        complete=true;
    }
}
