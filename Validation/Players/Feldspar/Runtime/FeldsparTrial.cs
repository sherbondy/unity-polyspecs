using System;
using System.Collections.Generic;
using UnityEngine;
using System.Reflection;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class FeldsparTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[7];
    public float[] samples = new float[512];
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


    public interface ICodec { string Encode(int symbol); }
    public sealed class Glyph : ICodec
    {
        public string Encode(int symbol)
        {
            if (symbol < 0) throw new NotSupportedException();
            return char.ConvertFromUtf32(symbol);
        }
    }

    // Older plug-ins enumerate AppDomain. Compare the same lookup
    // through the current Unity player API before creating the extension.
#pragma warning disable UAC0005
    static Assembly Find(string name)
    {
        foreach (var item in AppDomain.CurrentDomain.GetAssemblies())
            if (item.GetName().Name == name) return item;
        return null;
    }

    void Roundtrip(ICodec writer, int cp)
    {
        string str = writer.Encode(cp);
        int n = str.Length == 1 ? str[0] : char.ConvertToUtf32(str[0], str[1]);
        Note(str.Length); Note(n);
        Note(char.IsSurrogatePair(str, 0));
        Note(char.ConvertToUtf32(str, 0));
        Check(n == cp, "unicode scalar"); End();
    }

    void Start()
    {
        var domain = AppDomain.CurrentDomain;
        var plugin = typeof(Glyph);
        var owner = plugin.Assembly;
        var module = owner.GetName().Name;
        var loaded = domain.GetAssemblies();
        Note(domain == AppDomain.CurrentDomain);
        Note(loaded != domain.GetAssemblies());
        Note(Find(module) == owner);
        Note(Find(typeof(MonoBehaviour).Assembly.GetName().Name) == typeof(MonoBehaviour).Assembly);
        Note(Find(typeof(string).Assembly.GetName().Name) == typeof(string).Assembly);
        bool known = false;
        foreach (var item in UnityEngine.Assemblies.CurrentAssemblies.GetLoadedAssemblies())
            if (item == owner) known = true;
        Note(known);
#pragma warning restore UAC0005
        Check(known && Find(module) == owner, "player assembly lookup");
        End();
        var resolved = Find(module).GetType(plugin.FullName, true);
        Note(resolved == plugin);
        Note(resolved.IsNestedPublic);
        Note(typeof(ICodec).IsAssignableFrom(resolved));
        Note(Type.GetType(plugin.AssemblyQualifiedName) == plugin);
        Note(owner.GetType(plugin.FullName + "NotInstalled") == null);
        Check(resolved == plugin && typeof(ICodec).IsAssignableFrom(resolved), "extension type");
        End();
        var writer = (ICodec)Activator.CreateInstance(resolved);
        const string slot = "PolySpecs.Feldspar.Codec";
        var previous = domain.GetData(slot);
        try
        {
            domain.SetData(slot, writer);
            Note(ReferenceEquals(writer, domain.GetData(slot)));
            writer = (ICodec)domain.GetData(slot);
        }
        finally { domain.SetData(slot, previous); }
        Note(ReferenceEquals(previous, domain.GetData(slot)));
        Note(writer.GetType() == plugin);
        End();
        Roundtrip(writer, 0x4E95);
        Roundtrip(writer, 0x1F3A5);
        Roundtrip(writer, 0x10FFFF);
        int errors = 0;
        try { writer.Encode(-1); } catch (NotSupportedException) { errors++; }
        try { writer.Encode(0xD800); } catch (ArgumentOutOfRangeException) { errors++; }
        try { char.ConvertToUtf32('A', 'B'); } catch (ArgumentOutOfRangeException) { errors++; }
        try { char.ConvertToUtf32("\uD800.", 0); }
        catch (ArgumentException e) { if (e.GetType() == typeof(ArgumentException)) errors++; }
        try { char.ConvertToUtf32(null, 0); } catch (ArgumentNullException) { errors++; }
        try { char.IsSurrogatePair(null, 0); } catch (ArgumentNullException) { errors++; }
        try { char.Parse(null); } catch (ArgumentNullException) { errors++; }
        Note(errors);
        Check(errors == 7, "invalid symbols");
        End();
        complete = true;
    }
}
