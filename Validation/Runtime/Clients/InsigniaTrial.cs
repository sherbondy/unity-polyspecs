using System;
using UnityEngine;
using UnityEngine.UIElements;

public sealed class InsigniaTrial : HallTrial
{
    public UIDocument screen;
#if UNITY_EDITOR
    public override void Prepare(string assets,Camera camera){
        var panel=ScriptableObject.CreateInstance<PanelSettings>();
        panel.scaleMode=PanelScaleMode.ConstantPixelSize;
        panel.referenceResolution=new Vector2Int(960,540);
        panel.clearColor=true;
        panel.colorClearValue=Color.black;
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


    // Read interior pixels of geometry authored entirely in C#.
    // The reference never sees any bridge-generated vertices or colors.
    RenderTexture target;
    Texture2D image;
    VisualElement icon;
    int delay,paints;
    void Start(){
        try{
            target=new RenderTexture(128,80,16,RenderTextureFormat.ARGB32);
            screen.panelSettings.targetTexture=target;
            image=new Texture2D(128,80,TextureFormat.RGBA32,false,true);
            icon=new VisualElement();
            Pin(icon,0,0,128,80);
            screen.rootVisualElement.Add(icon);
            icon.generateVisualContent+=Draw;
        }catch(Exception ex){Fail(ex);}
    }
    static void RectPath(Painter2D p,float x,float y,float w,float h){
        p.MoveTo(new Vector2(x,y));
        p.LineTo(new Vector2(x+w,y));
        p.LineTo(new Vector2(x+w,y+h));
        p.LineTo(new Vector2(x,y+h));
        p.ClosePath();
    }
    void Draw(MeshGenerationContext ctx){
        if(ctx.visualElement!=icon)return;
        paints++;
        var p=ctx.painter2D;
        var accent=phase%2==0?Color.yellow:Color.cyan;
        p.fillColor=accent;
        p.BeginPath();
        RectPath(p,4,4,48,48);
        RectPath(p,16,16,24,24);
        p.Fill(FillRule.OddEven);

        p.BeginPath();
        RectPath(p,68,8,phase==0?16:48,40);
        p.PushClip();
        p.fillColor=Color.green;
        p.BeginPath();
        p.Arc(new Vector2(92,28),20,Angle.Degrees(0),Angle.Degrees(360),ArcDirection.Clockwise);
        p.ClosePath();
        p.Fill();
        p.PopClip();

        p.strokeColor=Color.red;
        p.lineWidth=8;
        p.lineCap=LineCap.Butt;
        p.lineJoin=LineJoin.Round;
        p.BeginPath();
        p.MoveTo(new Vector2(4,66));
        p.LineTo(new Vector2(48,66));
        p.QuadraticCurveTo(new Vector2(64,50),new Vector2(80,66));
        p.BezierCurveTo(new Vector2(92,66),new Vector2(108,66),new Vector2(124,66));
        p.Stroke();
    }
    Color Read(int x,int y){
        Color c=image.GetPixel(x,79-y);
        Add(c);
        return c;
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            if(++delay<9)return;
            delay=0;
            var previous=RenderTexture.active;
            RenderTexture.active=target;
            image.ReadPixels(new Rect(0,0,128,80),0,0,false);
            RenderTexture.active=previous;
            var accent=Read(9,10);
            var expected=phase%2==0?Color.yellow:Color.cyan;
            Check(Mathf.Abs(accent.g-expected.g)<.005f&&Mathf.Abs(accent.b-expected.b)<.005f);
            Check(Read(28,28).g<.02f);
            Check(Read(79,28).g>.98f);
            Check(phase>0?Read(92,28).g>.98f:Read(92,28).g<.02f);
            Check(Read(24,66).r>.98f&&Read(100,66).r>.98f);
            Check(paints>0);
            Read(64,58);Read(64,72);Read(48,28);Read(108,28);
            Read(116,14);Read(8,42);Read(54,40);Read(124,10);
            Add(icon.contentRect.size);Add(icon.worldBound.position);
            if(phase==2){Finish();return;}
            Mark();
            paints=0;
            icon.MarkDirtyRepaint();
        }catch(Exception ex){Fail(ex);}
    }
}
