using System;
using UnityEngine;
using UnityEngine.UIElements;

// Drive the same class, hierarchy and style changes in Unity and a Lens.
// The Editor runner gives each update two layout passes before the next sample.
public sealed class PaletteTrial : MonoBehaviour
{
    public UIDocument document;
    public StyleSheet sheet;
    public string samples = "";
    public string events = "";
    public bool finished;
    VisualElement root, panel;
    Label dock, child;
    int frame;

    VisualElement rack, tile, remainder;
    public int[] layout = new int[144];
    int used;

    void SetupRow()
    {
        rack = new VisualElement {name = "Rack"};
        tile = new VisualElement {name = "Item"};
        remainder = new VisualElement {name = "Fill"};
        rack.Add(tile);
        rack.Add(remainder);
        root.Add(rack);
    }

    void Row()
    {
        var a = tile.resolvedStyle;
        var b = remainder.resolvedStyle;
        var icon = a.backgroundImage.texture;
        if (!icon || icon.name != "Planet") throw new Exception("Background texture");
        layout[used++] = Mathf.RoundToInt(a.width);
        layout[used++] = Mathf.RoundToInt(a.height);
        layout[used++] = Mathf.RoundToInt(a.minWidth.value);
        layout[used++] = Mathf.RoundToInt(a.maxWidth.value);
        layout[used++] = Mathf.RoundToInt(a.minHeight.value);
        layout[used++] = Mathf.RoundToInt(a.maxHeight.value);
        layout[used++] = Mathf.RoundToInt(b.width);
        layout[used++] = Mathf.RoundToInt(remainder.layout.x);
        layout[used++] = Mathf.RoundToInt(a.flexBasis.value);
        layout[used++] = Mathf.RoundToInt(a.flexGrow);
        layout[used++] = Mathf.RoundToInt(a.flexShrink);
        layout[used++] = (int)a.overflow;
        layout[used++] = (int)a.textOverflow;
        layout[used++] = (int)a.unityTextOverflowPosition;
        layout[used++] = a.unitySliceLeft;
        layout[used++] = a.unitySliceTop;
        layout[used++] = a.unitySliceRight;
        layout[used++] = a.unitySliceBottom;
        layout[used++] = Mathf.RoundToInt(a.unitySliceScale * 100);
        layout[used++] = (int)tile.style.unityOverflowClipBox.value;
        layout[used++] = (int)tile.style.minHeight.keyword;
        layout[used++] = (int)tile.style.maxWidth.keyword;
        layout[used++] = icon.width;
        layout[used++] = icon.height;
    }

    void Start()
    {
        root = document.rootVisualElement;
        panel = new VisualElement {name = "Panel"};
        dock = new Label("Preview") {name = "Dock"};
        child = new Label("Text") {name = "Letter"};
        panel.AddToClassList("bay");
        dock.RegisterCallback<CustomStyleResolvedEvent>(Resolved);
        dock.RegisterCallback<AttachToPanelEvent>(Joined);
        dock.RegisterCallback<DetachFromPanelEvent>(Left);
        panel.Add(dock);
        dock.Add(child);
        root.Add(panel);
        SetupRow();
        tile.style.unityOverflowClipBox = OverflowClipBox.ContentBox;
        root.styleSheets.Add(sheet);
    }

    void Joined(AttachToPanelEvent e)
    {
        if(e.target != dock || e.destinationPanel != root.panel)throw new Exception("Attach");
        events += "+";
    }

    void Left(DetachFromPanelEvent e)
    {
        if(e.target != dock || e.originPanel != root.panel)throw new Exception("Detach");
        events += "-";
    }

    static string Ink(Color value) => ColorUtility.ToHtmlStringRGBA(value);

    void Resolved(CustomStyleResolvedEvent e)
    {
        if(e.target != dock || e.currentTarget != dock)throw new Exception("Target");
        events += e.customStyle.TryGetValue(new CustomStyleProperty<Color>("--ink"), out var tint) ? Ink(tint) : "?";
        child.style.color = tint;
    }

    void Observe()
    {
        Row();
        var style = dock.customStyle;
        bool first = style.TryGetValue(new CustomStyleProperty<Color>("--ink"), out var tint);
        bool second = style.TryGetValue(new CustomStyleProperty<int>("--fee"), out var fee);
        bool third = style.TryGetValue(new CustomStyleProperty<bool>("--enabled"), out var show);
        bool fourth = style.TryGetValue(new CustomStyleProperty<string>("--stamp"), out var title);
        if(!first || !second || !third || !fourth)throw new Exception("Custom values");
        if(child.customStyle.TryGetValue(new CustomStyleProperty<Color>("--ink"), out _))
            throw new Exception("Inherited custom value");
        if(!panel.customStyle.TryGetValue(new CustomStyleProperty<float>("--pitch"), out var step))
            throw new Exception("Number");
        if(!style.TryGetValue(new CustomStyleProperty<Texture2D>("--texture"), out var icon) || !icon)
            throw new Exception("Image");
        if(!panel.customStyle.TryGetValue(new CustomStyleProperty<Length>("--columns"), out var width))
            throw new Exception("Length");
        if(!panel.customStyle.TryGetValue(new CustomStyleProperty<StyleEnum<FlexDirection>>("--compass"), out var direction))
            throw new Exception("Enum");
        var key = new CustomStyleProperty<Color>("--ink");
        if(key.name != "--ink" || !key.Equals(new CustomStyleProperty<Color>("--ink")) ||
            key == new CustomStyleProperty<Color>("--other") || key.GetHashCode() != ((object)key.name).GetHashCode())
            throw new Exception("Identity");
        var result = dock.resolvedStyle;
        samples += Ink(tint)+"/"+Ink(result.color)+"/"+Ink(child.resolvedStyle.color)+"/"+
            Ink(result.backgroundColor)+"/"+fee+"/"+(show ? 1 : 0)+"/"+title+"/"+Mathf.RoundToInt(100*step)+"/"+
            Mathf.RoundToInt(width.value)+"/"+(int)width.unit+"/"+(int)direction.value+"/"+icon.name+"/"+
            Mathf.RoundToInt(result.fontSize)+"/"+Mathf.RoundToInt(result.marginTop)+"/"+Mathf.RoundToInt(result.marginRight)+"|";
    }

    void Update()
    {
        if(finished || ++frame % 4 != 0)return;
        switch(frame / 4)
        {
            case 1: Observe();panel.AddToClassList("fall");rack.AddToClassList("compact");break;
            case 2: Observe();dock.AddToClassList("hover");tile.style.minHeight = 20;tile.style.maxWidth = 40;break;
            case 3: Observe();dock.RemoveFromClassList("hover");tile.style.minHeight = StyleKeyword.Null;tile.style.maxWidth = StyleKeyword.Null;break;
            case 4: Observe();panel.RemoveFromHierarchy();break;
            case 5: root.Add(panel);rack.RemoveFromClassList("compact");break;
            case 6: Observe();root.styleSheets.Remove(sheet);break;
            case 7:
                if(dock.customStyle.TryGetValue(new CustomStyleProperty<Color>("--ink"), out _))
                    throw new Exception("Detached sheet");
                root.styleSheets.Add(sheet);
                break;
            case 8: Observe();finished = used == layout.Length;break;
        }
    }
}
