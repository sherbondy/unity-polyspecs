using System;
using UnityEngine;
using UnityEngine.UIElements;

// A gamepad-sized menu. Traverse rows and columns, wrap, skip a
// disabled item, edit values and let a modal intercept movement.
public sealed class WayfindingTrial : HallTrial
{
    public UIDocument screen;
#if UNITY_EDITOR
    public override void Prepare(string assets,Camera camera){
        var panel=ScriptableObject.CreateInstance<PanelSettings>();
        panel.scaleMode=PanelScaleMode.ConstantPixelSize;
        panel.referenceResolution=new Vector2Int(960,540);
        UnityEditor.AssetDatabase.CreateAsset(panel,assets+"/Panel.asset");
        string path=assets+"/Controls.uss";
        System.IO.File.WriteAllText(path,".unity-base-field__input { position: absolute; left: 0; top: 0; width: 116px; height: 46px; }");
        UnityEditor.AssetDatabase.ImportAsset(path,UnityEditor.ImportAssetOptions.ForceSynchronousImport);
        sheet=UnityEditor.AssetDatabase.LoadAssetAtPath<StyleSheet>(path);
        if(!sheet)throw new InvalidOperationException("Styles missing");
        gameObject.SetActive(false);
        screen=gameObject.AddComponent<UIDocument>();
        screen.panelSettings=panel;
        gameObject.SetActive(true);
    }
#endif
    static void Pin(VisualElement e,int x,int y,int w,int h){
        e.style.position=Position.Absolute;
        e.style.left=x;e.style.top=y;e.style.width=w;e.style.height=h;
    }

    public StyleSheet sheet;
    VisualElement board;
    VisualElement[] controls;
    Button play,back,skip;
    Toggle cooperative;
    SliderInt speed;
    Slider volume;
    int tick,changes,presses,entered,left,accepted,moves,ignored;
    bool block;

    void Open(){
        board=new VisualElement();
        board.styleSheets.Add(sheet);
        screen.rootVisualElement.Add(board);
        Pin(board,0,0,460,180);
        play=new Button(()=>presses++){text="Play"};
        back=new Button(()=>presses+=2){text="Back"};
        skip=new Button(()=>presses+=4){text="Help"};
        cooperative=new Toggle("Co-op");
        speed=new SliderInt(0,100){value=10};
        volume=new Slider(0,1){value=.5f};
        controls=new VisualElement[]{play,cooperative,back,speed,volume,skip};
        for(int i=0;i<controls.Length;i++){
            var e=controls[i];board.Add(e);
            Pin(e,10+140*(i%3),10+80*(i/3),120,50);
            e.tabIndex=i==1?1:i==2?2:i==5?-1:0;
            e.focusable=true;
        }
        // Set the keyboard order of the actual visual input as well.
        foreach(var child in cooperative.Children())
            if(child.ClassListContains("unity-base-field__input"))child.tabIndex=1;
        cooperative.RegisterValueChangedCallback(e=>changes++);
        speed.RegisterValueChangedCallback(e=>changes+=2);
        volume.RegisterValueChangedCallback(e=>changes+=4);
        board.RegisterCallback<NavigationMoveEvent>(MoveRequested,TrickleDown.TrickleDown);
        board.RegisterCallback<NavigationSubmitEvent>(e=>accepted++,TrickleDown.TrickleDown);
        board.RegisterCallback<FocusInEvent>(e=>entered++);
        board.RegisterCallback<FocusOutEvent>(e=>left++);
    }
    void MoveRequested(NavigationMoveEvent e){
        moves++;
        Add(e.move);Add((int)e.direction);
        Add(e.shiftKey);Add(e.commandKey);Add(e.altKey);Add(e.ctrlKey);
        Add(e.target==board.focusController.focusedElement);
        if(block){board.focusController.IgnoreEvent(e);ignored++;}
    }
    void Move(NavigationMoveEvent.Direction dir,EventModifiers modifiers=EventModifiers.None){
        using(var e=NavigationMoveEvent.GetPooled(dir,modifiers))board.SendEvent(e);
    }
    void Axis(Vector2 axis){
        using(var e=NavigationMoveEvent.GetPooled(axis,EventModifiers.None))board.SendEvent(e);
    }
    void Submit(){
        using(var e=NavigationSubmitEvent.GetPooled(EventModifiers.None))board.SendEvent(e);
    }
    void Snapshot(){
        Add(phase);Add(accepted);Add(moves);Add(ignored);Add(entered);Add(left);
        Add(presses);Add(changes);Add(cooperative.value);Add(speed.value);Add(volume.value);
        var selected=board.focusController.focusedElement;
        int active=0;
        foreach(var e in controls){
            Add(e==selected);Add(e.tabIndex);Add(e.focusable);Add(e.canGrabFocus);
            if(e==selected)active++;
        }
        Check(active<=1);
        if(phase>0)Check(active==1);
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            if(tick++==0){Open();return;}
            if(tick%3!=0)return;
            Snapshot();
            switch(phase){
                case 0:play.Focus();break;
                case 1:Submit();Axis(new Vector2(.2f,0));break;
                case 2:Check(presses==1);Axis(Vector2.right);break;
                case 3:Submit();break;
                case 4:Check(cooperative.value);Axis(Vector2.right);break;
                case 5:Axis(Vector2.right);break;
                case 6:Axis(Vector2.down);break;
                case 7:Submit();break;
                case 8:Axis(Vector2.right);break;
                case 9:Move(NavigationMoveEvent.Direction.Left,EventModifiers.Shift);break;
                case 10:Move(NavigationMoveEvent.Direction.Left,EventModifiers.Shift);break;
                case 11:Axis(Vector2.left);break;
                case 12:Submit();break;
                case 13:Axis(Vector2.right);break;
                case 14:Submit();Axis(Vector2.up);break;
                case 15:Move(NavigationMoveEvent.Direction.Next);break;
                case 16:Move(NavigationMoveEvent.Direction.Next);break;
                case 17:Move(NavigationMoveEvent.Direction.Previous);break;
                case 18:cooperative.Focus();back.SetEnabled(false);break;
                case 19:Move(NavigationMoveEvent.Direction.Next);break;
                case 20:skip.Focus();break;
                case 21:Check(skip.canGrabFocus&&board.focusController.focusedElement==skip);Submit();break;
                case 22:back.SetEnabled(true);play.Focus();block=true;break;
                case 23:Axis(Vector2.right);break;
                case 24:
                    Check(ignored==1&&board.focusController.focusedElement==play);
                    block=false;
                    board.UnregisterCallback<NavigationMoveEvent>(MoveRequested,TrickleDown.TrickleDown);
                    break;
                case 25:Axis(Vector2.right);break;
                case 26:Check(board.focusController.focusedElement==cooperative);Finish();return;
            }
            Mark();
        }catch(Exception ex){Fail(ex);}
    }
}
