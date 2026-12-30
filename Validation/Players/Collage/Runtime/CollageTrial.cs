using System;
using UnityEngine;
using UnityEngine.UIElements;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class CollageTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[10];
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

    public UIDocument board;
    VisualElement root, card, span, preview;
    Texture2D texture;
    int tick;

    void LengthValue(Length value)
    {
        Note(value.value); Note((int)value.unit); Note(value.IsAuto()); Note(value.IsNone());
    }

    void Paint(BackgroundPosition pos)
    {
        Note((int)pos.keyword); LengthValue(pos.offset);
    }
    void Paint(BackgroundSize dim)
    {
        Note((int)dim.sizeType); LengthValue(dim.x); LengthValue(dim.y);
    }
    void Paint(BackgroundRepeat repeat)
    {
        Note((int)repeat.x); Note((int)repeat.y);
    }

    void Aspect(float value)
    {
        Note(float.IsNaN(value));
        if (!float.IsNaN(value)) Note(value);
        else Note(0);
    }

    void Read(VisualElement element, bool placed)
    {
        var s = element.style;
        Note((int)s.aspectRatio.keyword); Aspect(s.aspectRatio.value.value);
        Note((int)s.backgroundPositionX.keyword); Paint(s.backgroundPositionX.value);
        Note((int)s.backgroundPositionY.keyword); Paint(s.backgroundPositionY.value);
        Note((int)s.backgroundSize.keyword); Paint(s.backgroundSize.value);
        Note((int)s.backgroundRepeat.keyword); Paint(s.backgroundRepeat.value);
        Note((int)s.unitySliceType.keyword); Note((int)s.unitySliceType.value);
        if (!placed) return;
        var r = element.resolvedStyle;
        Aspect(r.aspectRatio.value); Paint(r.backgroundPositionX); Paint(r.backgroundPositionY);
        Paint(r.backgroundSize); Paint(r.backgroundRepeat); Note((int)r.unitySliceType);
        Note(element.layout); Note(element.contentRect);
    }

    void Start()
    {
        root = board.rootVisualElement;
        card = new VisualElement();
        span = new VisualElement();
        preview = new VisualElement();
        Read(preview, false);
        End();
        var s = preview.style;
        s.position = Position.Absolute;
        s.left = 18; s.top = 30; s.width = 224; s.height = 144;
        texture = new Texture2D(16, 8, TextureFormat.RGBA32, false);
        for (int y = 0; y < 8; y++)
            for (int x = 0; x < 16; x++)
                texture.SetPixel(x, y, x < 4 ? Color.white : y < 5 ? Color.cyan : Color.blue);
        texture.Apply();
        s.backgroundImage = texture;
        s.backgroundPositionX = new BackgroundPosition(BackgroundPositionKeyword.Right, 12);
        s.backgroundPositionY = new BackgroundPosition(BackgroundPositionKeyword.Bottom, Length.Percent(10));
        Read(preview, false);
        End();
        s.backgroundSize = new BackgroundSize(Length.Percent(25), 32);
        var size = s.backgroundSize.value;
        Note(size.Equals(s.backgroundSize.value));
        size.x = 48;
        Paint(size);
        Paint(s.backgroundSize.value);
        size.sizeType = BackgroundSizeType.Cover;
        Paint(size);
        Note(size != s.backgroundSize.value);
        Check(s.backgroundSize.value.x.unit == LengthUnit.Percent, "Separate style value");
        Read(preview, false);
        End();
        s.backgroundRepeat = new BackgroundRepeat(Repeat.Round, Repeat.Space);
        s.unitySliceType = SliceType.Tiled;
        root.Add(preview);
        root.Add(card);
        card.style.position = Position.Absolute;
        card.style.left = 288;
        card.style.top = 48;
        card.style.width = 192;
        card.style.height = 180;
        card.style.flexDirection = FlexDirection.Row;
        card.style.alignItems = Align.FlexStart;
        card.style.backgroundColor = Color.blue;
        card.Add(span);
        span.style.width = 96;
        span.style.aspectRatio = 2;
        span.style.backgroundColor = Color.yellow;
    }

    void LateUpdate()
    {
        if (complete || ++tick < 3) return;
        Read(preview, true); Read(span, true);
        var s = preview.style;
        switch (tick)
        {
            case 3:
                s.backgroundSize = new BackgroundSize(BackgroundSizeType.Cover);
                s.backgroundPositionX = new BackgroundPosition(BackgroundPositionKeyword.Center);
                s.backgroundRepeat = new BackgroundRepeat(Repeat.NoRepeat, Repeat.Repeat);
                span.style.width = StyleKeyword.Auto;
                span.style.height = 48;
                span.style.aspectRatio = new Ratio(.5f);
                break;
            case 4:
                s.backgroundSize = new BackgroundSize(BackgroundSizeType.Contain);
                s.backgroundPositionY = new BackgroundPosition(BackgroundPositionKeyword.Top, 4);
                s.unitySliceType = SliceType.Sliced;
                span.style.width = 96;
                span.style.aspectRatio = 1;
                break;
            case 5:
                s.backgroundSize = new BackgroundSize(32, Length.Auto());
                s.backgroundRepeat = new BackgroundRepeat(Repeat.Repeat, Repeat.NoRepeat);
                s.backgroundPositionX = new BackgroundPosition(BackgroundPositionKeyword.Left, 5);
                s.height = StyleKeyword.Auto;
                s.aspectRatio = 2;
                span.style.aspectRatio = StyleKeyword.Null;
                break;
            case 6:
                s.backgroundSize = new BackgroundSize(Length.Auto(), Length.Percent(10));
                s.backgroundRepeat = new BackgroundRepeat(Repeat.NoRepeat, Repeat.Space);
                s.width = StyleKeyword.Auto;
                s.height = 128;
                s.aspectRatio = new Ratio(.75f);
                span.style.height = StyleKeyword.Auto;
                span.style.aspectRatio = new Ratio(2);
                break;
            case 7:
                s.backgroundRepeat = StyleKeyword.Null;
                s.backgroundSize = StyleKeyword.Null;
                s.backgroundPositionX = StyleKeyword.Null;
                s.backgroundPositionY = StyleKeyword.Null;
                s.unitySliceType = StyleKeyword.Null;
                break;
            case 8:
                s.aspectRatio = StyleKeyword.Null;
                s.width = 192;
                break;
            default:
                Check(span.layout.width > 0 && preview.layout.height == 128, "Layout after clearing");
                complete = true;
                break;
        }
        End();
    }
}
