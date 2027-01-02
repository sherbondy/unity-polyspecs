using UnityEngine;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class CalicoTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[12];
    public float[] samples = new float[3072];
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

    // Real XR surface. Neither the material nor its shader source is edited.
    public Camera eye;
    public MeshFilter patch;
    public MeshRenderer plate;
    RenderTexture film;
    Texture2D tile, readback;
    MaterialPropertyBlock block;
    Material coating;
    Mesh geometry;
    bool sawRed, sawGreen, sawHidden, sawRestored;
    void Start()
    {
        film = new RenderTexture(64, 64, 24, RenderTextureFormat.ARGB32, RenderTextureReadWrite.Linear);
        film.antiAliasing = 1;
        film.Create();
        readback = new Texture2D(64,64,TextureFormat.RGBA32,false,true);
        eye.targetTexture = film;
        eye.aspect = 1;
        coating = plate.material;
        geometry = patch.mesh;
        block = new MaterialPropertyBlock();
        geometry.vertices = new[]{new Vector3(-1,-1,0),new Vector3(-1,1,0),new Vector3(1,1,0),new Vector3(1,-1,0)};
        geometry.uv = new[]{Vector2.zero, Vector2.up, Vector2.one, Vector2.right};
        geometry.triangles = new[]{0,1,2,0,2,3};
        geometry.RecalculateBounds();
        tile = new Texture2D(2,2,TextureFormat.RGBA32,false,true);
        tile.filterMode = FilterMode.Point;
        tile.wrapMode = TextureWrapMode.Repeat;
        tile.SetPixels(new[]{Color.red, Color.green, Color.blue, Color.white});
        tile.Apply(false);
        coating.SetTexture("_MainTex",tile);
        coating.SetColor("_TexTintColor", Color.white);
        coating.SetColor("_PlaneColor", Color.black);
        coating.SetFloat("_ShortestUVMapping", 2f);
    }

    void SetShape(float left, float right)
    {
        var uv = new System.Collections.Generic.List<Vector3> {
            new Vector3(left,0,0), new Vector3(left,0,0), new Vector3(right,0,0), new Vector3(right,0,0)
        };
        geometry.SetUVs(1,uv);
    }
    void Render()
    {
        switch(stage)
        {
            case 0: SetShape(1,1); break;
            case 1: coating.SetTextureOffset("_MainTex",new Vector2(.5f,0)); break;
            case 2: coating.SetTextureScale("_MainTex",new Vector2(1,-1)); break;
            case 3: SetShape(2,2); break;
            case 4: SetShape(1,2); break;
            case 5: block.SetFloat("_ShortestUVMapping",4f); plate.SetPropertyBlock(block); break;
            case 6: block.SetVector("_MainTex_ST",new Vector4(1,1,0,0)); plate.SetPropertyBlock(block); break;
            case 7: block.SetColor("_TexTintColor",Color.red); plate.SetPropertyBlock(block); break;
            case 8: plate.SetPropertyBlock(null); break;
            case 9: SetShape(1,1); coating.SetTextureScale("_MainTex",Vector2.one); break;
            case 10: coating.SetTextureOffset("_MainTex",Vector2.zero); plate.transform.localScale = new Vector3(.5f,1,1); break;
            case 11: plate.transform.localScale = Vector3.one; break;
        }
        eye.Render();
    }
    void LateUpdate()
    {
        if (complete) return;
        Render();
        var last=RenderTexture.active;
        RenderTexture.active=film;
        readback.ReadPixels(new Rect(0,0,64,64),0,0,false);
        RenderTexture.active=last;
        var pixels=readback.GetPixels32();
        int bright=0, red=0, green=0;
        for(int y=8;y<64;y+=16)
        for(int x=8;x<64;x+=16)
        {
            var c=pixels[y*64+x];
            Note(c.r); Note(c.g); Note(c.b);
            if(c.r+c.g+c.b>50) bright++;
            if(c.r>200&&c.g<20&&c.b<20) red++;
            if(c.g>200&&c.r<20&&c.b<20) green++;
        }
        Note(coating.GetFloat("_ShortestUVMapping"));
        Note(coating.GetTextureOffset("_MainTex"));
        Note(coating.GetTextureScale("_MainTex"));
        Note(plate.HasPropertyBlock());
        Note(geometry.uv2[0]); Note(geometry.uv2[3]);
        if(stage==0) { sawRed=red==4; sawGreen=green==4; }
        if(stage==3) sawHidden=bright==0;
        if(stage==11) sawRestored=bright==16;
        End();
        if(stage < sections.Length)return;
        Check(sawRed&&sawGreen,"Visible two-tone texture");
        Check(sawHidden&&sawRestored,"Secondary UV fade and restoration");
        complete=true;
    }
    void OnDestroy()
    {
        if(eye)eye.targetTexture=null;
        if (film) { film.Release(); Destroy(film); }
        if (geometry)Destroy(geometry);
        if (tile)Destroy(tile);
        if (readback)Destroy(readback);
        if (coating)Destroy(coating);
    }
}
