using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

// This is the same client in a Unity Play Mode test and a standalone Lens.
// Construct the hierarchy at runtime so an exporter cannot bake its answers.
public sealed class MaskTrial : MonoBehaviour, IClippable, IClipper
{
    public bool complete;
    public string failure;
    public int checks,count;
    public float[] samples=new float[1024];
    int entered,exited;
    void Check(bool ok,string name)
    {
        if(!ok)throw new Exception(name);
        checks++;
    }
    void Add(float n)=>samples[count++]=n;
    void Read(Rect r){Add(r.x);Add(r.y);Add(r.width);Add(r.height);}
    void Read(Vector2 v){Add(v.x);Add(v.y);}
    void OnState(bool culled)
    {
        if(culled)entered++;else exited++;
        Add(culled?1:0);
    }
    static RectTransform Child(Transform parent,string label,float width,float height)
    {
        var go=new GameObject(label,typeof(RectTransform));
        var rect=go.GetComponent<RectTransform>();
        rect.SetParent(parent,false);
        rect.sizeDelta=new Vector2(width,height);
        rect.anchoredPosition=Vector2.zero;
        return rect;
    }
    int calls,clips,clears,soft;
    RectTransform IClippable.rectTransform=>GetComponent<RectTransform>();
    void IClippable.RecalculateClipping(){ }
    void IClippable.Cull(Rect r,bool visible){throw new Exception("non-graphic cull");}
    void IClippable.SetClipRect(Rect r,bool valid)
    {
        if(valid){clips++;Read(r);}
        else clears++;
    }
    void IClippable.SetClipSoftness(Vector2 s){soft++;Read(s);}
    void IClipper.PerformClipping(){calls++;}
    void TestMembers(RectMask2D clip)
    {
        clip.AddClippable(this);
        clip.AddClippable(this);
        clip.PerformClipping();
        Check(clips==1&&soft==1,"explicit interface");
        clip.UpdateClipSoftness();
        Check(soft==2&&clips==1,"custom softness");
        clip.RemoveClippable(this);
        Check(clears==1,"custom removal");
        ClipperRegistry.Register(this);
        ClipperRegistry.Register(this);
        ClipperRegistry.instance.Cull();
        Check(calls==1,"duplicate registration");
        ClipperRegistry.Disable(this);
        ClipperRegistry.instance.Cull();
        Check(calls==1,"disable custom");
        ClipperRegistry.Register(this);
        ClipperRegistry.instance.Cull();
        Check(calls==2,"register again");
        ClipperRegistry.Unregister(this);
        ClipperRegistry.instance.Cull();
        Check(calls==2,"unregister");
    }
    void TestStreams(CanvasRenderer renderer)
    {
        var vertices=new List<UIVertex>();
        for(int i=0;i<6;i++){
            var v=UIVertex.simpleVert;
            v.position=new Vector3(i+1,7-i,i*2);
            v.color=new Color32((byte)(i+10),41,32,(byte)(128+i));
            v.uv0=new Vector4(.12f*i,.4f,.6f,.13f);
            v.uv1=new Vector4(i,3,5,7);
            v.uv2=new Vector4(i*2,3,.83f,9);
            v.uv3=new Vector4(i*4,1,6,.95f);
            v.normal=new Vector3(0,.25f,-1);
            vertices.Add(v);
        }
        var positions=new List<Vector3>{Vector3.zero};
        var colors=new List<Color32>{Color.black};
        var uv=new List<Vector4>{Vector4.zero};var uv1=new List<Vector4>{Vector4.zero};
        var uv2=new List<Vector4>{Vector4.zero};var uv3=new List<Vector4>{Vector4.zero};
        var normals=new List<Vector3>{Vector3.zero};var tangent=new List<Vector4>{Vector4.zero};
        var indices=new List<int>{42};
        CanvasRenderer.SplitUIVertexStreams(vertices,positions,colors,uv,uv1,uv2,uv3,normals,tangent,indices);
        Check(indices.Count==6&&indices[5]==5&&positions.Count==6,"split replace");
        Check(colors[5].r==15&&colors[1].a==129&&positions[4].z==8,"attributes");
        Check(uv[2].y==.4f&&uv2[4].x==8&&uv3[5].x==20,"four channels");
        indices.Reverse();
        var rebuilt=new List<UIVertex>{UIVertex.simpleVert};
        CanvasRenderer.CreateUIVertexStream(rebuilt,positions,colors,uv,uv1,uv2,uv3,normals,tangent,indices);
        Check(rebuilt.Count==6&&rebuilt[0].position.x==6&&rebuilt[5].color.r==10,"index order");
        CanvasRenderer.AddUIVertexStream(rebuilt,positions,colors,uv,uv1,uv2,uv3,normals,tangent);
        Check(positions.Count==6&&colors[0].a==133&&uv3[0].x==20,"replace all");
        for(int i=0;i<rebuilt.Count;i++){
            var item=rebuilt[i];
            Add(item.position.x);Add(item.position.y);Add(item.position.z);
            Add(item.normal.y);Add(item.normal.z);Add(item.tangent.x);Add(item.tangent.w);
            Add(item.uv0.x);Add(item.uv0.w);Add(item.uv1.x);Add(item.uv2.z);Add(item.uv3.x);
            Add(item.color.r);Add(item.color.a);
        }
        CanvasRenderer.AddUIVertexStream(vertices,positions,colors,uv,uv1,normals,tangent);
        Check(positions.Count==6&&positions[0].x==1,"short replace");
        CanvasRenderer.SplitUIVertexStreams(vertices,positions,colors,uv,uv1,normals,tangent,indices);
        CanvasRenderer.CreateUIVertexStream(rebuilt,positions,colors,uv,uv1,normals,tangent,indices);
        Check(rebuilt.Count==6&&rebuilt[0].position.x==1&&indices[0]==0,"short split");
        // The short overload supplies UV0 and UV1. The long overload above
        // measures all four sets, including their Z and W components.
        Add(rebuilt[3].uv0.x);Add(rebuilt[3].uv1.y);
        var map=new Texture2D(2,2);
        renderer.SetSecondaryTextureCount(2);
        renderer.SetSecondaryTexture(1,"_DetailTex",map);
        Check(renderer.GetSecondaryTextureCount()==2&&renderer.GetSecondaryTexture(1)==map,"secondary map");
        Check(renderer.GetSecondaryTextureName(1)=="_DetailTex","secondary name");
        renderer.SetSecondaryTextureCount(1);
        Check(renderer.GetSecondaryTextureCount()==1,"shorten");
        var ui=Canvas.GetDefaultCanvasMaterial();
        Check(ui!=null&&ui==Graphic.defaultGraphicMaterial&&ui!=Canvas.GetETC1SupportedCanvasMaterial(),"material identity");
        Destroy(map);
    }
    void TestCanvas(Canvas board,RectMask2D mask,Mask stencil)
    {
        Check(board.isRootCanvas&&board.rootCanvas==board&&board.renderMode==RenderMode.WorldSpace,"root");
        var display=board.renderingDisplaySize;
        Check(display.x==320&&display.y==240,"display");
        board.scaleFactor=1.25f;
        board.referencePixelsPerUnit=120;
        board.planeDistance=1.5f;
        board.pixelPerfect=true;
        board.overridePixelPerfect=true;
        board.vertexColorAlwaysGammaSpace=true;
        board.additionalShaderChannels=AdditionalCanvasShaderChannels.TexCoord1|AdditionalCanvasShaderChannels.Normal;
        board.normalizedSortingGridSize=.15f;
        Check(board.vertexColorAlwaysGammaSpace&&board.overridePixelPerfect&&board.pixelPerfect,"pixel settings");
        Check((board.additionalShaderChannels&AdditionalCanvasShaderChannels.Normal)!=0,"additional channels");
        Check(board.scaleFactor==1.25f&&board.referencePixelsPerUnit==120,"scale settings");
        Check(board.planeDistance==1.5f&&board.targetDisplay==0,"plane settings");
        Add(board.scaleFactor);Add(board.referencePixelsPerUnit);Add(board.normalizedSortingGridSize);
        Read(display);
        var cam=new GameObject("Ray camera").AddComponent<Camera>();
        cam.enabled=false;
        cam.transform.SetParent(transform,false);
        board.worldCamera=cam;
        Check(board.worldCamera==cam,"event camera");
        Vector2 center=cam.WorldToScreenPoint(mask.transform.position);
        Vector2 beyond=cam.WorldToScreenPoint(mask.transform.TransformPoint(new Vector3(140,0,0)));
        Check(mask.IsRaycastLocationValid(center,cam)&&!mask.IsRaycastLocationValid(beyond,cam),"rect raycasts");
        Check(stencil.IsRaycastLocationValid(center,cam)&&!stencil.IsRaycastLocationValid(beyond,cam),"stencil raycasts");
        MaskUtilities.NotifyStencilStateChanged(stencil);
        var popup=Child(transform,"Transient",100,100).gameObject.AddComponent<Canvas>();
        var rt=popup.GetComponent<RectTransform>();
        popup.renderMode=RenderMode.ScreenSpaceOverlay;
        popup.scaleFactor=2;
        Canvas.ForceUpdateCanvases();
        Check(popup.renderMode==RenderMode.ScreenSpaceOverlay,"overlay");
        Check(Mathf.Abs(rt.rect.width*2-popup.pixelRect.width)<.01f&&Mathf.Abs(rt.rect.height*2-popup.pixelRect.height)<.01f,"screen dimensions");
        popup.renderMode=RenderMode.ScreenSpaceCamera;
        Check(popup.renderMode==RenderMode.ScreenSpaceOverlay,"no camera");
        popup.worldCamera=cam;
        Check(popup.renderMode==RenderMode.ScreenSpaceCamera,"camera");
        popup.renderMode=RenderMode.WorldSpace;
        Check(popup.renderMode==RenderMode.WorldSpace,"world");
        Destroy(popup.gameObject);
    }
    void Start()
    {
        try{Run();complete=true;}
        catch(Exception e){failure=e.Message;}
    }
    void Run()
    {
        var board=Child(transform,"Panel",320,240);
        board.position=new Vector3(0,0,1.2f);
        board.localScale=new Vector3(.001f,.001f,.001f);
        var canvas=board.gameObject.AddComponent<Canvas>();
        canvas.renderMode=RenderMode.WorldSpace;
        var panel=Child(board,"Outer",170,100);
        var outer=panel.gameObject.AddComponent<RectMask2D>();
        var slot=Child(panel,"Inner",150,90);
        var inner=slot.gameObject.AddComponent<RectMask2D>();
        var viewport=Child(slot,"Moving",40,20);
        var image=viewport.gameObject.AddComponent<Image>();
        var renderer=image.canvasRenderer;
        Check(outer.rectTransform==panel&&inner.rectTransform==slot,"rect identity");
        Check(image.maskable&&!image.isMaskingGraphic&&renderer!=null,"maskable");
        slot.anchoredPosition=new Vector2(24,-15);
        outer.padding=new Vector4(2,3,4,5);
        inner.padding=new Vector4(6,7,8,9);
        inner.softness=new Vector2Int(5,-3);
        Check(inner.softness.y==0&&inner.softness.x==5,"clamped softness");
        inner.softness=new Vector2Int(5,7);
        Check(MaskUtilities.GetRectMaskForClippable(image)==inner,"nearest parent");
        Check(MaskUtilities.GetRectMaskForClippable(slot.gameObject.AddComponent<Image>())==outer,"self exclusion");
        Check(MaskUtilities.IsDescendantOrSelf(panel,viewport)&&!MaskUtilities.IsDescendantOrSelf(slot,board),"ancestry");
        Check(MaskUtilities.IsDescendantOrSelf(slot,slot)&&!MaskUtilities.IsDescendantOrSelf(null,slot),"self");
        Check(MaskUtilities.FindRootSortOverrideCanvas(viewport)==board,"root canvas");
        var masks=new List<RectMask2D>();
        var blank=Clipping.FindCullAndClipWorldRect(masks,out bool valid);
        Check(!valid&&blank==Rect.zero,"empty clip");
        MaskUtilities.GetRectMasksForClip(inner,masks);
        Check(masks.Count==2&&masks[0]==outer&&masks[1]==inner,"ordered clips");
        var area=Clipping.FindCullAndClipWorldRect(masks,out valid);
        Check(valid,"clip intersection");
        Read(outer.canvasRect);Read(inner.canvasRect);Read(area);
        image.onCullStateChanged.AddListener(OnState);
        viewport.anchoredPosition=new Vector2(150,0);
        Canvas.ForceUpdateCanvases();
        Check(renderer.cull&&entered==1&&exited==0,"initial cull");
        Check(renderer.hasRectClipping,"enabled");
        Check(renderer.GetMesh()==null||renderer.GetMesh().vertexCount==0,"deferred submission");
        Read(renderer.clippingSoftness);
        for(int i=0;i<16;i++){
            viewport.anchoredPosition=new Vector2(-150+i*20,0);
            Canvas.ForceUpdateCanvases();
            Add(renderer.cull?1:0);
            Add(renderer.hasRectClipping?1:0);
            Add(renderer.GetMesh()==null?0:renderer.GetMesh().vertexCount);
            Add(entered);Add(exited);
        }
        Check(entered==2&&exited==1,"cull transitions");
        Check(renderer.GetMesh()!=null&&renderer.GetMesh().vertexCount==4,"retained upload");
        image.maskable=false;
        Canvas.ForceUpdateCanvases();
        Check(renderer.cull&&renderer.hasRectClipping,"membership before explicit recompute");
        image.RecalculateClipping();
        Canvas.ForceUpdateCanvases();
        Check(!renderer.cull&&!renderer.hasRectClipping,"opt out");
        image.maskable=true;
        image.RecalculateClipping();
        inner.PerformClipping();
        Canvas.ForceUpdateCanvases();
        Check(renderer.cull&&renderer.hasRectClipping,"opt in");
        viewport.anchoredPosition=Vector2.zero;
        inner.enabled=false;
        Canvas.ForceUpdateCanvases();
        Check(!renderer.cull&&MaskUtilities.GetRectMaskForClippable(image)==outer,"fallback");
        Read(renderer.clippingSoftness);
        inner.enabled=true;
        inner.UpdateClipSoftness();
        Canvas.ForceUpdateCanvases();
        Check(!renderer.cull&&renderer.hasRectClipping,"re-enable");
        Read(renderer.clippingSoftness);
        viewport.SetParent(board,false);
        Canvas.ForceUpdateCanvases();
        Check(!renderer.hasRectClipping&&!renderer.cull,"unparented");
        var other=new Rect(-30,-20,60,40);
        image.SetClipRect(other,true);
        image.SetClipSoftness(new Vector2(3,4));
        Check(renderer.hasRectClipping,"manual");
        Read(renderer.clippingSoftness);
        image.Cull(other,true);
        Check(!renderer.cull,"overlap");
        image.Cull(other,false);
        Check(renderer.cull,"invalid");
        int events=entered+exited;
        image.Cull(other,false);
        Check(entered+exited==events,"one event");
        renderer.cull=false;
        Check(entered+exited==events,"renderer state only");
        renderer.DisableRectClipping();
        Check(!renderer.hasRectClipping,"disable");
        renderer.EnableRectClipping(other);
        renderer.clippingSoftness=new Vector2(1,2);
        Read(renderer.clippingSoftness);
        image.SetClipRect(other,false);
        Check(!renderer.hasRectClipping,"reset clip");
        inner.AddClippable(image);
        inner.PerformClipping();
        Check(renderer.hasRectClipping,"added");
        inner.RemoveClippable(image);
        Check(!renderer.hasRectClipping,"removed");
        viewport.SetParent(slot,false);
        slot.anchoredPosition=new Vector2(300,10);
        MaskUtilities.Notify2DMaskStateChanged(inner);
        ClipperRegistry.instance.Cull();
        Read(Clipping.FindCullAndClipWorldRect(masks,out valid));
        Check(!valid&&renderer.cull,"non-overlapping parents");
        slot.anchoredPosition=Vector2.zero;
        var nested=slot.gameObject.AddComponent<Canvas>();
        nested.overrideSorting=true;
        MaskUtilities.GetRectMasksForClip(inner,masks);
        Check(masks.Count==1&&masks[0]==inner&&MaskUtilities.FindRootSortOverrideCanvas(viewport)==slot,"sort boundary");
        nested.overrideSorting=false;
        MaskUtilities.Notify2DMaskStateChanged(inner);
        image.onCullStateChanged.RemoveListener(OnState);
        var stencil=Child(board,"Stencil",110,80);
        var background=stencil.gameObject.AddComponent<Image>();
        var mask=stencil.gameObject.AddComponent<Mask>();
        mask.showMaskGraphic=false;
        viewport.SetParent(stencil,false);
        Check(mask.MaskEnabled()&&!mask.showMaskGraphic&&mask.rectTransform==stencil&&mask.graphic==background,"stencil");
        Check(background.isMaskingGraphic&&MaskUtilities.GetStencilDepth(viewport,board)==1,"depth");
        MaskUtilities.NotifyStencilStateChanged(mask);
        mask.enabled=false;
        Check(!mask.MaskEnabled()&&MaskUtilities.GetStencilDepth(viewport,board)==0,"stencil off");
        mask.enabled=true;
        viewport.SetParent(slot,false);
        Canvas.ForceUpdateCanvases();
        Check(!renderer.cull&&renderer.hasRectClipping,"visible again");
        Add(entered);Add(exited);
        TestMembers(inner);
        TestStreams(renderer);
        TestCanvas(canvas,inner,mask);
        viewport.anchoredPosition=new Vector2(62,0);
        Canvas.ForceUpdateCanvases();
        Check(!renderer.cull&&renderer.hasRectClipping,"partial");
        Read(renderer.clippingSoftness);
    }
}
