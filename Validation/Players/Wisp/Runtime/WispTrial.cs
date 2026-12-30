using System;
using UnityEngine;
using UnityEngine.UIElements;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class WispTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[15];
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

    public UIDocument board;
    public RenderTexture surface;
    public Material effect;
    public StyleSheet theme;
    Material local;
    VisualElement plate;
    Texture2D image;
    int wait,draws;
    bool completeChannels;
    void Start()
    {
        var root=board.rootVisualElement;
        plate=new VisualElement();
        plate.style.position=Position.Absolute;
        plate.style.left=14;
        plate.style.top=8;
        plate.style.width=100;
        plate.style.height=64;
        root.Add(plate);
        plate.panel.extraVertexChannels |= ExtraVertexChannels.TexCoord1|ExtraVertexChannels.TexCoord2|ExtraVertexChannels.TexCoord3;
        plate.generateVisualContent+=Render;
        plate.AddMeshModifier(Motion);
        image=new Texture2D(128,80,TextureFormat.RGBA32,false);
    }
    void Render(MeshGenerationContext context)
    {
        var batch=context.Allocate(4,6);
        for(int i=0;i<4;i++){
            int u=i>=2?1:0,v=i==1||i==2?1:0;
            batch.SetNextVertex(new Vertex{
                position=new Vector3(38+24*u,26+12*v,Vertex.nearZ),
                tint=new Color32(255,255,255,255),uv=new Vector2(u,1-v)
            });
        }
        foreach(ushort i in new ushort[]{0,2,1,2,0,3})batch.SetNextIndex(i);
    }
    void Motion(MeshModificationContext context)
    {
        foreach(var draw in context.draws){
            var a=draw.GetUv1(true);
            var b=draw.GetUv2(true);
            var c=draw.GetUv3(true);
            completeChannels=a.Length==4&&b.Length==4&&c.Length==4;
            draws++;
            for(int i=0;i<a.Length;i++){
                a[i]=new Vector4(.5f,.5f,.25f,0);
                b[i]=new Vector4(0,0,Mathf.PI/2,stage==0?0:3);
                c[i]=new Vector4(100,64,stage==5?1:0,stage==5?1:0);
            }
        }
    }
    void Change()
    {
        Shader.SetGlobalFloat("_BagelTime",stage==0||stage==1?0:stage-1);
        if(stage==0)plate.style.unityMaterial=new StyleMaterialDefinition(effect);
        if(stage==1||stage==5||stage==6)plate.MarkDirtyRepaint();
        if(stage==7)plate.style.unityMaterial=StyleKeyword.None;
        if(stage>=8){
            Shader.SetGlobalFloat("_BagelTime",stage==10?1:0);
            if(stage==8){
                local=new Material(effect);
                plate.style.unityMaterial=new StyleMaterialDefinition(local);
            }
            if(stage==9)local.SetFloat("_BagelTime",1);
            if(stage==10)local.SetFloat("_BagelTime",2);
            if(stage==11){
                plate.style.unityMaterial=StyleKeyword.Null;
                plate.AddToClassList("spark");
                board.rootVisualElement.styleSheets.Add(theme);
            }
            if(stage==12)plate.RemoveFromClassList("spark");
            if(stage==13)plate.AddToClassList("spark");
            if(stage==14)board.rootVisualElement.styleSheets.Remove(theme);
        }
    }
    void Measure()
    {
        var prior=RenderTexture.active;
        RenderTexture.active=surface;
        image.ReadPixels(new Rect(0,0,128,80),0,0,false);
        RenderTexture.active=prior;
        var pixels=image.GetPixels32();
        Check(draws>0&&completeChannels,"Mesh modifier and all three UV groups");
        if(stage==0||stage==7)Check(pixels[39*128+66].a>245,"Visible control");
        if(stage>=11){
            var active=plate.resolvedStyle.unityMaterial.material;
            Check((stage==11||stage==13)?active==effect:active==null,"Style selector and shared asset identity");
            Note(active==effect);Note(plate.style.unityMaterial.keyword==StyleKeyword.Null);
        }
        Note(plate.layout);
        foreach(int y in new[]{3,12,24,32,40,48,56,64,72})
        foreach(int x in new[]{12,34,58,66,72,93,115}){
            var c=pixels[(79-y)*128+x];
            Note(c.r);Note(c.g);Note(c.b);Note(c.a);
        }
        End();
    }
    void Update()
    {
        if(complete)return;
        if(wait==0){Change();wait=4;return;}
        if(--wait!=0)return;
        Measure();
        complete=stage==sections.Length;
        if(complete)Shader.SetGlobalFloat("_BagelTime",0);
    }
}
