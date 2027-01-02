using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UIElements;
using ActionData = UnityEngine.UIElements.DropdownMenuAction;
using Status = UnityEngine.UIElements.DropdownMenuAction.Status;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class DovetailTrial : MonoBehaviour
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

    static int Flag(bool v)=>v?1:0;

    static int called,examined;
    static Status Check(ActionData a)
    {
        examined++;
        return (int)a.userData==10 ? Status.Checked|Status.Normal:Status.Hidden;
    }
    static void Press(ActionData a){ called += (int)a.userData; }
    public static int[] Choices()
    {
        called=examined=0;
        var menu=new DropdownMenu();
        int flags=Flag(menu.allowDuplicateNames);
        menu.allowDuplicateNames=true;
        flags+=Flag(menu.allowDuplicateNames)*2;
        menu.AppendSeparator();
        menu.AppendAction("Shift", Press, Check, 10);
        menu.AppendSeparator();
        menu.AppendSeparator();
        menu.AppendAction("Sleep", Press, Check, 3);
        menu.InsertAction(0,"Hold",null,Status.Disabled);
        menu.InsertAction(1,"Pause",Press,Check,10);
        menu.InsertSeparator("",2);
        menu.AppendAction("Resume", _=>called+=100);
        menu.AppendSeparator();
        int n=menu.MenuItems().Count;
        menu.PrepareForDisplay(null);
        int q=menu.MenuItems().Count,sep=0,state=0;
        foreach(var entry in menu.MenuItems())
        {
            if(entry is DropdownMenuSeparator s){sep+=1+s.subMenuPath.Length; continue;}
            if(entry is ActionData a)
            {
                state=state*17+(int)a.status;
                if((a.status & Status.Normal)!=0)a.Execute();
            }
        }
        menu.RemoveItemAt(1);
        int k=menu.MenuItems().Count;
        menu.ClearItems();
        return new []{flags,n,q,sep,state,k,called,examined,menu.MenuItems().Count};
    }

    public static int[] Items()
    {
        var menu=new GenericDropdownMenu();
        int initial=menu.contentContainer.childCount;
        menu.AddItem("Move",false,()=>called++);
        menu.AddItem("Move",true,()=>called+=2);
        menu.AddItem("Copy",true,x=>called+=(int)x,4);
        menu.AddSeparator("");
        menu.AddDisabledItem("Lock",false);
        int n=menu.contentContainer.childCount;
        return new[]{initial,n,Flag(menu.targetElement==null)};
    }

    static VisualElement Anchor;
    sealed class ClickMenu:ContextualMenuManager
    {
        public override void DisplayMenuIfEventMatches(EventBase evt,IEventHandler target) {DisplayMenu(evt,target);}
        protected override void DoDisplayMenu(DropdownMenu menu,EventBase evt)
        {
            called+=1000;
            foreach(var entry in menu.MenuItems())
                if (entry is ActionData a && (a.status&Status.Normal)!=0)a.Execute();
        }
    }
    static void Build(ContextualMenuPopulateEvent e)
    {
        called+=1;
        if(e.triggerEvent is MouseDownEvent)called+=10;
        e.menu.AppendAction("Run",a=>called+=(int)a.eventInfo.mousePosition.x+100,Status.Normal);
    }
    public static int[] Context()
    {
        called=0;
        var manager=new ClickMenu();
        var c=new ContextualMenuManipulator(Build);
        Anchor.AddManipulator(c);
        using (var mouse=MouseDownEvent.GetPooled(new Vector2(32,45),1,1,Vector2.zero,EventModifiers.Shift)){
            manager.DisplayMenu(mouse,Anchor);
        }
        Anchor.RemoveManipulator(c);
        return new[]{called,Flag(Anchor.panel.contextualMenuManager!=null)};
    }
    public UIDocument board;
    public RenderTexture surface;
    Button button;
    GenericDropdownMenu open;
    int delay;
    int opens, closes, chosen;

    void Display(DropdownMenuSizeMode sizing)
    {
        open=new GenericDropdownMenu();
        open.onOpen+=()=>opens++;
        open.onClose+=()=>closes++;
        open.AddItem("Move",false,()=>chosen+=10);
        open.AddItem("Copy",true,x=>chosen+=(int)x,20);
        open.AddSeparator("");
        open.AddDisabledItem("Lock",false);
        open.DropDown(button.worldBound,button,sizing);
    }

    void Event(EventBase e)
    {
        using(e){
            e.target=open.contentContainer;
            open.contentContainer.SendEvent(e);
        }
    }

    void Move(float step) => Event(NavigationMoveEvent.GetPooled(new Vector2(0,step)));
    void Submit() => Event(NavigationSubmitEvent.GetPooled());
    void Cancel() => Event(NavigationCancelEvent.GetPooled());

    void Record()
    {
        Note(opens);Note(closes);Note(chosen);
        Note(open.targetElement==button);
        var content=open.contentContainer;
        Note(content.childCount);Note(content.panel!=null);
        if (content.panel!=null)
        {
            var a=content.ElementAt(0);
            var b=content.ElementAt(1);
            var d=content.ElementAt(3);
            Note(a.enabledInHierarchy);Note(b.enabledInHierarchy);Note(d.enabledInHierarchy);
            Note(a.worldBound.width>4); Note(b.worldBound.height>4);
            Note(a.worldBound.yMax<=b.worldBound.yMin+.01f);
            Note(a.worldBound.Overlaps(d.worldBound));
            Note(d.worldBound.yMax<=surface.height+1);
            Note(a.worldBound.xMin>=-1);
        }
    }

    void RecordValues(int[] values)
    {
        foreach(int n in values)Note(n);
    }
    void Update()
    {
        if(complete||delay-->0)return;
        switch(stage)
        {
            case 0:
                Anchor=button=new Button(){text="Arrange"};
                button.style.position=Position.Absolute;
                button.style.width=168;
                button.style.height=42;
                button.style.left=12;
                button.style.top=12;
                board.rootVisualElement.Add(button);
                RecordValues(Choices());
                RecordValues(Items());
                break;
            case 1:
                Note(button.worldBound);
                RecordValues(Context());
                Display(DropdownMenuSizeMode.Auto);
                break;
            case 2:
                Record();Move(-1);Move(-1);Submit();
                break;
            case 3:
                Record();
                Display(DropdownMenuSizeMode.Fixed);
                break;
            case 4:
                Record();Move(-1);Cancel();
                break;
            case 5:
                Record();
                button.style.left=302;button.style.top=264;
                break;
            case 6:
                Note(button.worldBound);
                Display(DropdownMenuSizeMode.Content);
                break;
            case 7:
                Record();Move(1);Submit();
                break;
            case 8:
                Record();
                Check(opens==3&&closes==3,"Open/close callbacks");
                Check(chosen==40,"Navigation and disabled item");
                break;
        }
        End();delay=3;
        complete=stage==sections.Length;
    }
}
