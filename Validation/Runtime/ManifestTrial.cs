using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UIElements;
using Bagel;

public sealed class ManifestTrial : MonoBehaviour
{
    [NonSerialized] public ListView routes;
    [NonSerialized] public Button later, pin;
    [NonSerialized] public Scroller rail;
    [NonSerialized] public float lastPosition;
    [NonSerialized] public int scrollEvents;
    [NonSerialized] public Label ticket;
    [NonSerialized] public int built, bound, released, destroyed, resolved, notices, page;
    [NonSerialized] public List<string> log = new List<string>();
    [NonSerialized] public List<string> boats = new List<string>();

    public void Start()
    {
        var root = GetComponent<UIDocument>().rootVisualElement;
        routes = root.Q<ListView>("Routes");
        later = root.Q<Button>("Later");
        pin = root.Q<Button>("Pin");
        ticket = root.Q<Label>("Ticket");
        var names = new[] { "Sail Rock", "Cedar", "Low Tide", "Aster", "Delta", "Starlight" };
        for (int i = 0; i < 144; i++) boats.Add((i + 1) + "   /   " + names[i % names.Length]);
        routes.makeItem = Make;
        routes.bindItem = Bind;
        routes.unbindItem = (e, i) => ++released;
        routes.destroyItem = e => ++destroyed;
        routes.itemsSourceChanged += () => ++notices;
        routes.selectionChanged += Select;
        routes.selectedIndicesChanged += Indices;
        routes.itemsSource = boats;
        var scroll = routes.Q<ScrollView>();
        rail = scroll.verticalScroller;
        scroll.verticalPageSize = routes.fixedItemHeight;
        rail.valueChanged += y => { ++scrollEvents; lastPosition = scroll.scrollOffset.y; };
        later.clicked += Go;
        pin.clicked += Pin;
    }

    VisualElement Make()
    {
        built++;
        var line = new Label();
        line.style.fontSize = 28;
        line.style.color = new Color(.88f, .95f, 1f);
        line.style.unityTextAlign = TextAnchor.MiddleCenter;
        return line;
    }

    void Bind(VisualElement element, int index)
    {
        bound++;
        ((Label)element).text = (string)routes.itemsSource[index];
    }

    void Select(IEnumerable<object> items)
    {
        foreach (var item in items) log.Add("pick " + item);
        ticket.text = (string)routes.selectedItem;
    }

    void Indices(IEnumerable<int> indices)
    {
        foreach (var index in indices) log.Add("row " + index);
    }

    public void Go()
    {
        page = (page + 20) % 140;
        routes.ScrollToItem(page + 2);
    }

    public void Pin()
    {
        var i = routes.selectedIndex;
        if (i < 0 || i >= routes.itemsSource.Count) return;
        var visible = routes.GetRootElementForIndex(i);
        if (DataSourceUtility.TryResolve<string>(visible, out var previous) && previous == boats[i])
            resolved++;
        routes.itemsSource[i] = "★ " + boats[i];
        routes.RefreshItem(i);
        ticket.text = boats[i];
    }
}
