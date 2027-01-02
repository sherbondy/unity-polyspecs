using System;
using UnityEngine;
using UnityEngine.UIElements;
using Unity.Localization;

// A texture and a sprite share a table, but require distinct closed
// delegate and virtual dispatch identities in the same live panel.
[DefaultExecutionOrder(28000)]
public sealed class BookplateTrial : MonoBehaviour
{
    public UIDocument board;
    public Texture2D north, south;
    public Sprite up, down;
    [SerializeReference] public LocalizedStringList captions;
    [SerializeReference] public ILocalizedStringList mirror;
    public int count, stage, checks;
    public int[] sections = new int[9];
    public float[] samples = new float[768];
    public string failure;
    public bool complete;
    Image poster, icon;
    LocalizedAsset<Texture2D> current;
    LocalizedAsset<Sprite> glyph;
    Label label;
    int changes;
    string first;

    void Check(bool success, string reason)
    {
        checks++;
        samples[count++] = success ? 1f : 0f;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Changed(System.Collections.Generic.List<string> names)
    {
        changes++;
        first = names.Count > 0 ? names[0] : null;
    }

    void Picture(Texture2D expected, Sprite mark, string title)
    {
        Check(ReferenceEquals(poster.image, expected), "Texture binding");
        Check(ReferenceEquals(icon.sprite, mark), "Sprite binding");
        Check(label.text == title, "Text binding");
        samples[count++] = poster.image ? poster.image.width : -1;
        samples[count++] = icon.sprite ? icon.sprite.rect.width : -1;
        samples[count++] = label.text.Length;
    }

    void Captions(string a, string b)
    {
        var list = mirror.GetLocalizedList();
        var later = captions.GetLocalizedListAsync().GetAwaiter().GetResult();
        Check(list.Count == 2 && list[0] == a && list[1] == b, "List split");
        Check(later.Count == 2 && later[0] == a && later[1] == b, "Async split");
        Check(first == a, "Live list");
        samples[count++] = list[1].Length;
    }

    void Update()
    {
        if (complete) return;
        var settings = LocalizationSettings.Instance;
        if (stage == 0)
        {
            LocalizationSettings.SelectedLocale = settings.GetLocale("en");
            Check(ReferenceEquals(captions, mirror), "Serialized alias");
            Check(captions.Separator == " / ", "Serialized separator");
            mirror.ListChanged += Changed;
            var panel = board.rootVisualElement;
            panel.Add(poster = new Image());
            panel.Add(icon = new Image());
            panel.Add(label = new Label());
            poster.style.height = 80;
            icon.style.height = 40;
            current = new LocalizedAsset<Texture2D> { TableReference = "Routes", TableEntryReference = "Map" };
            glyph = new LocalizedAsset<Sprite> { TableReference = "Routes", TableEntryReference = "Glyph" };
            poster.SetBinding("image", current);
            icon.SetBinding("sprite", glyph);
            label.SetBinding("text", new LocalizedString { TableReference = "Routes", TableEntryReference = "Names" });
        }
        else if (stage == 1)
        {
            Picture(north, up, "Pier / Dock");
            Captions("Pier", "Dock");
            LocalizationSettings.SelectedLocale = settings.GetLocale("fr");
        }
        else if (stage == 2)
        {
            Picture(south, down, "Quai / Port");
            Captions("Quai", "Port");
            current.LocaleOverride = "en";
        }
        else if (stage == 3)
        {
            Picture(north, down, "Quai / Port");
            Check(ReferenceEquals(icon.GetBinding("sprite"), glyph), "Binding identity");
            poster.ClearBinding("image");
            icon.ClearBindings();
            LocalizationSettings.SelectedLocale = settings.GetLocale("en");
        }
        else if (stage == 4)
        {
            Picture(north, down, "Pier / Dock");
            Captions("Pier", "Dock");
            Check(poster.GetBinding("image") == null && icon.GetBinding("sprite") == null, "Removed binding");
            icon.SetBinding("sprite", glyph);
            current.LocaleOverride = default;
            poster.SetBinding("image", current);
        }
        else if (stage == 5)
        {
            Picture(north, up, "Pier / Dock");
            mirror.ListChanged -= Changed;
            LocalizationSettings.SelectedLocale = settings.GetLocale("fr");
        }
        else if (stage == 6)
        {
            Picture(south, down, "Quai / Port");
            Check(first == "Pier", "Removed list subscriber");
            poster.RemoveFromHierarchy();
            icon.RemoveFromHierarchy();
            LocalizationSettings.SelectedLocale = settings.GetLocale("en");
        }
        else if (stage == 7)
        {
            Check(label.text == "Pier / Dock", "Connected label");
            board.rootVisualElement.Add(icon);
            board.rootVisualElement.Add(poster);
        }
        else
        {
            Picture(north, up, "Pier / Dock");
            poster.ClearBindings();
            icon.ClearBindings();
            label.ClearBindings();
        }
        samples[count++] = changes;
        sections[stage++] = count;
        complete = stage == sections.Length;
    }
}
