using System;
using UnityEngine;
using UnityEngine.UIElements;

// Render two independent game displays to different textures, then move
// both to new attachments. Compare the pixels, layout, mapping delegates
// and picked element in the same player process that rendered each frame.
public sealed class BillboardTrial : HallTrial
{
    public UIDocument primary,secondary;
    public RenderTexture exported;
#if UNITY_EDITOR
    static UIDocument Create(string assets,string name,RenderTexture target){
        var panel=ScriptableObject.CreateInstance<PanelSettings>();
        panel.scaleMode=PanelScaleMode.ConstantPixelSize;
        panel.targetTexture=target;
        panel.clearColor=true;
        panel.colorClearValue=Color.black;
        panel.clearDepthStencil=true;
        panel.sortingOrder=name=="Map"?1:2;
        UnityEditor.AssetDatabase.CreateAsset(panel,assets+"/"+name+".asset");
        var go=new GameObject(name);
        go.SetActive(false);
        var document=go.AddComponent<UIDocument>();
        document.panelSettings=panel;
        go.SetActive(true);
        return document;
    }
    public override void Prepare(string assets,Camera camera){
        exported=new RenderTexture(96,64,16,RenderTextureFormat.ARGB32);
        exported.name="Screens";
        UnityEditor.AssetDatabase.CreateAsset(exported,assets+"/Display.renderTexture");
        primary=Create(assets,"Map",exported);
        secondary=Create(assets,"Status",null);
    }
#endif
    int wait;
    Texture2D readback;
    RenderTexture spare;
    VisualElement marker,life;
    static VisualElement Box(UIDocument doc,Color color){
        var e=new VisualElement();
        e.name="Lamp";
        e.style.position=Position.Absolute;
        e.style.left=4;e.style.top=4;e.style.width=20;e.style.height=12;
        e.style.backgroundColor=color;
        doc.rootVisualElement.Add(e);
        return e;
    }
    static Vector2 Map(Vector2 p)=>new Vector2(p.x-100,p.y-200);
    static Vector3 MapDepth(Vector2 p)=>new Vector3(p.x-100,p.y-200,4);
    void Start(){
        try{
            spare=new RenderTexture(128,96,16,RenderTextureFormat.ARGB32);
            readback=new Texture2D(128,96,TextureFormat.RGBA32,false,true);
            secondary.panelSettings.targetTexture=spare;
            primary.panelSettings.SetScreenToPanelSpaceFunction(Map);
            secondary.panelSettings.SetScreenToPanelSpaceFunction3D(MapDepth);
            marker=Box(primary,Color.red);
            life=Box(secondary,Color.green);
        }catch(Exception ex){Fail(ex);}
    }
    void Read(UIDocument doc,VisualElement box,bool red){
        var config=doc.panelSettings;
        var t=config.targetTexture;
        var p=doc.rootVisualElement.panel;
        var b=doc.rootVisualElement.layout;
        Add(t.width);Add(t.height);Add(b.width);Add(b.height);
        Add(config.scale);Add(config.match);Add((int)config.scaleMode);Add((int)config.screenMatchMode);
        Add(config.referenceResolution.x);Add(config.referenceResolution.y);
        Add(config.referenceDpi);Add(config.fallbackDpi);Add(config.referenceSpritePixelsPerUnit);
        Add(config.sortingOrder);Add(config.targetDisplay);
        Add(config.clearDepthStencil);Add(config.clearColor);Add(config.colorClearValue);Add(config.depthClearValue);
        float density=p.scaledPixelsPerPoint;
        Add(density);
        var at=RuntimePanelUtils.ScreenToPanel(p,new Vector2(100+12*density,200+10*density));
        Add(at);
        Check(Mathf.Abs(at.x-12)<.01f&&Mathf.Abs(at.y-10)<.01f);
        Check(p.Pick(at)==box);
        var previous=RenderTexture.active;
        RenderTexture.active=t;
        readback.ReadPixels(new Rect(0,0,t.width,t.height),0,0,false);
        RenderTexture.active=previous;
        var c=readback.GetPixel((int)(12*density),t.height-1-(int)(10*density));
        Add(c);Check(red?c.r>.98f&&c.g<.02f:c.g>.98f&&c.r<.02f);
        Add(readback.GetPixel(t.width-8,t.height-8));
        Add(readback.GetPixel(8,8));
        Add(readback.GetPixel(t.width/2,t.height/2));
        Add(readback.GetPixel(31,t.height-1-(int)(10*density)));
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            if(++wait<8)return;
            wait=0;
            Read(primary,marker,true);Read(secondary,life,false);
            var a=primary.panelSettings;
            var b=secondary.panelSettings;
            switch(phase){
                case 0:
                    a.scale=2;b.scale=2;
                    b.colorClearValue=Color.blue;
                    break;
                case 1:
                    a.targetTexture=spare;b.targetTexture=exported;
                    a.scale=1;b.scale=1;
                    a.sortingOrder=3;b.sortingOrder=0;
                    break;
                case 2:
                    a.referenceResolution=new Vector2Int(64,96);
                    a.scaleMode=PanelScaleMode.ScaleWithScreenSize;
                    a.screenMatchMode=PanelScreenMatchMode.MatchWidthOrHeight;
                    a.match=.5f;
                    b.referenceResolution=new Vector2Int(96,32);
                    b.scaleMode=PanelScaleMode.ScaleWithScreenSize;
                    b.screenMatchMode=PanelScreenMatchMode.Shrink;
                    break;
                case 3:
                    a.screenMatchMode=PanelScreenMatchMode.Shrink;
                    b.screenMatchMode=PanelScreenMatchMode.Expand;
                    a.referenceDpi=120;b.fallbackDpi=144;
                    a.referenceSpritePixelsPerUnit=32;
                    break;
                case 4:
                    a.screenMatchMode=PanelScreenMatchMode.Expand;
                    a.clearDepthStencil=false;
                    b.screenMatchMode=PanelScreenMatchMode.MatchWidthOrHeight;
                    b.match=.5f;b.scale=2;
                    b.targetDisplay=0;
                    break;
                default:Finish();return;
            }
            Mark();
        }catch(Exception ex){Fail(ex);}
    }
}
