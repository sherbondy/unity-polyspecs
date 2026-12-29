using System;
using UnityEngine;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class LacesTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[21];
    public float[] samples = new float[7000];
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

    public Camera eye;
    public LineRenderer ink;
    public TrailRenderer tail;
    public Material red,green,lit,stripes;
    RenderTexture surface;
    Mesh baked;
    Texture2D image;
    int tick;
    bool pending;

    void Awake()
    {
        surface=new RenderTexture(96,96,24,RenderTextureFormat.ARGB32);
        eye.targetTexture=surface;
        image=new Texture2D(96,96,TextureFormat.RGBA32,false);
        baked=new Mesh();
    }

    void Render()
    {
        switch(stage)
        {
            case 0:
                tail.Clear();
                tail.AddPositions(new[]{new Vector3(-2,-1,0),new Vector3(-1,-1,0),new Vector3(.5f,-1,0)});
                Check(ink.sharedMaterials.Length==2&&tail.sharedMaterials.Length==2,"Initial layers");
                break;
            case 1:
                ink.sharedMaterials=new[]{green,red};
                tail.sharedMaterials=new[]{red,green};
                tail.SetPosition(1,new Vector3(-1.5f,-1,0));
                break;
            case 2:
                ink.sharedMaterials=new[]{red,green,red};
                tail.AddPosition(new Vector3(1,-1,0));
                tail.textureScale=new Vector2(2,.5f);
                break;
            case 3:
                ink.sharedMaterials=new[]{green};
                tail.sharedMaterials=new[]{red};
                tail.textureMode=LineTextureMode.Tile;
                break;
            case 4:
                ink.sharedMaterial=lit;
                ink.SetPosition(1,new Vector3(0,1.375f,0));
                ink.numCornerVertices=3;
                ink.numCapVertices=2;
                tail.generateLightingData=true;
                tail.textureMode=LineTextureMode.Static;
                break;
            case 5:
                ink.sharedMaterials=new[]{green,red};
                var data=new MaterialPropertyBlock();
                data.SetColor("_Color",Color.blue);
                ink.SetPropertyBlock(data,1);
                ink.textureMode=LineTextureMode.RepeatPerSegment;
                tail.textureMode=LineTextureMode.Stretch;
                break;
            case 6:
                ink.SetPropertyBlock(null,1);
                ink.textureMode=LineTextureMode.Tile;
                ink.alignment=LineAlignment.TransformZ;
                ink.textureScale=new Vector2(.5f,.5f);
                tail.textureMode=LineTextureMode.DistributePerSegment;
                break;
            case 7:
                ink.generateLightingData=false;
                ink.textureMode=LineTextureMode.Static;
                tail.Clear();
                break;
            case 8:
                tail.sharedMaterials=new[]{stripes};
                tail.textureScale=new Vector2(.31f,1);
                tail.generateLightingData=false;
                tail.textureMode=LineTextureMode.Static;
                tail.AddPositions(new[]{new Vector3(-2,-1,0),new Vector3(-1,-1,0),new Vector3(.5f,-1,0)});
                ink.SetPosition(1,new Vector3(.2f,1.5f,.5f));
                ink.generateLightingData=true;
                break;
            case 9:
                tail.SetPosition(1,new Vector3(-.25f,-1,0));
                ink.alignment=LineAlignment.View;
                break;
            case 10:
                tail.transform.position=new Vector3(2.5f,-1,0);
                tail.AddPosition(new Vector3(1,-1,0));
                ink.numCornerVertices=0;
                ink.numCapVertices=0;
                break;
            case 11:
                tail.textureMode=LineTextureMode.Tile;
                break;
            case 12:
                tail.textureMode=LineTextureMode.Static;
                ink.SetPosition(1,new Vector3(0,1.375f,0));
                ink.sharedMaterials=new[]{red,green};
                break;
            case 13:
                tail.sharedMaterials=new[]{green,red};
                red.renderQueue=2010;
                break;
            case 14:
                green.renderQueue=2020;
                break;
            case 15:
                red.renderQueue=green.renderQueue=3000;
                break;
            case 16:
                ink.sharedMaterials=new[]{green,red};
                tail.sharedMaterials=new[]{red,green};
                break;
            case 17:
                red.renderQueue=green.renderQueue=-1;
                red.color=Color.green; green.color=Color.red;
                break;
            case 18:
                ink.sharedMaterials=new[]{lit};
                ink.SetPosition(1,new Vector3(-.25f,1.125f,-.2f));
                ink.textureScale=new Vector2(-1,1);
                eye.nearClipPlane=.5f;
                tail.sharedMaterials=new[]{stripes};
                tail.SetPosition(1,new Vector3(-.25f,-1.25f,0));
                break;
            case 19:
                ink.alignment=LineAlignment.TransformZ;
                ink.startWidth=ink.endWidth=.35f;
                tail.SetPosition(1,new Vector3(-.25f,-1,0));
                ink.numCornerVertices=0;
                ink.numCapVertices=2;
                break;
            case 20:
                ink.numCapVertices=0;
                ink.alignment=LineAlignment.View;
                ink.transform.localScale=new Vector3(.8f,1.125f,.5f);
                tail.transform.position=new Vector3(2,-1,0);
                break;
        }
        Describe(ink); Describe(tail);
        ink.BakeMesh(baked,eye,false);
        ReadStrip();
        if(tail.positionCount>1){
            tail.BakeMesh(baked,eye,false);
            ReadStrip();
        }
        eye.Render();
    }

    void Describe(Renderer strip)
    {
        var paints=strip.sharedMaterials;
        Note(paints.Length);
        foreach(var m in paints){ Note(m==green); Note(m==red); Note(m==lit); }
    }

    void ReadStrip()
    {
        Note(baked.vertexCount);
        var uv=baked.uv;
        var normals=baked.normals;
        var tangent=baked.tangents;
        Note(uv.Length); Note(normals.Length); Note(tangent.Length);
        Check(baked.vertexCount>0&&uv.Length==baked.vertexCount,"Strip topology");
        foreach(var p in uv)Note(p);
        if (stage>=4&&stage<=10||stage>=18)
            foreach(var axis in tangent) {
                Note(axis.x); Note(axis.y); Note(axis.z); Note(axis.w);
            }
        if(normals.Length>0)Note(normals[0]);
        if(tangent.Length>0){
            var t=tangent[0];
            Note(t.x); Note(t.y); Note(t.z); Note(t.w);
        }
    }

    void Inspect()
    {
        var previous=RenderTexture.active;
        RenderTexture.active=surface;
        image.ReadPixels(new Rect(0,0,96,96),0,0,false);
        RenderTexture.active=previous;
        var pixels=image.GetPixels32();
        if(stage>=8&&stage<=12||stage>=18)
            for(int x=17;x<80;x+=2) {
                var pixel=pixels[32*96+x];
                Note(pixel.r>128); Note(pixel.g>128); Note(pixel.b>128);
            }
        int hits=0;
        foreach(int y in new[]{12,32,48,64,70,84})
        foreach(int x in new[]{8,27,48,69,87}){
            var c=pixels[y*96+x];
            Note(c.r>64); Note(c.g>64); Note(c.b>64);
            if(c.r+c.g+c.b>0)hits++;
        }
        Check(hits>0&&hits<15,"Visible strips over clear pixels");
        End();
    }

    void Update()
    {
        if(complete||++tick<4)return;
        tick=0;
        if(pending)
        {
            Inspect();
            if(stage==sections.Length){complete=true;return;}
        }
        Render();
        pending=true;
    }
}
