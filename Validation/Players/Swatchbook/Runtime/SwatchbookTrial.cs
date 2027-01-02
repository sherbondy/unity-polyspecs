using System;
using System.Threading;
using Unity.Localization;
using UnityEngine;

[DefaultExecutionOrder(28000)]
public sealed class SwatchbookTrial : MonoBehaviour
{
    public LocalizedAsset<Texture2D> poster;
    public Texture2D english, french, alternate;
    public int count, stage, checks;
    public int[] sections = new int[10];
    public float[] samples = new float[768];
    public string failure;
    public bool complete;
    Texture2D latest;
    int changes;

    void Check(bool success, string reason)
    {
        checks++;
        samples[count++] = success ? 1f : 0f;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Record(Texture2D actual, Texture2D expected, string reason)
    {
        Check(ReferenceEquals(actual, expected), reason);
        samples[count++] = actual ? actual.width : -1;
        samples[count++] = actual ? actual.height : -1;
    }

    void Show(Texture2D texture)
    {
        changes++;
        latest = texture;
    }

    void Update()
    {
        if (complete) return;
        var settings = LocalizationSettings.Instance;
        var en = settings.GetLocale("en");
        var fr = settings.GetLocale("fr");
        var db = LocalizationSettings.ResourceDatabase;
        if (stage == 0)
        {
            LocalizationSettings.SelectedLocale = en;
            Check(!poster.IsEmpty && !poster.HasLocaleOverride && poster.EnableFallback, "Serialized reference");
            Record(poster.GetLocalizedAsset(), english, "Initial poster");
            Record(db.GetLocalizedAsset<Texture2D>("Routes", 9007199254740993L, en), english, "64-bit id");
            Record(poster.GetLocalizedAssetAsync().GetAwaiter().GetResult(), english, "Initial async");
            poster.AssetChanged += Show;
            Record(latest, english, "Initial change notification");
        }
        else if (stage == 1)
        {
            Record(db.GetLocalizedAssetAsync<Texture2D>("Routes", "Map", fr).GetAwaiter().GetResult(), french, "Async override");
            Record(db.GetLocalizedAsset<Texture2D>("Routes", "Map", fr), french, "Cache hit");
            LocalizationSettings.SelectedLocale = fr;
            Record(latest, french, "Selected locale notification");
        }
        else if (stage == 2)
        {
            poster.LocaleOverride = "en";
            Record(poster.GetLocalizedAsset(), english, "Reference override");
            Record(poster.GetLocalizedAssetAsync().GetAwaiter().GetResult(), english, "Async override value");
            poster.RefreshAsset();
            Record(latest, english, "Refreshed override");
        }
        else if (stage == 3)
        {
            poster.LocaleOverride = default;
            poster.RefreshAsset();
            Record(latest, french, "Cleared override");
            var spare = new LocalizedAsset<Texture2D> { TableReference = "Routes", TableEntryReference = "Reserve", EnableFallback = true };
            Record(spare.GetLocalizedAsset(), alternate, "Fallback");
            spare.EnableFallback = false;
            Record(spare.GetLocalizedAsset(), null, "Suppressed fallback");
            Record(db.GetLocalizedAsset<Texture2D>("Routes", "Unlisted", fr), null, "Missing entry");
        }
        else if (stage == 4)
        {
            poster.AssetChanged -= Show;
            var table = db.GetTable("Routes", fr);
            var entry = table.GetEntry<AssetEntry>("Map");
            Record((Texture2D)entry.DirectAsset, french, "Backing object");
            entry.DirectAsset = alternate;
            Record(db.GetLocalizedAsset<Texture2D>("Routes", "Map", fr), french, "Cached object");
            db.ReleaseAssets(en);
            Record(db.GetLocalizedAsset<Texture2D>("Routes", "Map", fr), french, "Unrelated release");
            db.ReleaseAssets(fr);
            Record(poster.GetLocalizedAsset(), alternate, "Locale release");
        }
        else if (stage == 5)
        {
            var entry = db.GetTable("Routes", fr).GetEntry<AssetEntry>("Map");
            entry.DirectAsset = french;
            db.ReleaseAllAssets();
            Record(db.GetLocalizedAssetAsync<Texture2D>("Routes", "Map", fr).GetAwaiter().GetResult(), french, "Full release");
            Record(poster.GetLocalizedAsset(), french, "Refetch after release");
            LocalizationSettings.SelectedLocale = en;
            Record(latest, french, "Unsubscribed");
        }
        else if (stage == 6)
        {
            using var cancel = new CancellationTokenSource();
            cancel.Cancel();
            bool cancelled = false;
            try { db.GetLocalizedAssetAsync<Texture2D>("Routes", "Reserve", en, cancel.Token).GetAwaiter().GetResult(); }
            catch (OperationCanceledException) { cancelled = true; }
            Check(cancelled, "Cancelled reader");
            Record(db.GetLocalizedAssetAsync<Texture2D>("Routes", "Reserve", en).GetAwaiter().GetResult(), alternate, "Fresh reader");
        }
        else if (stage == 7)
        {
            var prior = changes;
            poster.AssetChanged += Show;
            Check(changes == prior + 1, "Subscribe after release");
            Record(latest, english, "New subscriber");
            LocalizationSettings.SelectedLocale = fr;
            LocalizationSettings.SelectedLocale = en;
            Record(latest, english, "Rapid switch");
        }
        else if (stage == 8)
        {
            Record(latest, english, "Stable after delayed release");
            var other = new LocalizedAsset<Texture2D> { TableReference = "Routes", TableEntryReference = "Reserve" };
            Record(other.GetLocalizedAsset(), alternate, "Adjacent id");
            poster.AssetChanged -= Show;
        }
        else
        {
            Record(poster.GetLocalizedAsset(), english, "Last poster");
            db.ReleaseAllAssets();
        }
        samples[count++] = changes;
        sections[stage++] = count;
        complete = stage == sections.Length;
    }
}
