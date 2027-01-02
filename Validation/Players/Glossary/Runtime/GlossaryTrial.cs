using System;
using System.Collections.Generic;
using Unity.Localization;
using UnityEngine;

[DefaultExecutionOrder(28000)]
public sealed class GlossaryTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[8];
    public float[] samples = new float[1024];
    public string failure;
    public bool complete;
    void Check(bool success, string reason)
    {
        checks++;
        samples[count++] = success ? 1f : 0f;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    const long map = 9007199254740993L;
    const long label = 9007199254740994L;
    long sign;

    void Update()
    {
        if (complete) return;
        var settings = LocalizationSettings.Instance;
        var db = LocalizationSettings.ResourceDatabase;
        var en = settings.GetLocale("en");
        var fr = settings.GetLocale("fr");
        var table = db.GetTable("Routes", en);
        var other = db.GetTable("Routes", fr);
        var shared = table.SharedData;
        if (stage == 0)
        {
            Check(ReferenceEquals(other.SharedData, shared), "Shared collection");
            Check(shared.GetId("Map") == map && shared.GetKey(map) == "Map", "Initial key");
            var row = shared.AddKey("Poster", label);
            Check(row.Id == label && shared.Entries.Count == 2, "Inserted key");
            Check(ReferenceEquals(row, shared.GetEntry(label)), "Lookup by id");
            var entry = table.AddStringEntry("Poster", "Board", false);
            Check(entry.KeyId == label && ReferenceEquals(entry.SharedEntry, row), "Shared row");
            Check(ReferenceEquals(entry.Table, table), "Back reference");
            other.AddStringEntry("Poster", "Panneau", false);
            Check(db.GetLocalizedString("Routes", "Poster", fr) == "Panneau", "Other table");
        }
        else if (stage == 1)
        {
            var row = shared.GetEntry("Poster");
            Check(shared.RenameKey(row.Id, "Label"), "Rename");
            Check(shared.GetEntry("Poster") == null && table.GetEntry("Poster") == null, "Old alias");
            Check(table.GetEntry("Label").KeyId == label && other.GetEntry("Label").KeyId == label, "New alias");
            Check(db.GetLocalizedString("Routes", label, en) == "Board", "Stable id");
            shared.SetKeyOrder(new long[] { label, map });
            Check(shared.Entries[0].Id == label && shared.Entries[1].Id == map, "Ordered keys");
            Check(shared.GetId("Map") == map, "Reindexed key");
        }
        else if (stage == 2)
        {
            var text = table.AddStringEntry("Legend", "Quay", false);
            sign = text.KeyId;
            Check(sign != 0 && sign != label && sign != map, "Generated key");
            Check(ReferenceEquals(text, table.GetEntry<StringEntry>(sign)), "Typed lookup");
            Check(table.GetEntry<AssetEntry>("Legend") == null, "Incompatible entry");
            var variant = table.AddStringVariant("Legend", "brief", "Q");
            Check(variant.KeyId == sign && variant.Value == "Quay", "Variant retains value");
            Check(table.Entries.Count == 3 && shared.Entries.Count == 3, "Converted entry count");
            Check(db.GetLocalizedString("Routes", "Legend", en) == "Quay", "Unset selector");
        }
        else if (stage == 3)
        {
            Check(table.RemoveVariant("Legend", "brief"), "Remove variant");
            var text = table.AddStringEntry("Legend", "Pier", true);
            Check(text.KeyId == sign, "Preserved generated id");
            Check(shared.IsSmart(sign), "Smart flag");
            Check(db.GetLocalizedString("Routes", sign, en) == "Pier", "Edited value");
            Check(!shared.IsSmart(map), "Independent flags");
        }
        else if (stage == 4)
        {
            table.RemoveEntry(label);
            Check(table.GetEntry("Label") == null, "Removed translation");
            Check(other.GetEntry("Label").KeyId == label, "Other translation retained");
            Check(shared.GetEntry(label) != null, "Key retained");
            other.RemoveEntry(label);
            shared.RemoveKey("Label");
            Check(shared.GetEntry(label) == null && shared.GetEntry("Label") == null, "Removed both aliases");
            Check(shared.GetId("Legend") == sign && shared.Entries.Count == 2, "Other keys retained");
        }
        else if (stage == 5)
        {
            var entry = table.GetEntry<StringEntry>(map);
            table.RemoveAllEntries();
            Check(table.Entries.Count == 0 && table.GetEntry(map) == null, "Emptied table");
            Check(other.GetEntry(map) != null && shared.Entries.Count == 2, "Shared data retained");
            table.AddEntry(entry);
            Check(ReferenceEquals(entry, table.GetEntry(map)), "Reintroduced translation");
            Check(db.GetLocalizedString("Routes", "Map", en) == "North", "Restored value");
        }
        else if (stage == 6)
        {
            other.RemoveAllEntries();
            table.RemoveAllEntries();
            shared.Clear();
            Check(shared.GetEntry("Map") == null && shared.GetEntry(sign) == null, "Cleared ids");
            Check(shared.Entries.Count == 0 && table.Entries.Count == 0 && other.Entries.Count == 0, "Empty collection");
            shared.AddKey("Gate", map);
            other.AddStringEntry("Gate", "Porte", false);
            Check(shared.GetKey(map) == "Gate", "Reused id");
        }
        else
        {
            Check(db.GetLocalizedString("Routes", map, fr) == "Porte", "Rebuilt table");
            Check(other.GetEntry("Map") == null && shared.GetEntry("Legend") == null, "No stale aliases");
        }
        samples[count++] = table.Entries.Count;
        samples[count++] = other.Entries.Count;
        samples[count++] = shared.Entries.Count;
        sections[stage++] = count;
        complete = stage == sections.Length;
    }
}
