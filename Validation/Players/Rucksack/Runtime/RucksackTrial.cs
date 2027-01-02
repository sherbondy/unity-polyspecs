using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UIElements;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class RucksackTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[10];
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
    ListView source, target;
    List<string> supply;
    int drags, setups, visits, drops, changes, transfers;
    bool veto, accept, cancel;

    void Configure()
    {
        supply = new List<string>{"Salt","Silk","Clay","Wood","Ink","Wool"};
        var root = board.rootVisualElement;
        root.style.flexDirection = FlexDirection.Row;
        source = View(supply);
        target = View(new List<string>{"Keep","Gift","Sell"});
        root.Add(source);
        root.Add(target);
        source.selectionType = SelectionType.Multiple;
        source.reorderable = true;
        source.reorderMode = ListViewReorderMode.Simple;
        source.itemIndexChanged += (a,b) => { changes++; Note(a); Note(b); };
        source.canStartDrag += CanStart;
        source.setupDragAndDrop += Prepare;
        source.dragAndDropUpdate += Visit;
        source.handleDrop += Drop;
        target.dragAndDropUpdate += Visit;
        target.handleDrop += Drop;
    }

    ListView View(List<string> values)
    {
        var list = new ListView(values,32,() => new Label(),(v,i) => ((Label)v).text = values[i]);
        list.style.width = 224;
        list.style.height = 192;
        list.horizontalScrollingEnabled = false;
        return list;
    }

    bool CanStart(CanStartDragArgs args)
    {
        drags++;
        Note(args.id); Note(args.draggedElement!=null);
        foreach (int id in args.selectedIds) Note(id);
        return !veto;
    }

    StartDragArgs Prepare(SetupDragAndDropArgs args)
    {
        setups++;
        Note(args.draggedElement!=null);
        int selected=0;
        foreach(int id in args.selectedIds) { selected++; Note(id); }
        Note(selected);
        Note(args.startDragArgs.visualMode == DragVisualMode.Move);
        Note(!string.IsNullOrEmpty(args.startDragArgs.title));
        var payload = new StartDragArgs("Carry",cancel ? DragVisualMode.Rejected : DragVisualMode.Move);
        payload.SetGenericData("source",supply);
        payload.SetPaths(new[]{"Backpack"});
        payload.SetUnityObjectReferences(new UnityEngine.Object[]{board,surface});
        Note(payload.title=="Carry");
        return payload;
    }

    DragVisualMode Visit(HandleDragAndDropArgs args)
    {
        visits++;
        var data = args.dragAndDropData;
        Note(data.source==source); Note(args.insertAtIndex);
        Note((int)args.dropPosition); Note(args.position);
        Note(data.GetGenericData("source")==supply);
        Note(data.entityIds.Count);
        Note(data.paths[0]=="Backpack");
        data.SetGenericData("visited",this);
        return accept ? DragVisualMode.Copy : DragVisualMode.None;
    }

    DragVisualMode Drop(HandleDragAndDropArgs args)
    {
        drops++;
        var data = args.dragAndDropData;
        Note(args.insertAtIndex); Note(args.childIndex); Note(args.parentId);
        Note(args.target as string=="Gift"); Note(args.target==null);
        Note((int)data.visualMode);
        Note(data.GetGenericData("visited")==this);
        int i=0;
        foreach (var obj in data.unityObjectReferences)
        {
            Note(obj==(i==0 ? (UnityEngine.Object)board : surface));
            i++;
        }
        Note(i);
        if (!accept) return DragVisualMode.None;
        transfers++;
        return DragVisualMode.Copy;
    }

    void Drag(int index,ListView into,int to,float offset)
    {
        var row=source.GetRootElementForIndex(index);
        var dest=into.GetRootElementForIndex(to);
        Check(row!=null && dest!=null,"Missing visible row");
        if(row==null||dest==null)return;
        var a=row.worldBound.center;
        var b=dest.worldBound.center+new Vector2(0,offset);
        var e=new Event{type=EventType.MouseDown,button=0,mousePosition=a,clickCount=1};
        using(var down=PointerDownEvent.GetPooled(e)) row.SendEvent(down);
        e.type=EventType.MouseDrag;
        e.mousePosition=a+(b-a)*0.45f;
        e.delta=e.mousePosition-a;
        using(var start=PointerMoveEvent.GetPooled(e)) row.SendEvent(start);
        e.delta=b-e.mousePosition;
        e.mousePosition=b;
        using(var move=PointerMoveEvent.GetPooled(e)) row.SendEvent(move);
        e.type=EventType.MouseUp;
        e.delta=Vector2.zero;
        using(var end=PointerUpEvent.GetPooled(e)) row.SendEvent(end);
    }

    void Snapshot()
    {
        Note(drags);Note(setups);Note(visits);Note(drops);Note(changes);Note(transfers);
        Note(source.reorderable);Note(source.horizontalScrollingEnabled);
        Note((int)source.reorderMode);Note(source.selectedIndex);
        foreach (int i in source.selectedIndices) Note(i);
        foreach (var item in supply) Note(item[0]);
    }

    void Update()
    {
        if(complete)return;
        switch(stage)
        {
            case 0:
                Configure();
                break;
            case 1:
                source.SetSelection(new[]{0,2});
                break;
            case 2:
                Drag(0,source,3,14);
                break;
            case 3:
                source.SetSelection(1);
                accept=true;
                Drag(1,target,1,0);
                break;
            case 4:
                veto=true;
                Drag(0,source,4,14);
                veto=false;
                break;
            case 5:
                accept=false;cancel=true;
                Drag(2,source,4,14);
                cancel=false;
                break;
            case 6:
                source.dragAndDropUpdate -= Visit;
                source.handleDrop -= Drop;
                source.setupDragAndDrop -= Prepare;
                source.canStartDrag -= CanStart;
                source.SetSelection(4);
                Drag(4,source,0,-14);
                break;
            case 7:
                source.reorderMode=ListViewReorderMode.Animated;
                source.horizontalScrollingEnabled=true;
                break;
            case 8:
                source.reorderable=false;
                Drag(2,source,4,14);
                break;
            case 9:
                var extra=new StartDragArgs("Split",DragVisualMode.Link);
                extra.SetEntityIds(new[]{board.GetEntityId(),surface.GetEntityId()});
                Note(extra.visualMode==DragVisualMode.Link);
                Note(extra.title=="Split");
                break;
        }
        Snapshot();
        End();
        complete=stage==sections.Length;
    }
}
