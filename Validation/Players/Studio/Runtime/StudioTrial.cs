using System;
using UnityEngine;
using UnityEngine.UI;
using System.Collections.Generic;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class StudioTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[6];
    public float[] samples = new float[4096];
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

    sealed class Part:ICanvasElement {
        public int id;
        public bool expired;
        public Transform source;
        public Part append;
        public StudioTrial board;
        Transform ICanvasElement.transform=>source;
        bool ICanvasElement.IsDestroyed()=>expired;
        void ICanvasElement.Rebuild(CanvasUpdate state){
            board.Report(id,(int)state);
            if(append!=null&&state==CanvasUpdate.Prelayout){
                board.Note(CanvasUpdateRegistry.TryRegisterCanvasElementForLayoutRebuild(append));
                append=null;
            }
        }
        void ICanvasElement.LayoutComplete(){board.Report(id,5);}
        void ICanvasElement.GraphicUpdateComplete(){board.Report(id,6);}
    }
    void Report(int id,int kind){
        Note(id*100+kind+10*(CanvasUpdateRegistry.IsRebuildingLayout()?1:0)+20*(CanvasUpdateRegistry.IsRebuildingGraphics()?1:0));
    }
    void Queue(ICanvasElement part){
        Note(CanvasUpdateRegistry.TryRegisterCanvasElementForLayoutRebuild(part));
        Note(CanvasUpdateRegistry.TryRegisterCanvasElementForGraphicRebuild(part));
    }
    void Start() {
        var top=new GameObject("Root",typeof(RectTransform)); top.AddComponent<Canvas>().renderMode=RenderMode.WorldSpace;
        var sub=new GameObject("Sub",typeof(RectTransform));sub.transform.SetParent(top.transform,false);
        var a=new Part{id=1,board=this,source=top.transform};
        var b=new Part{id=2,board=this,source=sub.transform};
        var c=new Part{id=3,board=this,source=null};
        var refA=(ICanvasElement)a;
        refA.Rebuild(CanvasUpdate.Layout);refA.LayoutComplete();refA.GraphicUpdateComplete();
        Note(refA.IsDestroyed());Note(refA.transform==top.transform);
        Check(refA.transform==a.source,"explicit transform"); End();
        Queue(b); Queue(a); Queue(b);
        Canvas.ForceUpdateCanvases();End();
        Queue(b);b.expired=true;
        Canvas.ForceUpdateCanvases(); b.expired=false;
        CanvasUpdateRegistry.UnRegisterCanvasElementForRebuild(a);End();
        Queue(b);CanvasUpdateRegistry.DisableCanvasElementForRebuild(b);
        Queue(b);Canvas.ForceUpdateCanvases();End();
        a.append=c;Queue(a);Canvas.ForceUpdateCanvases();End();
        var go=new GameObject("Volume",typeof(RectTransform));go.transform.SetParent(top.transform,false);
        var slider=go.AddComponent<Slider>();
        var term=(ICanvasElement)slider; Note(term.IsDestroyed());Note(term.transform==go.transform);
        term.Rebuild(CanvasUpdate.Prelayout);term.LayoutComplete();term.GraphicUpdateComplete();
        Note(go.GetComponent<ICanvasElement>()==term); Check(term.transform==go.transform,"native transform");
        slider.Rebuild(CanvasUpdate.PostLayout);slider.LayoutComplete();slider.GraphicUpdateComplete();
        Queue(term);Canvas.ForceUpdateCanvases();End();
        complete=true;Destroy(top);
    }
}
