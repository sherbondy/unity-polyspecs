using System;
using UnityEngine;

// Sample the player and the Lens on repaint only. Layout reads, state and
// drawing share the same methods and execute on every normal IMGUI pass.
public sealed class PanelTrial : MonoBehaviour
{
    public int count,phase,checks;
    public float[] samples=new float[2048];
    public int[] phaseChecks=new int[32],phaseValues=new int[32];
    public bool complete;
    [NonSerialized] public string failure;
    public sealed class Counter { public int count; }
    int saved,windowId;
    Rect window=new Rect(12,34,170,100);
    Vector2 scroll;
    bool record;
    void Read(float n){if(record)samples[count++]=n;}
    void Check(bool ok){
        if(!record)return;
        if(!ok)throw new Exception("IMGUI check "+checks+" at "+phase);
        checks++;
    }
    void Point(Vector2 p){Read(p.x);Read(p.y);}
    void RectData(Rect r){Point(r.position);Point(r.size);}

    void Space(){
        var point=new Vector2(2,5);
        var origin=GUIUtility.GUIToScreenPoint(point);
        Point(origin);Point(GUIUtility.ScreenToGUIPoint(origin));
        var view=GUIUtility.GUIToScreenRect(new Rect(2,5,17,23));
        RectData(view);RectData(GUIUtility.ScreenToGUIRect(view));
        var m=GUI.matrix;
        Read(m.m00);Read(m.m01);Read(m.m03);Read(m.m10);Read(m.m11);Read(m.m13);
        var rect=GUIUtility.AlignRectToDevice(new Rect(3.11f,6.64f,15.21f,43.8f),out int w,out int h);
        Read(w);Read(h);Check(rect.width>0&&rect.height>0);
    }
    void DrawWindow(int id){
        windowId=id;
        GUI.Box(new Rect(10,24,70,50),"Cargo");
        GUI.DragWindow(new Rect(0,0,150,17));
    }
    void Exercise(){
        var a=GUIUtility.GetControlID(923,FocusType.Passive,new Rect(4,2,8,8));
        var b=GUIUtility.GetControlID(923,FocusType.Passive,new Rect(4,2,8,8));
        if(saved==0)saved=a;
        Check(a!=b&&saved==a);
        var c=(Counter)GUIUtility.GetStateObject(typeof(Counter),a);
        Check(GUIUtility.QueryStateObject(typeof(Counter),a)==c);
        if(record)c.count++;
        Read(c.count);Check(c.count==phase+1);
        switch(phase){
            case 0:{
                var original=GUI.matrix;
                Space();
                GUI.BeginGroup(new Rect(13,7,225,204));
                Space();
                GUIUtility.ScaleAroundPivot(new Vector2(2,.5f),new Vector2(1,3));
                Space();
                GUIUtility.RotateAroundPivot(90,new Vector2(10,15));
                Space();
                GUI.EndGroup();
                Space();
                GUI.matrix=original;
                GUI.BeginClip(new Rect(3,8,90,70),new Vector2(2,6),new Vector2(11,10),false);
                Space();
                GUI.EndClip();
                break;
            }
            case 1:{
                GUI.BeginGroup(new Rect(6,3,100,120));
                GUI.BeginClip(new Rect(3,8,90,70),new Vector2(2,6),new Vector2(11,10),true);
                Space();
                GUI.EndClip();
                GUI.EndGroup();
                var original=GUI.matrix;
                GUIUtility.RotateAroundPivot(90,new Vector2(1,3));
                Space();
                GUIUtility.ScaleAroundPivot(new Vector2(3,4),new Vector2(2,1));
                Space();
                GUI.matrix=original;
                break;
            }
            case 2:{
                RectData(GUILayoutUtility.GetRect(40,20,GUILayout.Width(60),GUILayout.Height(35)));
                RectData(GUILayoutUtility.GetAspectRect(2,GUILayout.Width(92)));
                GUILayout.BeginHorizontal(GUILayout.Width(200));
                RectData(GUILayoutUtility.GetRect(24,10));
                RectData(GUILayoutUtility.GetRect(49,21));
                GUILayout.EndHorizontal();
                break;
            }
            case 3:{
                GUIUtility.hotControl=a;GUIUtility.keyboardControl=b;
                Check(GUIUtility.hotControl==a&&GUIUtility.keyboardControl==b);
                GUIUtility.hotControl=0;GUIUtility.keyboardControl=0;
                GUI.tooltip="Panel "+phase;
                Check(GUI.tooltip=="Panel 3");
                Check(GUI.PasswordField(new Rect(2,3,120,24),"box",'*',5)=="box");
                Check(GUILayout.PasswordField("tile",'#',4,GUILayout.Width(90))=="tile");
                Read(GUI.HorizontalScrollbar(new Rect(10,50,220,24),27,12,0,100));
                Read(GUI.VerticalScrollbar(new Rect(254,10,24,220),40,10,90,-30));
                Read(GUILayout.HorizontalScrollbar(20,5,0,50,GUILayout.Width(80)));
                Read(GUILayout.VerticalScrollbar(15,2,0,30,GUILayout.Height(90)));
                break;
            }
            case 4:case 5:{
                scroll=GUI.BeginScrollView(new Rect(4,9,160,99),scroll,new Rect(10,12,260,240),
                    true,true,GUIStyle.none,GUIStyle.none);
                Point(scroll);
                GUI.Label(new Rect(20,24,84,20),"Top");
                GUI.Box(new Rect(65,136,90,30),"Goal");
                if(record){
                    if(phase==4)GUI.ScrollTo(new Rect(65,136,90,30));
                    else Check(GUI.ScrollTowards(new Rect(20,24,84,20),10));
                }
                GUI.EndScrollView(false);
                break;
            }
            case 6:{
                var offset=GUILayout.BeginScrollView(Vector2.zero,GUILayout.Width(165),GUILayout.Height(84));
                Point(offset);
                for(int i=0;i<4;i++)GUILayout.Box("Entry",GUILayout.Width(90),GUILayout.Height(32));
                GUILayout.EndScrollView();
                break;
            }
            case 7:case 8:{
                window=phase==7?GUI.Window(321,window,DrawWindow,"Touch"):GUILayout.Window(321,window,DrawWindow,"Touch",GUILayout.Width(170),GUILayout.Height(100));
                RectData(window);Check(windowId==321);
                GUI.BringWindowToFront(321);GUI.FocusWindow(321);GUI.UnfocusWindow();GUI.BringWindowToBack(321);
                break;
            }
            case 9:{
                var style=new GUIStyle(GUI.skin.label);
                var label=new GUIContent("Save");
                var area=new Rect(30,40,90,32);
                if(record){
                    style.Draw(area,label,false,false,true,false);
                    style.Draw(new Rect(50,80,90,32),label,a,true);
                    style.DrawCursor(area,label,a,2);
                    style.DrawWithTextSelection(area,label,a,0,3);
                    Check(label.text=="Save");
                }
                break;
            }
            case 10:{
                using(var group=new GUI.GroupScope(new Rect(34,17,188,160))){
                    Point(GUIUtility.GUIToScreenPoint(Vector2.zero));
                    using(var clip=new GUI.ClipScope(new Rect(5,10,131,88))){
                        Point(GUIUtility.GUIToScreenPoint(Vector2.zero));
                        using(var view=new GUI.ScrollViewScope(new Rect(3,2,99,60),new Vector2(9,8),new Rect(0,0,190,160))){
                            Check(view.handleScrollWheel);
                            view.handleScrollWheel=false;
                            Check(!view.handleScrollWheel);
                            Point(view.scrollPosition);
                            Point(GUIUtility.GUIToScreenPoint(Vector2.zero));
                            GUI.Label(new Rect(34,29,44,19),"Page");
                        }
                        Point(GUIUtility.GUIToScreenPoint(Vector2.zero));
                    }
                    Point(GUIUtility.GUIToScreenPoint(Vector2.zero));
                }
                Point(GUIUtility.GUIToScreenPoint(Vector2.zero));
                break;
            }
            case 11:{
                using(var area=new GUILayout.AreaScope(new Rect(5,9,262,190))){
                    using(var block=new GUILayout.VerticalScope(GUILayout.Width(160))){
                        using(var row=new GUILayout.HorizontalScope(GUILayout.Width(100))){
                            RectData(GUILayoutUtility.GetRect(20,32));
                            RectData(GUILayoutUtility.GetRect(50,14));
                        }
                        using(var view=new GUILayout.ScrollViewScope(Vector2.zero,GUILayout.Width(135),GUILayout.Height(67))){
                            Check(view.handleScrollWheel);view.handleScrollWheel=false;
                            Check(!view.handleScrollWheel);Point(view.scrollPosition);
                            GUILayout.Label("Stage",GUILayout.Width(75),GUILayout.Height(30));
                        }
                    }
                }
                Point(GUIUtility.GUIToScreenPoint(Vector2.zero));
                break;
            }
            case 12:{
                var box=new Rect(25,15,94,36);
                var t=Texture2D.whiteTexture;
                GUI.DrawTexture(box,t,ScaleMode.ScaleAndCrop,true,2f,Color.blue,new Vector4(2,6,7,4),new Vector4(9,6,8,4));
                GUI.DrawTexture(new Rect(130,15,94,36),t,ScaleMode.ScaleToFit,true,2f,Color.green,1f,6f);
                GUI.DrawTextureWithTexCoords(new Rect(25,65,94,36),t,new Rect(.1f,.5f,.7f,.2f),false);
                var g=GUI.skin;
                Read(GUI.Slider(new Rect(35,105,110,23),3,2,0,10,g.horizontalSlider,g.horizontalSliderThumb,true,a));
                Check(box.height==36);
                break;
            }
        }
    }
    void OnGUI(){
        if(complete||failure!=null)return;
        record=Event.current.type==EventType.Repaint;
        try{
            Exercise();
            if(!record)return;
            phaseChecks[phase]=checks;phaseValues[phase]=count;
            complete=++phase==13;
        }catch(Exception ex){failure=ex.ToString();Debug.LogError(failure);}
    }
}
