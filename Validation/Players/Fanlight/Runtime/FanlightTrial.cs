using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UIElements;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class FanlightTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[9];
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
    Foldout group;
    RadioButtonGroup mode;
    RadioButton extra, first, second, third;
    GroupBox tools, finishes;
    int expands, changes, last, toggles, ticks;
    void Open()
    {
        group = new Foldout { text = "Loadout" };
        group.style.width = 426;
        group.style.height = 390;
        mode = new RadioButtonGroup("Drive",new List<string> { "Rudder", "Sail", "Oars" });
        mode.style.height=144;
        mode.RegisterValueChangedCallback(evt => { changes++; last=evt.newValue; });
        extra = new RadioButton { text = "Automatic" };
        mode.Add(extra);
        mode.SetValueWithoutNotify(1);
        group.Add(mode);
        tools = new GroupBox("Tools");
        finishes = new GroupBox("Finishes");
        first = new RadioButton("Blade");
        first.RegisterValueChangedCallback(evt => toggles++);
        second = new RadioButton { text = "Hammer" };
        third = new RadioButton { text = "Pine" };
        tools.Add(first);
        var nested=new VisualElement();
        nested.Add(second);
        tools.Add(nested);
        finishes.Add(third);
        group.Add(tools);
        group.Add(finishes);
        group.RegisterValueChangedCallback(evt => expands++);
        board.rootVisualElement.Add(group);
    }
    void Read()
    {
        Note(group.childCount); Note(group.hierarchy.childCount);
        Note(group.focusable); Note(group.text.Length);
        Note(group.value); Note(group.toggleOnLabelClick);
        Note(group.contentContainer.resolvedStyle.display==DisplayStyle.Flex);
        var head=group.Q<Toggle>();
        Check(head!=null,"Foldout header");
        if(head!=null){
            Note(head.value); Note(head.focusable); Note(head.text.Length);
        }
        Note(mode.childCount); Note(mode.hierarchy.childCount);
        Note(mode.value); Note(mode.label.Length);
        Note(extra.value);
        int n=0, selected=-1;
        foreach(var choice in mode.choices) { Note(choice.Length); n++; }
        Note(n);
        var buttons=mode.Query<RadioButton>().ToList();
        Note(buttons.Count);
        for(int i=0;i<buttons.Count;i++){
            if(buttons[i].value)selected=i;
            Note(buttons[i].value);
        }
        Note(selected);
        Note(tools.childCount); Note(finishes.childCount);
        Note(string.IsNullOrEmpty(tools.text)); Note(finishes.text.Length);
        Note(first.value); Note(second.value); Note(third.value);
        Note(first.toggleOnLabelClick); Note(first.label.Length); Note(second.text.Length);
        Note(expands); Note(changes); Note(last); Note(toggles);
    }
    void Update()
    {
        if(complete || !string.IsNullOrEmpty(failure))return;
        if(++ticks<3)return;
        ticks=0;
        if(stage!=0)Read();
        switch(stage)
        {
            case 0:
                Open();
                Note(group.childCount); Note(group.value);
                Note(mode.childCount); Note(mode.value);
                Note(first.value); Note(second.value); Note(third.value);
                break;
            case 1:
                Check(mode.value==1 && group.value && group.childCount==3,"Initial controls");
                mode.value=3;
                first.value=true;
                third.value=true;
                break;
            case 2:
                Check(extra.value && first.value && third.value,"Independent selections");
                group.value=false;
                second.value=true;
                break;
            case 3:
                Check(!first.value && second.value && third.value,"Exclusive options");
                group.SetValueWithoutNotify(true);
                group.toggleOnLabelClick=false;
                group.focusable=false;
                first.toggleOnLabelClick=false;
                mode.SetValueWithoutNotify(0);
                break;
            case 4:
                mode.choices=new[]{"Wave","Wind"};
                group.text="Configuration";
                first.label="Chisel";
                tools.text="";
                break;
            case 5:
                mode.value=2;
                tools.text="Blades";
                group.focusable=true;
                second.text="File";
                break;
            case 6:
                Check(extra.value,"Authored option retained after refresh");
                extra.RemoveFromHierarchy();
                break;
            case 7:
                Check(mode.value==-1,"Removed selection cleared");
                mode.choices=new[]{"Steam","Diesel","Electric"};
                mode.Add(extra);
                mode.value=2;
                break;
            case 8:
                Check(mode.childCount==1&&mode.value==2,"Reattached");
                break;
        }
        End();
        complete=stage==sections.Length;
    }
}
