using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UIElements;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class CabinetTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[8];
    public float[] samples = new float[9600];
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
    public RenderTexture surface;
    TabView pages;
    Tab bag, armor, food;
    ToggleButtonGroup filter;
    Button first, second, third;
    int selected, changes, reorders, closed, values, callbacks;

    [Flags] enum Category : ushort { Herb = 1, Ore = 2, Tool = 4, Quest = 8 }

    void Active(Tab before, Tab after)
    {
        changes++;
        Note(before == null); Note(before == bag); Note(before == armor);
        Note(after == null); Note(after == bag); Note(after == food);
        Note(after == pages.activeTab); Note(pages.selectedTabIndex);
    }

    void Selected(Tab tab)
    {
        selected++;
        Note(tab == bag); Note(tab == food);
    }

    void Moved(int from, int to)
    {
        reorders++;
        Note(from); Note(to);
        Note(pages.GetTab(to) == pages.activeTab);
    }

    void Snapshot()
    {
        Note(pages.childCount); Note(pages.hierarchy.childCount);
        Note(pages.contentContainer.childCount); Note(pages.contentViewport.childCount);
        Note(pages.activeTab == bag); Note(pages.activeTab == armor); Note(pages.activeTab == food);
        Note(pages.selectedTabIndex); Note(pages.reorderable);
        Note(pages.GetTab(0) == bag); Note(pages.GetTab(1) == armor); Note(pages.GetTab(2) == food);
        Note(pages.GetTab(9) == null); Note(pages.GetTabHeader(9) == null);
        Note(selected); Note(changes); Note(reorders); Note(closed);
        for (int i = 0; i < pages.childCount; i++)
        {
            var t = pages.GetTab(i);
            Check(t != null && t.tabHeader == pages.GetTabHeader(i), "Header detached");
            Note(pages[i] == t); Note(t.parent == pages.contentContainer);
            Note(t.parent == pages); Note(t.hierarchy.parent == pages.contentContainer);
            Note(t.hierarchy.childCount); Note(t.tabHeader.childCount); Note(t.childCount);
            Note(t.closeable); Note(t.label.Length); Note(t.contentContainer.parent == t);
            Note((int)t.style.display.value); Note((int)t.contentContainer.style.display.value);
        }
    }

    void Values(ChangeEvent<ToggleButtonGroupState> ev)
    {
        values++;
        Note(ev.previousValue.length); Note(ev.newValue.length);
        Note(ev.newValue == filter.value);
    }

    void Buttons()
    {
        var state=filter.value;
        Note(filter.childCount); Note(filter.hierarchy.childCount);
        Note(filter.contentContainer.childCount); Note(filter.isMultipleSelection);
        Note(filter.allowEmptySelection); Note(state.length);
        Note(filter.GetButton(0) == first); Note(filter.GetButton(1) == second);
        for (int i = 0; i < state.length; i++) Note(state[i]);
        Note(values); Note(callbacks);
        var focus = board.rootVisualElement.focusController.focusedElement;
        Note(focus == first); Note(focus == second); Note(focus == third);
        Note(focus == filter); Note(focus == null);
    }

    void Submit(VisualElement button)
    {
        using (var submit = NavigationSubmitEvent.GetPooled())
        {
            submit.target = button;
            button.SendEvent(submit);
        }
    }

    void Flags()
    {
        var pick=ToggleButtonGroupState.CreateFromOptions(new bool[]{true, false, false, true});
        var set=ToggleButtonGroupState.FromEnumFlags(Category.Quest | Category.Herb, 4);
        Note(pick.length); Note(set.length); Note(pick == set); Note(set.CompareTo(pick));
        Note(ToggleButtonGroupState.Compare(pick, Category.Quest | Category.Herb));
        Note((int)ToggleButtonGroupState.ToEnumFlags<Category>(pick, true));
        pick.ToggleAllOptions(); Note(pick != set);
        pick.SetAllOptions(); Note(pick[3]);
        pick.ResetAllOptions(); Note(pick[3]);
        var end=new ToggleButtonGroupState(0x8000000000000005UL,64);
        var copy=end;
        copy[50]=true; copy[0]=false;
        Note(end[63]); Note(copy[63]); Note(end[50]); Note(copy[50]);
        Note(copy.Equals(end)); Note(copy.ToString().Length);
        var indices=new int[64];
        var active=copy.GetActiveOptions(indices);
        Note(active.Length);
        for(int i=0;i<active.Length;i++) Note(active[i]);
        var inactive=copy.GetInactiveOptions(indices);
        Note(inactive.Length);
        for(int i=0;i<inactive.Length;i++) Note(inactive[i]);
        Check(end[63] && !end[50] && active.Length == 3 && inactive.Length == 61, "Lost flags in transit");
    }

    void Update()
    {
        if (complete) return;
        switch(stage)
        {
            case 0:
                pages=new TabView();
                pages.activeTabChanged += Active;
                pages.tabReordered += Moved;
                pages.tabClosed += (t,i) => { closed++; };
                bag=new Tab("Bag");
                armor=new Tab("Armor") { closeable=true };
                food=new Tab { label="Food" };
                bag.selected += Selected; food.selected += Selected;
                board.rootVisualElement.Add(pages);
                bag.Add(new Label("Find equipment"));
                armor.Add(new Button() { text = "Equip" });
                pages.Add(bag); pages.Add(armor); pages.Add(food);
                Check(pages.activeTab==bag, "First page inactive");
                Snapshot();
                break;
            case 1:
                pages.selectedTabIndex=2; pages.selectedTabIndex=2; pages.selectedTabIndex=12;
                food.closeable=true;
                pages.ReorderTab(0,1);
                Snapshot();
                break;
            case 2:
                pages.reorderable=true;
                pages.ReorderTab(2,0);
                Snapshot();
                pages.activeTab=armor;
                pages.ReorderTab(1,2);
                Snapshot();
                break;
            case 3:
                armor.RemoveFromHierarchy();
                Snapshot();
                pages.Insert(1,armor);
                pages.reorderable=false;
                Snapshot();
                bag.label="Pack"; bag.closeable=true; food.closeable=false;
                pages.activeTab=bag;
                break;
            case 4:
                filter=new ToggleButtonGroup("Filter");
                filter.RegisterValueChangedCallback(Values);
                bag.Add(filter);
                first=new Button(() => callbacks++){ text="Ore" };
                second=new Button(() => callbacks++){ text="Gems" };
                third=new Button(() => callbacks++){ text="Tools" };
                filter.Add(first); filter.Add(second); filter.Add(third);
                first.Focus(); Buttons(); second.Focus(); Submit(second); Buttons();
                break;
            case 5:
                filter.isMultipleSelection=true;
                first.Focus(); Submit(first); Buttons();
                second.Focus(); Submit(second); Buttons();
                filter.allowEmptySelection=true;
                Submit(first); Buttons();
                filter.value = new ToggleButtonGroupState(5,3);
                Buttons();
                break;
            case 6:
                filter.SetValueWithoutNotify(new ToggleButtonGroupState(2,3));
                Buttons(); filter.isMultipleSelection=false;
                second.RemoveFromHierarchy(); Buttons();
                filter.Insert(0,second); Buttons();
                filter.allowEmptySelection=false; Buttons();
                break;
            case 7:
                Flags();
                filter.UnregisterValueChangedCallback(Values);
                var controller = board.rootVisualElement.focusController;
                second.Focus();
                board.rootVisualElement.Add(second);
                Note(controller.focusedElement == filter);
                second.Focus();
                Note(controller.focusedElement == filter);
                filter.RemoveFromHierarchy();
                Note(controller.focusedElement == null);
                second.Blur();
                Note(controller.focusedElement == null);
                second.Focus();
                Note(controller.focusedElement == second);
                second.RemoveFromHierarchy();
                pages.tabReordered -= Moved;
                pages.activeTabChanged -= Active;
                pages.Clear();
                Snapshot();
                break;
        }
        End();
        complete = stage == sections.Length;
    }
}
