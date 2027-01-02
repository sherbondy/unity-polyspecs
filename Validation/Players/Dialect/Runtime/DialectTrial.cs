using System;
using System.Collections.Generic;
using Unity.Localization;
using UnityEngine;

// Runtime selectors can be shared by several keys in one serialization host.
[Serializable]
public sealed class DialectSelector : IVariantSelector
{
    public string choice;
    public string SelectorId => "Display";
    public string CurrentKey => choice;
    public IEnumerable<string> AvailableKeys => new[] { "narrow", "wide" };
}

[Serializable]
public sealed class DialectNote : IMetadata
{
    public string hint;
}

[DefaultExecutionOrder(28000)]
public sealed class DialectTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[7];
    public float[] samples = new float[1024];
    public string failure;
    public bool complete;
    void Check(bool success, string reason)
    {
        checks++;
        samples[count++] = success ? 1f : 0f;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Record(string text, string expected)
    {
        Check(text == expected, "Variant " + stage + " returned " + text);
        samples[count++] = text.Length;
        for (int i = 0; i < text.Length; ++i) samples[count++] = text[i];
    }

    void Update()
    {
        if (complete) return;
        var settings = LocalizationSettings.Instance;
        LocalizationSettings.SelectedLocale = settings.GetLocale(stage == 6 ? "fr" : "en");
        var table = LocalizationSettings.ResourceDatabase.GetTable("Routes", null);
        var shared = table.SharedData;
        var key = shared.GetEntry("Travel");
        var row = key.Metadata.GetMetadata<VariantSelectorMetadata>();
        var column = shared.Metadata.GetMetadata<VariantSelectorMetadata>();
        if (stage == 0)
        {
            Check(row.Selector == shared.GetEntry("Go").Metadata.GetMetadata<VariantSelectorMetadata>().Selector, "Alias");
            Check(row.Selector != column.Selector, "Distinct metadata");
            Check(key.Id == 9007199254740993L, "Wide id");
        }
        if (stage == 1) ((DialectSelector)row.Selector).choice = "wide";
        if (stage == 2) row.Selector = null;
        if (stage == 3)
        {
            column.Selector = new DialectSelector { choice = "narrow" };
        }
        if (stage == 4) ((DialectSelector)column.Selector).choice = "other";
        if (stage == 5) column.Selector = null;
        if (stage == 6) row.Selector = new DialectSelector { choice = "wide" };
        var local = new LocalizedString { TableReference = "Routes", TableEntryReference = "Travel" };
        string expected = stage == 0 || stage == 3 ? "Bus" : stage == 1 || stage == 2 ?
            "Bus station" : stage == 6 ? "Gare routiere" : "Station";
        Record(local.GetLocalizedString(), expected);
        var note = table.Metadata.GetMetadata<DialectNote>();
        Check(note.hint == (stage == 6 ? "fr" : "en"), "Table note");
        var entry = table.GetEntry(key.Id);
        Check(entry.Metadata.GetMetadata<DialectNote>().hint == "departure", "Resource entry note");
        Check(ReferenceEquals(key, entry.SharedEntry), "Shared entry reference");
        Check(key.Metadata.GetMetadata<DialectNote>().hint == "map", "Shared entry note");
        var transient = new DialectNote { hint = "override" };
        int notes = table.Metadata.Entries.Count;
        table.Metadata.AddMetadata(transient);
        Check(table.Metadata.Entries.Count == notes + 1 && ReferenceEquals(table.Metadata.Entries[notes], transient), "Runtime metadata addition");
        Check(table.Metadata.RemoveMetadata(transient), "Runtime metadata removal");
        Check(table.Metadata.Entries.Count == notes, "Runtime metadata lifetime");
        sections[stage++] = count;
        complete = stage == sections.Length;
    }
}
