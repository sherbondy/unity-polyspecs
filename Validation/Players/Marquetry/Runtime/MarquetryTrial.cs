using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UIElements;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class MarquetryTrial : MonoBehaviour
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
    UIDocument prompts, status, badge, built;
    GameObject holder;
    Button reset;
    Label counter;
    int changes;
    public UIDocument other;

    void Record(UIDocument item)
    {
        Note(item != null);
        Note(item.enabled);
        Note(item.parentUI == null);
        Note(item.parentUI == board);
        Note(item.parentUI == other);
        Note(item.parentUI == status);
        Note(item.panelSettings == board.panelSettings);
        Note((int)item.position);
        Note((int)item.pivotReferenceSize);
        Note((int)item.pivot);
        Note(item.sortingOrder);
        Note(item.generateAccessibilityHierarchy);
        var root = item.rootVisualElement;
        Note(root != null);
        if (root == null) return;
        Note(root.childCount);
        Note(root.parent == board.rootVisualElement);
        Note(root.parent == other.rootVisualElement);
        Note(root.parent == status.rootVisualElement);
        Note(root.panel == board.rootVisualElement.panel);
        Note(UIDocument.FindUIDocument(root) == item);
        Note(root.layout.width);
        Note(root.layout.height);
    }

    void Capture()
    {
        Record(board);
        Record(other);
        Record(prompts);
        Record(status);
        Record(badge);
        var one = board.rootVisualElement;
        var two = other.rootVisualElement;
        Note(one.IndexOf(prompts.rootVisualElement));
        Note(one.IndexOf(status.rootVisualElement));
        Note(two.IndexOf(status.rootVisualElement));
        Note(UIDocument.FindUIDocument(reset) == prompts);
        Note(UIDocument.FindUIDocument(counter) == badge);
        Note(one.Q<Label>("Mark") != null);
        Note(two.Q<Label>("Mark") != null);
        Note(changes);
    }

    UIDocument Child(string id, Transform parent, int order)
    {
        var go = new GameObject(id);
        go.transform.SetParent(parent,false);
        var ui = go.AddComponent<UIDocument>();
        ui.sortingOrder = order;
        var element = ui.rootVisualElement;
        element.style.width = 180;
        element.style.height = 82;
        return ui;
    }
    void Update()
    {
        if (complete) return;
        switch(stage)
        {
            case 0:
                holder = new GameObject("Waypoint");
                holder.transform.SetParent(board.transform,false);
                prompts = Child("Prompts",board.transform,6);
                status = Child("Status",holder.transform,-3);
                badge = Child("Nested",status.transform,0);
                reset = new Button(()=>changes++){text="Try again"};
                prompts.rootVisualElement.Add(reset);
                counter = new Label("3 / 5"){name="Mark"};
                badge.rootVisualElement.Add(counter);
                Check(prompts.parentUI==board&&badge.parentUI==status,"Nested parents");
                // Observe ownership before any layout, then compare dimensions
                // in the first completed panel update.
                Note(prompts.parentUI==board);
                Note(status.parentUI==board);
                Note(badge.parentUI==status);
                Note(UIDocument.FindUIDocument(reset)==prompts);
                Note(UIDocument.FindUIDocument(counter)==badge);
                break;
            case 1:
                Capture();
                status.sortingOrder=7;
                prompts.position=Position.Absolute;
                prompts.generateAccessibilityHierarchy=false;
                prompts.pivotReferenceSize=PivotReferenceSize.Layout;
                prompts.pivot=Pivot.BottomRight;
                break;
            case 2:
                Capture();
                holder.transform.SetParent(other.transform,false);
                Note(status.parentUI==other);
                break;
            case 3:
                Capture();
                using(var submit=NavigationSubmitEvent.GetPooled()){
                    submit.target=reset;
                    reset.SendEvent(submit);
                }
                holder.transform.SetParent(board.transform,false);
                break;
            case 4:
                Capture();
                badge.enabled=false;
                break;
            case 5:
                Note(badge.rootVisualElement==null);
                Note(UIDocument.FindUIDocument(counter)==null);
                Note(status.rootVisualElement.childCount);
                badge.enabled=true;
                badge.rootVisualElement.Add(counter);
                badge.rootVisualElement.style.width=180;
                badge.rootVisualElement.style.height=82;
                break;
            case 6:
                Capture();
                built=Child("Temporary",prompts.transform,-1);
                break;
            case 7:
                Record(built);
                Note(prompts.rootVisualElement.childCount);
                Destroy(built);
                break;
            case 8:
                Capture();
                Check(prompts.rootVisualElement.Contains(reset),"Lost button");
                Note(changes);
                break;
        }
        End();
        complete=stage==sections.Length;
    }
}
