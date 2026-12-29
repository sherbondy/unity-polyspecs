using System;
using UnityEngine;
using Unity.Collections;
using Unity.Collections.LowLevel.Unsafe;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class OctetsTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[9];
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

    public TextAsset table;

    [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
    struct Pair { public ushort first, second; }

    void Record(TextAsset asset)
    {
        Note((int)asset.dataSize);
        var bytes = asset.bytes;
        var raw = asset.GetData<byte>();
        Note(raw.Length);
        for (int i=0;i<raw.Length;i++) { Note(raw[i]); Note(raw[i] == bytes[i]); }
        string body = asset.text;
        Note(body == asset.ToString());
        Note(body.Length);
        for (int i=0;i<body.Length;i++) Note((int)body[i]);
        if (bytes.Length>0) {
            bytes[0] ^= 0x7f;
            Note(raw[0] != bytes[0]);
        }
    }


    static string TablePath(string shift) => "PolySpecsTables/"+shift+"/Main";
    static string FileName<T>() => typeof(T).Name;
    static T Lookup<T>(bool local) where T:UnityEngine.Object
    {
        string key = local ? FileName<T>() : string.Format("PolySpecsTables/{0}", FileName<T>());
        return Resources.Load(key) as T;
    }

    void ResourcesFor(bool night)
    {
        string section;
        if (night) section="Night"; else section="Day";
        string key=TablePath(section);
        var item=Resources.Load<TextAsset>(key);
        var type=night ? typeof(TextAsset) : typeof(UnityEngine.Object);
        var byType=Resources.Load(key,type);
        var entries=Resources.LoadAll<TextAsset>(night ? "PolySpecsTables/Night" : "PolySpecsTables/Day");
        Check(item && item==byType && entries.Length==1 && entries[0]==item, "Single and folder share asset");
        Note(entries.Length);
        Note(item==byType);
        Note(entries[0].bytes[0]); Note(entries[0].bytes[1]);
    }

    unsafe void Packed()
    {
        var words = table.GetData<ushort>();
        var pairs = table.GetData<Pair>();
        Note(words.Length);
        Note(pairs.Length);
        Check(pairs.Length == 4 && words.Length == 8, "Packed row count");
        for (int i=0;i<pairs.Length;i++) {
            Note((int)pairs[i].first); Note((int)pairs[i].second);
            Check(pairs[i].first == words[2*i] && pairs[i].second == words[2*i+1], "Shared row");
        }
        var rows = new NativeSlice<Pair>(pairs,1,2);
        Note((int)rows[0].first); Note((int)rows[1].second);
        var first = NativeArrayUnsafeUtility.GetUnsafeReadOnlyPtr(words);
        var second = NativeArrayUnsafeUtility.GetUnsafeReadOnlyPtr(pairs);
        Note(first == second);
    }

    unsafe void Update()
    {
        if (complete) return;
        switch (stage) {
            case 0:
                Record(table);
                Packed();
                break;
            case 1:
                var source = new byte[] { 70,0xef,0xbb,0xbf,65,66,0,90,88 };
                var span = new System.ReadOnlySpan<byte>(source,1,7);
                var owned = new TextAsset(span);
                source[4]=0;
                Record(owned);
                break;
            case 2:
                Record(new TextAsset(new System.ReadOnlySpan<byte>(new byte[]{0xff,0xfe,65,0,0x71,0x67,0xAC,0x4E})));
                Record(new TextAsset(new System.ReadOnlySpan<byte>(new byte[]{0xfe,0xff,0,65,0,66})));
                break;
            case 3:
                Record(new TextAsset(new System.ReadOnlySpan<byte>(new byte[]{0xff,0xfe,0,0,0x15,0xF3,1,0})));
                Record(new TextAsset(new System.ReadOnlySpan<byte>(new byte[]{0,0,0xfe,0xff,0,1,0xF3,0x15})));
                break;
            case 4:
                Record(new TextAsset(new System.ReadOnlySpan<byte>(new byte[]{0xed,0xa0,0x80,0xe0,0x9f,0x93,0xff})));
                Record(new TextAsset(new System.ReadOnlySpan<byte>(new byte[]{0xff,0xfe,0,0,65,0})));
                Record(new TextAsset(new System.ReadOnlySpan<byte>(new byte[]{0xfe,0xff,0,64,0})));
                Record(new TextAsset(new System.ReadOnlySpan<byte>(new byte[]{0xef,0xbb,0xbf,65,0xfe})));
                break;
            case 5:
                Record(new TextAsset("A\uFEFFこんにちは"));
                Record(new TextAsset());
                Record(new TextAsset(System.ReadOnlySpan<byte>.Empty));
                break;
            case 6:
                var odd = new TextAsset("abc");
                bool rejected = false;
                try { odd.GetData<int>(); } catch (System.ArgumentException) { rejected=true; }
                Note(rejected);
                Check(rejected, "Misaligned record rejected");
                break;
            case 7:
                var local = new TextAsset("abcd");
                var byteView = local.GetData<byte>();
                var wordView = local.GetData<ushort>();
                var labels = local.text;
                try { byteView[2] = 90; Note(true); } catch (System.InvalidOperationException) { Note(false); }
                Note((int)wordView[1]); Note(local.text == labels);
                Record(local);
                var clone = Instantiate(local);
                try { byteView[1] = 88; Note(true); } catch (System.InvalidOperationException) { Note(false); }
                Note((int)clone.GetData<byte>()[1]);
                Note(NativeArrayUnsafeUtility.GetUnsafeReadOnlyPtr(clone.GetData<byte>()) != NativeArrayUnsafeUtility.GetUnsafeReadOnlyPtr(byteView));
                break;
            case 8:
                ResourcesFor(false);
                ResourcesFor(true);
                var named = Lookup<TextAsset>(false);
                Check(named && named.bytes[1]==93, "Closed generic asset name");
                Note(named.bytes[0]); Note(named.bytes[1]);
                complete = true;
                break;
        }
        End();
    }
}
