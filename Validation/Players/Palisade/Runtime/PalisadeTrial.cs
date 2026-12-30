using System;
using UnityEngine;
using UnityEngine.UIElements;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class PalisadeTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[9];
    public float[] samples = new float[4928];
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
    VisualElement root, card, pad;
    Button target;
    Toggle toggle;
    int tick, notifications;

    static T Box<T>(T element, string name, float x, float y, float w, float h) where T : VisualElement
    {
        element.name = name;
        var style = element.style;
        style.position = Position.Absolute;
        style.width = w;
        style.height = h;
        style.left = x;
        style.top = y;
        style.marginTop = style.marginBottom = style.marginLeft = style.marginRight = 0;
        style.paddingTop = style.paddingBottom = style.paddingLeft = style.paddingRight = 0;
        style.borderTopWidth = style.borderBottomWidth = style.borderLeftWidth = style.borderRightWidth = 0;
        style.backgroundColor = new Color(.125f, .25f, .5f);
        return element;
    }

    void Pose(VisualElement e)
    {
        Note(e.layout); Note(e.localBound); Note(e.worldBound); Note(e.contentRect);
        var world = e.worldTransform;
        for (int c = 0; c < 4; c++)
        {
            var axis = world.GetColumn(c);
            Note(axis.x); Note(axis.y); Note(axis.z); Note(axis.w);
        }
        foreach (var corner in new[] { Vector2.zero, Vector2.one, new Vector2(17, 5), new Vector2(-4, 22) })
        {
            var visual = e.LocalToWorld(corner);
            Note(visual); Note(e.WorldToLocal(visual));
            Note(world.MultiplyPoint3x4(corner));
            Note(e.ContainsPoint(corner));
            Note(e.Overlaps(new Rect(corner, new Vector2(-10, -5))));
        }
        Note(e.Overlaps(new Rect(-8, -8, 8, 8)));
        Note(e.Overlaps(new Rect(-8, -8, 9, 9)));
        Note(e.Overlaps(new Rect(23, 12, 0, 0)));
    }

    void Status(VisualElement e)
    {
        Note(e.hasActivePseudoState); Note(e.hasInactivePseudoState);
        Note(e.hasCheckedPseudoState); Note(e.hasEnabledPseudoState); Note(e.hasDisabledPseudoState);
        Note(e.hasFocusPseudoState); Note(e.hasHoverPseudoState); Note(e.hasRootPseudoState);
        Note(e.enabledSelf); Note(e.enabledInHierarchy);
        Note(e.panel == null ? 0 : e.scaledPixelsPerPoint); Note(e.IsMarkedForRepaint());
        Note(e.GetFirstOfType<VisualElement>() == e);
        Note(e.GetFirstOfType<Button>() == target);
        Note(e.GetFirstAncestorOfType<Button>() == target);
        Note(e.viewDataKey == null); Note(e.viewDataKey == "save");
        Note(e.dataSourceType == typeof(int)); Note(e.visualTreeAssetSource == null);
        Note(e.disablePlayModeTint); Note((int)e.languageDirection);
    }

    void All()
    {
        Status(card); Status(target); Status(pad); Status(toggle);
        Note(toggle.value); Note(notifications);
    }

    void Start()
    {
        root = board.rootVisualElement;
        card = Box(new VisualElement(), "card", 120, 120, 256, 200);
        target = Box(new Button(), "show", 32, 24, 136, 88);
        pad = Box(new VisualElement(), "dot", 4, 16, 36, 24);
        toggle = Box(new Toggle(), "selected", 16, 136, 40, 40);
        toggle.RegisterValueChangedCallback(_ => notifications++);
        All();
        End();
        card.Add(target);
        card.Add(toggle);
        target.Add(pad);
        root.Add(card);
        target.viewDataKey = "save";
        pad.dataSourceType = typeof(int);
        pad.disablePlayModeTint = true;
        All();
        Check(pad.GetFirstOfType<Button>() == target, "Enclosing button");
        End();
    }

    void LateUpdate()
    {
        if (complete || ++tick < 3) return;
        switch (tick)
        {
            case 3:
                All(); Status(root);
                Pose(card); Pose(target); Pose(pad);
                Check(pad.layout.width == 36, "Resolved width");
                card.style.rotate = new Rotate(new Angle(30, AngleUnit.Degree));
                card.style.scale = new Scale(new Vector3(1.25f, .75f, 1));
                target.style.rotate = new Rotate(new Angle(-24, AngleUnit.Degree));
                target.style.translate = new Translate(12, -6);
                pad.style.transformOrigin = new TransformOrigin(0, 0);
                pad.style.rotate = new Rotate(new Angle(90, AngleUnit.Degree));
                break;
            case 4:
                All();
                Pose(card); Pose(target); Pose(pad);
                Note(pad.ChangeCoordinatesTo(card, new Vector2(7, 8)));
                break;
            case 5:
                target.SetActivePseudoState(true);
                pad.SetCheckedPseudoState(true);
                card.MarkDirtyStyles();
                pad.MarkDirtyRepaint();
                toggle.value = true;
                All();
                target.Focus();
                break;
            case 6:
                All();
                target.SetActivePseudoState(false);
                pad.SetCheckedPseudoState(false);
                card.SetEnabled(false);
                All();
                Check(!pad.enabledInHierarchy && pad.enabledSelf, "Parent disabled");
                break;
            case 7:
                All();
                toggle.SetCheckedPseudoState(false);
                Status(toggle); Note(toggle.value);
                card.SetEnabled(true);
                toggle.value = false;
                pad.RemoveFromHierarchy();
                card.Add(pad);
                break;
            case 8:
                All();
                Pose(pad);
                Check(pad.GetFirstOfType<Button>() == null, "Reparent");
                card.RemoveFromHierarchy();
                break;
            default:
                All();
                card.SetActivePseudoState(true);
                card.SetCheckedPseudoState(true);
                Status(card);
                Check(notifications == 2, "Change count");
                complete = true;
                break;
        }
        End();
    }
}
