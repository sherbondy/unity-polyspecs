using System;
using UnityEngine;
using UnityEngine.UIElements;
using UnityEngine.UIElements.Experimental;

public sealed class BadgesTrial : HallTrial
{
    public UIDocument screen;
#if UNITY_EDITOR
    public override void Prepare(string assets,Camera camera){
        var panel=ScriptableObject.CreateInstance<PanelSettings>();
        panel.scaleMode=PanelScaleMode.ConstantPixelSize;
        panel.referenceResolution=new Vector2Int(960,540);
        UnityEditor.AssetDatabase.CreateAsset(panel,assets+"/Panel.asset");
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


    // Only compare stable endpoints. Advancement, scheduling and completion
    // use each player's own UI clock, including when the game is paused.
    VisualElement badge;
    ValueAnimation<float> replay;
    Color tint;
    float score;
    Vector3 delta;
    Vector2 size;
    Quaternion spin;
    Rect area;
    int done,starts,steps,idle,wait;
    void Completed(){done++;}
    void UpdateScore(VisualElement e,float value){
        if(e==badge)steps++;
        score=value;
    }
    float Initial(VisualElement e){starts++;return 15;}
    void Start(){
        try{
            badge=new VisualElement();
            Pin(badge,40,40,60,40);
            badge.style.backgroundColor=Color.black;
            badge.style.opacity=.25f;
            badge.focusable=true;
            screen.rootVisualElement.Add(badge);
        }catch(Exception ex){Fail(ex);}
    }
    void Snapshot(){
        var b=badge.layout;
        Add(b.x);Add(b.y);Add(b.width);Add(b.height);
        Add(badge.resolvedStyle.opacity);Add(badge.resolvedStyle.backgroundColor);
        Add(badge.resolvedStyle.translate);Add(badge.resolvedStyle.scale.value);
        Add(badge.resolvedStyle.rotate.angle.value);
        Add(badge.contentRect.width);Add(badge.contentRect.height);
        Add(badge.LocalToWorld(Vector2.zero));
        Add(badge.WorldToLocal(badge.LocalToWorld(new Vector2(3,5))));
        Add(score);Add(done);Add(starts);Add(steps>0);
    }
    void Curves(){
        for(int i=0;i<=16;i++){
            float x=i/16f;
            Add(Easing.Linear(x));Add(Easing.Step(x));Add(Easing.InQuad(x));Add(Easing.OutQuad(x));
            Add(Easing.InOutQuad(x));Add(Easing.InCubic(x));Add(Easing.OutCubic(x));Add(Easing.InOutCubic(x));
            Add(Easing.InSine(x));Add(Easing.OutSine(x));Add(Easing.InOutSine(x));
            Add(Easing.InBack(x));Add(Easing.OutBack(x));Add(Easing.InOutBack(x));
            Add(Easing.InBounce(x));Add(Easing.OutBounce(x));Add(Easing.InOutBounce(x));
            Add(Easing.InCirc(x));Add(Easing.OutCirc(x));Add(Easing.InOutCirc(x));
            Add(Easing.InElastic(x));Add(Easing.OutElastic(x));Add(Easing.InOutElastic(x));
        }
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            if(++wait>240)throw new InvalidOperationException("Incomplete phase "+phase+" callbacks "+done);
            if(done!=0){idle=0;return;}
            if(++idle<4)return;
            idle=wait=0;
            var a=badge.experimental.animation;
            Snapshot();
            switch(phase){
                case 0:
                    Curves();
                    Time.timeScale=0;
                    replay=a.Start(Initial,45,75,UpdateScore).KeepAlive().Ease(Easing.OutQuad).OnCompleted(Completed);
                    Check(replay.isRunning&&!replay.autoRecycle);
                    Add(replay.durationMs);Add(replay.to);
                    a.Start(new StyleValues{top=24,left=32,width=128,height=64,opacity=1,backgroundColor=Color.green},60)
                        .Ease(Easing.InOutSine).OnCompleted(Completed);
                    done=-2;
                    break;
                case 1:
                    Check(starts==1&&steps>0&&Mathf.Abs(score-45)<.001f);
                    Check(!replay.isRunning&&Mathf.Abs(badge.layout.width-128)<.01f);
                    Time.timeScale=1;
                    Add(replay.from);
                    replay.from=10;replay.to=80;replay.durationMs=50;
                    replay.Start();
                    a.Position(new Vector3(12,20,0),90).OnCompleted(Completed);
                    a.Scale(1.25f,90).OnCompleted(Completed);
                    a.Rotation(Quaternion.AngleAxis(30,Vector3.forward),90).OnCompleted(Completed);
                    done=-4;
                    break;
                case 2:
                    Check(starts==1&&Mathf.Abs(score-80)<.001f);
                    replay.Recycle();
                    a.Start(Vector2.one,new Vector2(100,22),45,(e,x)=>size=x).OnCompleted(Completed);
                    a.Start(Vector3.zero,new Vector3(5,3,2),45,(e,x)=>delta=x).OnCompleted(Completed);
                    a.Start(Color.red,Color.cyan,45,(e,x)=>tint=x).OnCompleted(Completed);
                    a.Start(Quaternion.identity,Quaternion.AngleAxis(60,Vector3.up),45,(e,x)=>spin=x).OnCompleted(Completed);
                    a.Start(Rect.zero,new Rect(2,3,10,30),45,(e,x)=>area=x).OnCompleted(Completed);
                    a.Layout(new Rect(28,18,48,28),60).OnCompleted(Completed);
                    done=-6;
                    break;
                case 3:
                    Add(size);Add(delta);Add(tint);Add(spin);Add(area.position);Add(area.size);
                    Check(Mathf.Abs(size.x-100)<.01f&&Mathf.Abs(area.width-10)<.01f);
                    a.Size(new Vector2(72,48),50).OnCompleted(Completed);
                    a.TopLeft(new Vector2(18,12),50).OnCompleted(Completed);
                    done=-2;
                    break;
                case 4:
                    replay=ValueAnimation<float>.Create(badge,Mathf.Lerp).KeepAlive();
                    replay.valueUpdated=UpdateScore;replay.onAnimationCompleted=Completed;
                    replay.from=3;replay.to=5;replay.durationMs=30;
                    done=-1;replay.Start();replay.Stop();
                    Check(!replay.isRunning&&done==0);
                    done=-1;replay.Start();
                    break;
                default:
                    Check(Mathf.Abs(score-5)<.001f);
                    replay.Recycle();
                    Finish();return;
            }
            Mark();
        }catch(Exception ex){Time.timeScale=1;Fail(ex);}
    }
}
