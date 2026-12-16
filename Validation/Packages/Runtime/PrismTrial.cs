using System;
using DG.Tweening;
using UnityEngine;
using UnityEngine.UI;

// Sample the values set by the installed DLL and the source modules. The
// scene also draws its mesh, sprite and canvas at the sampled update rate.
public sealed class PrismTrial : PackageTrial
{
    public Camera eye;
    public Renderer surface;
    public SpriteRenderer icon;
    public LineRenderer stripe;
    public UnityEngine.UI.Outline border;
    public ScrollRect window;
    public AudioSource silent;
    Material paint;
    RectOffset padding;
    Sequence first,second;
    int color,texture,completed,frame;
    float width,height;
    const float seconds=.5f;

    void ColorValues(Color c){Record(c.r);Record(c.g);Record(c.b);Record(c.a);}
    void Coords(Vector2 xy){Record(xy.x);Record(xy.y);}
    void Sample(){
        ColorValues(paint.color);
        ColorValues(paint.GetColor("_BaseColor"));
        ColorValues(paint.GetColor(color));
        ColorValues(paint.GetVector("_EmissionColor"));
        Record(paint.GetFloat("_Smoothness"));
        Coords(paint.mainTextureScale);Coords(paint.mainTextureOffset);
        Coords(paint.GetTextureScale("_BaseMap"));Coords(paint.GetTextureOffset("_BaseMap"));
        Coords(paint.GetTextureScale(texture));Coords(paint.GetTextureOffset(texture));
        ColorValues(icon.color);
        ColorValues(stripe.startColor);ColorValues(stripe.endColor);
        ColorValues(border.effectColor);Coords(border.effectDistance);
        Record(window.horizontalNormalizedPosition);Record(window.verticalNormalizedPosition);
        ColorValues(eye.backgroundColor);Record(eye.aspect);Record(eye.farClipPlane);
        Record(eye.nearClipPlane);Record(eye.orthographicSize);
        var r=eye.rect;Record(r.x);Record(r.y);Record(r.width);Record(r.height);
        r=eye.pixelRect;Record(r.x/width);Record(r.y/height);Record(r.width/width);Record(r.height/height);
        Record(padding.left);Record(padding.right);Record(padding.top);Record(padding.bottom);
        Record(silent.volume);Record(silent.pitch);
        Record(completed);
    }

    void Start(){
        try{
            DOTween.Init(false,true,LogBehaviour.ErrorsOnly);
            paint=new Material(Shader.Find("Universal Render Pipeline/Lit"));
            surface.sharedMaterial=paint;
            Check(surface.sharedMaterial==paint,"assigned material");
            color=Shader.PropertyToID("_BaseColor");
            texture=Shader.PropertyToID("_BaseMap");
            paint.SetColor("_BaseColor",new Color(.25f,.35f,.45f,.55f));
            paint.SetFloat("_Smoothness",.18f);
            paint.SetVector("_EmissionColor",new Vector4(.125f,.25f,.5f,1));
            paint.SetTextureScale(texture,new Vector2(.9f,.7f));
            paint.SetTextureOffset(texture,new Vector2(.1f,.2f));
            eye.backgroundColor=new Color(.1f,.6f,.25f,.75f);
            eye.farClipPlane=140;eye.nearClipPlane=.02f;eye.orthographicSize=1;
            eye.rect=new Rect(0,0,1,1);
            eye.aspect=1.5f;
            width=eye.pixelRect.width;height=eye.pixelRect.height;
            Check(width>0&&height>0,"logical view size");
            window.normalizedPosition=new Vector2(.1f,.85f);
            border.effectDistance=new Vector2(1,-1);border.effectColor=Color.black;
            silent.volume=.4f;silent.pitch=.75f;
            padding=new RectOffset(1,3,5,7);
            var palette=new Gradient();
            palette.SetKeys(new[]{new GradientColorKey(Color.blue,0),new GradientColorKey(Color.green,.5f),
                new GradientColorKey(Color.red,1)},new[]{new GradientAlphaKey(1,0),new GradientAlphaKey(1,1)});
            first=DOTween.Sequence().SetUpdate(UpdateType.Manual).OnComplete(()=>++completed);
            first.Append(paint.DOColor(new Color(.65f,.9f,.1f,.8f),seconds).SetEase(Ease.Linear));
            first.Join(paint.DOOffset(new Vector2(.55f,-.6f),seconds));
            first.Join(paint.DOTiling(new Vector2(1.8f,1.4f),seconds));
            first.Join(paint.DOFloat(.85f,"_Smoothness",seconds));
            first.Join(paint.DOVector(new Vector4(.5f,.4f,.3f,1),"_EmissionColor",seconds));
            first.Join(icon.DOGradientColor(palette,seconds));
            first.Join(stripe.DOColor(new Color2(Color.red,Color.green),new Color2(Color.blue,Color.yellow),seconds));
            first.Join(border.DOColor(new Color(.5f,.7f,.4f,1),seconds));
            first.Join(border.DOScale(new Vector2(-3,4),seconds));
            first.Join(window.DOHorizontalNormalizedPos(.76f,seconds));
            first.Join(window.DOVerticalNormalizedPos(.24f,seconds));
            first.Join(eye.DOColor(new Color(.7f,.5f,.2f,1),seconds));
            first.Join(eye.DOAspect(1.2f,seconds));
            first.Join(eye.DOOrthoSize(.8f,seconds));
            first.Join(eye.DOFarClipPlane(65,seconds));
            first.Join(eye.DONearClipPlane(.06f,seconds));
            first.Join(eye.DORect(new Rect(.125f,.25f,.75f,.5f),seconds));
            first.Join(DOTween.To(()=>padding,v=>padding=v,new RectOffset(21,15,9,2),seconds));
            first.Join(silent.DOFade(.85f,seconds));
            first.Join(silent.DOPitch(1.6f,seconds));
            Sample();
        }catch(Exception e){failure=e.Message;complete=true;}
    }

    void Shift(){
        Check(completed==1,"sequence end");
        Check(paint.GetColor(color)==paint.color,"main color");
        Check(Mathf.Abs(window.verticalNormalizedPosition-.24f)<.0001f,"scroll state");
        Check(padding.left==21&&padding.bottom==2,"padding");
        Check(icon.color==Color.red,"gradient");
        Check(Mathf.Abs(eye.orthographicSize-.8f)<.0001f,"ortho size");
        second=DOTween.Sequence().SetUpdate(UpdateType.Manual).OnComplete(()=>++completed);
        second.Append(paint.DOColor(new Color(.35f,.3f,.75f,.2f),color,seconds*.5f));
        second.Join(paint.DOOffset(Vector2.zero,"_BaseMap",seconds));
        second.Join(paint.DOTiling(Vector2.one,"_BaseMap",seconds));
        second.Join(eye.DOPixelRect(new Rect(0,0,width,height),seconds));
        second.Join(icon.DOFade(.25f,seconds));
        second.Join(border.DOFade(.35f,seconds));
        second.Join(window.DONormalizedPos(new Vector2(.5f,.5f),seconds));
        second.Insert(seconds*.5f,paint.DOFade(.62f,"_BaseColor",seconds*.5f));
    }

    void Update(){
        if(complete)return;
        try{
            if(frame==16)Shift();
            DOTween.ManualUpdate(1f/32,1f/32);
            Sample();
            if(++frame!=32)return;
            Check(completed==2,"both sequences");
            Check(Mathf.Abs(paint.GetColor(color).a-.62f)<.0001f,"named fade");
            Check(paint.mainTextureScale==Vector2.one&&paint.mainTextureOffset==Vector2.zero,"texture transform");
            Check(Mathf.Abs(eye.rect.width-1)<.0001f,"camera rectangle");
            Check(Mathf.Abs(icon.color.a-.25f)<.0001f,"sprite alpha");
            Finish();
        }catch(Exception e){failure=e.Message;complete=true;}
    }
    void OnDestroy(){first?.Kill();second?.Kill();if(paint)Destroy(paint);}
}
