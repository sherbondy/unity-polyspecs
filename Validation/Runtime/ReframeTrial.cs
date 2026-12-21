using System;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Experimental.Rendering;

// One effect owns a local camera history while another uses a fixed texture.
// Probe both sides of viewport changes, including an odd size and reset.
public sealed class ReframeTrial : HallTrial
{
    RTHandleSystem pool;
    RTHandle half,tiles,full,external;
    RenderTexture last,small;
    Texture2D atlas;
    int frame;
    static Vector2Int Group(Vector2Int size){
        return new Vector2Int((size.x+3)/4,(size.y+3)/4);
    }
    static Vector2 Scale => new Vector2(.5f,.25f);
    void Record(Vector2Int p){Add(p.x);Add(p.y);}
    void Record(RTHandleProperties p){
        Record(p.currentViewportSize);Record(p.currentRenderTargetSize);
        Record(p.previousViewportSize);Record(p.previousRenderTargetSize);Add(p.rtHandleScale);
    }
    void Record(RTHandle h){
        Add(h.useScaling);Add(h.scaleFactor);Record(h.referenceSize);Record(h.GetScaledSize());
        Record(h.GetScaledSize(new Vector2Int(37,34)));
        Add(h.rt.width);Add(h.rt.height);Add(h.isMSAAEnabled);
        Check(h.rt.IsCreated());
        Record(h.rtHandleProperties);
    }
#if UNITY_EDITOR
    public override void Prepare(string assets,Camera camera){}
#endif
    void Open(){
        pool=new RTHandleSystem();
        pool.Initialize(31,25);
        var setup=new RTHandleAllocInfo("History");
        setup.format=GraphicsFormat.R8G8B8A8_UNorm;
        setup.filterMode=FilterMode.Bilinear;
        setup.wrapModeU=setup.wrapModeV=setup.wrapModeW=TextureWrapMode.Clamp;
        half=pool.Alloc(Scale,setup);
        tiles=pool.Alloc(Group,setup);
        full=pool.Alloc(13,17,setup);
        Check(half.name=="History"&&tiles.name=="History"&&full.name=="History");
        Check(half.useScaling&&tiles.useScaling&&!full.useScaling);
        Check(half.rt.filterMode==FilterMode.Bilinear&&tiles.rt.wrapMode==TextureWrapMode.Clamp);
        last=half.rt;small=tiles.rt;
        atlas=new Texture2D(8,8,TextureFormat.RGBA32,false);
        external=pool.Alloc((Texture)atlas);
        Check(external.externalTexture==atlas&&external.rt==null&&(Texture)external==atlas);
        Check(half.externalTexture==null&&half.rt==(RenderTexture)half);
        Record(external.referenceSize);
    }
    void Step(){
        if(frame==0)Open();
        if(frame==1)pool.SetReferenceSize(22,14);
        if(frame==2)pool.SetReferenceSize(45,26);
        if(frame==3)pool.SetReferenceSize(41,13);
        if(frame==4){
            var custom=half.rtHandleProperties;
            custom.currentViewportSize=new Vector2Int(44,10);
            custom.rtHandleScale=new Vector4(.5f,.25f,.8f,.7f);
            half.SetCustomHandleProperties(custom);
            pool.SetReferenceSize(48,31);
        }
        if(frame==5){
            half.ClearCustomHandleProperties();
            pool.ResetReferenceSize(19,15);
        }
        if(frame==6)pool.SetReferenceSize(39,17);
        if(frame==7)pool.SetReferenceSize(11,7,true);
        Add(pool.GetMaxWidth());Add(pool.GetMaxHeight());
        Record(pool.CalculateDimensions(Scale));Record(pool.CalculateDimensions(Group));
        Record(pool.rtHandleProperties);
        Record(half);Record(tiles);Record(full);
        Check(last==half.rt&&small==tiles.rt);
        Check(full.rt.width==13&&full.rt.height==17);
        Check(half.rt.width==pool.CalculateDimensions(Scale).x);
        Check(tiles.rt.height==pool.CalculateDimensions(Group).y);
    }
    void Close(){
        if(pool==null)return;
        external.Release();
        Check(atlas!=null);
        pool.Release(tiles);
        full.Release();
        pool.Dispose();
        Check(tiles.rt==null&&full.rt==null&&half.rt==null);
        pool=null;
        Destroy(atlas);
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            Step();
            if(++frame==8){Close();Finish();}
            else Mark();
        }catch(Exception ex){Fail(ex);}
    }
    void OnDestroy(){Close();}
}
