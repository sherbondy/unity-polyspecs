using System;
using System.Collections.Generic;
using System.Reflection;
using System.Text;
using UnityEngine;

// A diagnostic client reads metadata, formats a nested failure and
// subscribes to logs. Neither path should instantiate this attribute.
public sealed class ColophonMarkAttribute : Attribute
{
    public ColophonMarkAttribute(LogType level, Type owner, string[] tags)
    {
        throw new InvalidOperationException("The attribute constructor ran.");
    }
    public bool Sticky { get; set; }
    public int Rank;
}

[DefaultExecutionOrder(28000)]
public sealed class ColophonTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[5];
    public float[] samples = new float[768];
    public string failure;
    public bool complete;
    int notifications;
    string trace;

    void Check(bool valid, string name)
    {
        ++checks;
        samples[count++] = valid ? 1 : 0;
        if (!valid && string.IsNullOrEmpty(failure)) failure = name;
    }

    [ColophonMark(LogType.Warning, typeof(ColophonTrial), new string[] { "east", "west" }, Sticky = true, Rank = 7)]
    public static void Note([System.Runtime.InteropServices.In] int value) { }

    void Metadata()
    {
        var method = typeof(ColophonTrial).GetMethod(nameof(Note));
        var entries = CustomAttributeData.GetCustomAttributes(method);
        Check(entries.Count == method.GetCustomAttributesData().Count, "Attribute count");
        bool found = false;
        foreach (var item in entries)
        {
            if (item.AttributeType != typeof(ColophonMarkAttribute)) continue;
            found = true;
            Check(item.Constructor.DeclaringType == item.AttributeType && item.Constructor.GetParameters().Length == 3, "Constructor");
            var list = item.ConstructorArguments;
            Check(list.Count == 3 && list[0].ArgumentType == typeof(LogType) && (int)list[0].Value == 2, "Enum argument");
            Check((Type)list[1].Value == typeof(ColophonTrial), "Type argument");
            var tags = (IList<CustomAttributeTypedArgument>)list[2].Value;
            Check(tags.Count == 2 && tags.IsReadOnly && (string)tags[1].Value == "west", "Array argument");
            bool property = false, field = false;
            foreach (var pair in item.NamedArguments)
            {
                if (pair.IsField) field = pair.MemberName == "Rank" && (int)pair.TypedValue.Value == 7;
                else property = pair.MemberInfo.Name == "Sticky" && (bool)pair.TypedValue.Value;
            }
            Check(field && property, "Named arguments");
        }
        Check(found, "Method attributes");
        bool input = false;
        foreach (var flag in method.GetParameters()[0].CustomAttributes)
            input |= flag.AttributeType == typeof(System.Runtime.InteropServices.InAttribute);
        Check(input, "Parameter metadata");
    }

    unsafe void Text()
    {
        sbyte* text = stackalloc sbyte[8] { 65, -61, -87, 0, -30, -126, -84, 0 };
        Check(new string(text) == "Aé", "Terminator");
        Check(new string(text, 4, 3) == "€", "Byte offsets");
        Check(new string(text, 1, 6, Encoding.UTF8) == "é\0€", "Embedded zero");
        bool invalid = false;
        try { new string(text, 2, 1, new UTF8Encoding(false, true)); }
        catch (DecoderFallbackException) { invalid = true; }
        Check(invalid, "Strict decoder");
        char* wide = stackalloc char[4] { 'π', 'r', '\0', 's' };
        Check(new string(wide) == "πr", "Character terminator");
        Check(new StringBuilder().Append(wide, 4).ToString() == "πr\0s", "Builder copy");
    }

    unsafe void Frames()
    {
        byte* bytes = stackalloc byte[48];
        bytes[21] = 42;
        int n = Debug.ExtractStackTraceNoAlloc(bytes, 21, "");
        Check(n == 20 && bytes[21] == 42, "Trace capacity");
        Check(new string((sbyte*)bytes, 0, n, Encoding.UTF8) == "UnityEngine.Debug:Ex", "Trace prefix");
        var text = StackTraceUtility.ExtractStackTrace();
        int i = text.IndexOf("ColophonTrial:Frames", StringComparison.Ordinal);
        Check(i >= 0 && text.IndexOf("ColophonTrial:Update", StringComparison.Ordinal) > i, "Call order");
    }

    void ExceptionText()
    {
        Check(StackTraceUtility.ExtractStringFromException(new Exception("cold")).StartsWith("Exception: cold"), "Unthrown exception");
        try
        {
            try { throw new InvalidOperationException("inner"); }
            catch (Exception e) { throw new Exception("outer", e); }
        }
        catch (Exception e)
        {
            var text = StackTraceUtility.ExtractStringFromException(e);
            Check(text.Contains("InvalidOperationException: inner") && text.Contains("Rethrow as Exception: outer"), "Nested exception");
            Check(text.Contains("ColophonTrial.ExceptionText"), "Managed stack");
        }
    }

    void Watch(string message, string frames, LogType type)
    {
        if (type != LogType.Log || !message.StartsWith("Colophon ")) return;
        ++notifications;
        trace = frames;
    }

    void Observe()
    {
        var saved = Application.GetStackTraceLogType(LogType.Log);
        Application.logMessageReceived += Watch;
        try
        {
            Application.SetStackTraceLogType(LogType.Log, StackTraceLogType.ScriptOnly);
            Debug.Log("Colophon frames");
            Check(notifications == 1 && trace.Contains("ColophonTrial:Observe"), "Managed logging");
            Debug.LogFormat(LogType.Log, LogOption.NoStacktrace, null, "Colophon {0}", 7);
            Check(notifications == 2 && trace == "", "Per-message option");
            Application.SetStackTraceLogType(LogType.Log, StackTraceLogType.None);
            Debug.Log("Colophon suppressed");
            Check(notifications == 3 && trace == "", "Per-level option");
        }
        finally
        {
            Application.logMessageReceived -= Watch;
            Application.SetStackTraceLogType(LogType.Log, saved);
        }
        Debug.Log("Colophon detached");
        Check(notifications == 3 && Application.GetStackTraceLogType(LogType.Log) == saved, "Detach");
    }

    void Update()
    {
        if (complete || !string.IsNullOrEmpty(failure)) return;
        switch (stage)
        {
            case 0: Metadata(); break;
            case 1: Text(); break;
            case 2: Frames(); break;
            case 3: ExceptionText(); break;
            case 4: Observe(); break;
        }
        sections[stage++] = count;
        complete = stage == sections.Length;
    }
}
