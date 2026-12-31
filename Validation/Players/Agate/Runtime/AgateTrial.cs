using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UIElements;
using UnityEngine.UIElements.Experimental;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class AgateTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[8];
    public float[] samples = new float[6000];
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
    int frame;
    void NoteColor(Color c) { Note(c.r); Note(c.g); Note(c.b); Note(c.a); }
    void Value(float f) { Note(float.IsFinite(f) ? f : -1000); }
    void Number(StyleFloat f) { Note((int)f.keyword); Value(f.value); }
    void LengthValue(StyleLength dim)
    {
        Note((int)dim.keyword); Note((int)dim.value.unit); Value(dim.value.value);
    }

    readonly VisualElement[] cards = new VisualElement[5];
    VisualElement deck, badge;

    void Start()
    {
        deck = new VisualElement { name = "Rack" };
        board.rootVisualElement.Add(deck);
        var s = deck.style;
        s.width = 352; s.height = 216;
        s.paddingTop = 8; s.paddingBottom = 6; s.paddingLeft = 10; s.paddingRight = 12;
        s.flexDirection = FlexDirection.Row;
        s.flexWrap = Wrap.Wrap; s.overflow = Overflow.Hidden;
        s.alignItems = Align.Center; s.alignContent = Align.Stretch;
        s.justifyContent = Justify.SpaceBetween;
        s.rowGap = 6; s.columnGap = 4;
        for (int j = 0; j < cards.Length; ++j)
        {
            var c = cards[j] = new VisualElement { name = "Card" + j };
            deck.Add(c);
            var style = c.style;
            style.width = 80 + j * 4; style.height = 44 + j * 2;
            style.marginLeft = 3; style.marginRight = 5; style.marginTop = 1; style.marginBottom = 3;
            style.minHeight = 32; style.minWidth = 72; style.maxWidth = 154; style.maxHeight = 116;
            style.backgroundColor = new Color(.25f, .5f, .7f + .0625f * j);
            style.flexShrink = .5f; style.flexGrow = j % 2;
        }
        var focus = cards[1].style;
        focus.flexBasis = 108; focus.alignSelf = Align.FlexEnd;
        focus.transformOrigin = new TransformOrigin(Length.Percent(25), Length.Percent(75), 0);
        focus.borderTopLeftRadius = 11; focus.borderTopRightRadius = Length.Percent(20);
        focus.borderBottomLeftRadius = 9; focus.borderBottomRightRadius = 4;
        focus.borderTopWidth = 2; focus.borderRightWidth = 5; focus.borderBottomWidth = 3; focus.borderLeftWidth = 4;
        focus.borderTopColor = Color.cyan; focus.borderRightColor = Color.blue;
        focus.borderBottomColor = Color.red; focus.borderLeftColor = Color.yellow;
        badge = new VisualElement { name = "Status" };
        cards[1].Add(badge);
        var b = badge.style;
        b.position = Position.Absolute; b.top = 1; b.bottom = 5;
        b.left = 3; b.right = Length.Percent(50); b.backgroundColor = Color.white;
        b.visibility = Visibility.Visible;
    }

    void Record()
    {
        var card = cards[1];
        Check(card.layout.width > 0 && deck.layout.height > 0, "Inventory must have a layout");
        Note(deck.layout);
        foreach (var c in cards) Note(c.layout);
        Note(badge.layout); Note(badge.worldBound); Note(badge.visible);
        var s = deck.style;
        Note((int)s.flexDirection.value); Note((int)s.flexWrap.value);
        Note((int)s.alignItems.value); Note((int)s.alignContent.value); Note((int)s.justifyContent.value);
        Note((int)s.overflow.value);
        LengthValue(s.rowGap); LengthValue(s.columnGap);
        LengthValue(s.paddingLeft); LengthValue(s.paddingTop); LengthValue(s.paddingRight); LengthValue(s.paddingBottom);
        var p = deck.resolvedStyle;
        Note((int)p.flexDirection); Note((int)p.flexWrap);
        Note((int)p.alignItems); Note((int)p.alignContent); Note((int)p.justifyContent); Note((int)p.overflow);
        Note(p.rowGap); Note(p.columnGap);
        Note(p.paddingLeft); Note(p.paddingTop); Note(p.paddingRight); Note(p.paddingBottom);
        s = card.style;
        LengthValue(s.minWidth); LengthValue(s.maxWidth); LengthValue(s.minHeight); LengthValue(s.maxHeight);
        LengthValue(s.marginLeft); LengthValue(s.marginTop); LengthValue(s.marginRight); LengthValue(s.marginBottom);
        LengthValue(s.flexBasis); Note(s.flexGrow.value); Note(s.flexShrink.value); Note((int)s.alignSelf.value);
        LengthValue(s.borderTopLeftRadius); LengthValue(s.borderTopRightRadius);
        LengthValue(s.borderBottomLeftRadius); LengthValue(s.borderBottomRightRadius);
        Note(s.borderLeftWidth.value); Note(s.borderTopWidth.value); Note(s.borderRightWidth.value); Note(s.borderBottomWidth.value);
        NoteColor(s.borderLeftColor.value); NoteColor(s.borderTopColor.value);
        NoteColor(s.borderRightColor.value); NoteColor(s.borderBottomColor.value);
        Note(s.transformOrigin.value.x.value); Note(s.transformOrigin.value.y.value);
        p = card.resolvedStyle;
        Number(p.minWidth); Number(p.maxWidth); Number(p.minHeight); Number(p.maxHeight);
        Note(p.marginLeft); Note(p.marginTop); Note(p.marginRight); Note(p.marginBottom);
        Number(p.flexBasis); Note(p.flexGrow); Note(p.flexShrink); Note((int)p.alignSelf);
        Note(p.borderTopLeftRadius); Note(p.borderTopRightRadius); Note(p.borderBottomLeftRadius); Note(p.borderBottomRightRadius);
        Note(p.borderLeftWidth); Note(p.borderTopWidth); Note(p.borderRightWidth); Note(p.borderBottomWidth);
        NoteColor(p.borderLeftColor); NoteColor(p.borderTopColor); NoteColor(p.borderRightColor); NoteColor(p.borderBottomColor);
        Note(p.transformOrigin);
        s = badge.style;
        Note((int)s.position.value); LengthValue(s.top); LengthValue(s.right); LengthValue(s.bottom); LengthValue(s.left);
        p = badge.resolvedStyle;
        Note((int)p.position); Value(p.top); Value(p.right); Value(p.bottom); Value(p.left);
        End();
    }

    void Update()
    {
        if (complete || ++frame % 2 != 0) return;
        Record();
        var s = deck.style;
        switch (stage)
        {
            case 1: s.flexDirection = FlexDirection.RowReverse; break;
            case 2: s.width = 260; s.alignItems = Align.FlexStart; break;
            case 3: cards[1].style.alignSelf = StyleKeyword.Null; s.justifyContent = Justify.Center; break;
            case 4: s.flexDirection = FlexDirection.Column; break;
            case 5: s.flexWrap = Wrap.WrapReverse; badge.style.visibility = Visibility.Hidden; break;
            case 6: s.flexDirection = FlexDirection.ColumnReverse; badge.style.visibility = Visibility.Visible; break;
            case 7: s.width = 352; s.flexDirection = FlexDirection.Row; s.flexWrap = Wrap.Wrap; break;
            case 8: complete = true; break;
        }
    }
}
