using System;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.Rendering.RenderGraphModule;
#if UNITY_EDITOR
using UnityEditor;
#endif

// Two original effects sample game-owned color targets. Check actual pixels
// before another camera can change state and compare matrix publication.
public sealed class FolioTrial : HallTrial
{
    public Camera lens;
    public Material tone,blur,contrast;
    Texture2D pixels,readback;
    RenderTexture mosaic,panel;
    CommandBuffer cmds;
    MaterialPropertyBlock props;
    const int W=8,H=4;
    const string LightName="FOLIO_LIGHT";
#if UNITY_EDITOR
    static Material Pass(string folder,string name,string[] source){
        string file=folder+"/"+name;
        System.IO.File.WriteAllLines(file+".shader",source);
        AssetDatabase.ImportAsset(file+".shader",ImportAssetOptions.ForceSynchronousImport);
        var shader=AssetDatabase.LoadAssetAtPath<Shader>(file+".shader");
        if(!shader||!shader.isSupported||ShaderUtil.ShaderHasError(shader))
            throw new InvalidOperationException("Cannot compile "+name);
        var mat=new Material(shader);
        AssetDatabase.CreateAsset(mat,file+".mat");
        return mat;
    }
    public override void Prepare(string assets,Camera camera){
        lens=camera;
        tone=Pass(assets,"Folio",new[]{
            "Shader \"Hidden/Hall/Folio\" {",
            "SubShader {",
            "   Tags { \"RenderPipeline\" = \"UniversalPipeline\" }",
            "   Cull Off ZWrite Off ZTest Always",
            "   Pass {",
            "       HLSLPROGRAM",
            "       #pragma vertex Vert",
            "       #pragma fragment Activate",
            "       #include \"Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl\"",
            "       TEXTURE2D(_BlitTexture);",
            "       struct Point { float4 pos:SV_POSITION; float2 uv:TEXCOORD0; };",
            "       Point Vert(uint id:SV_VertexID) {",
            "           Point o;",
            "           o.pos=GetFullScreenTriangleVertexPosition(id);",
            "           o.uv=GetFullScreenTriangleTexCoord(id);",
            "           return o;",
            "       }",
            "       float4 Activate(Point i):SV_TARGET {",
            "           float4 col=SAMPLE_TEXTURE2D(_BlitTexture,sampler_LinearClamp,i.uv);",
            "           return float4(1.0-col.b,col.g,col.r*col.r,col.a);",
            "       }",
            "       ENDHLSL",
            "   }",
            "}",
            "}"
        });
        contrast=Pass(assets,"Print",new[]{
            "Shader \"Hidden/Hall/Print\" {",
            "Properties { _MainTex(\"Color\",2D)=\"white\"{} _Strength(\"Strength\",Range(0,1))=0.25 }",
            "SubShader {",
            "   Cull Off ZWrite Off ZTest Always",
            "   Pass {",
            "       CGPROGRAM",
            "       #pragma vertex vert_img",
            "       #pragma fragment Grade",
            "       #include \"UnityCG.cginc\"",
            "       sampler2D _MainTex;",
            "       float _Strength;",
            "       float4 Grade(v2f_img input):SV_TARGET {",
            "           float4 s=tex2D(_MainTex,input.uv);",
            "           return float4(lerp(s.rgb,s.rgb*s.gbr,_Strength),s.a);",
            "       }",
            "       ENDCG",
            "   }",
            "}",
            "}"
        });
        blur=Pass(assets,"Seam",new[]{
            "Shader \"Hidden/Hall/Seam\" {",
            "Properties { _MainTex(\"Color\",2D)=\"white\"{} }",
            "SubShader {",
            "   Cull Off ZWrite Off ZTest Always",
            "   Pass {",
            "       CGPROGRAM",
            "       #pragma vertex vert_img",
            "       #pragma fragment Downsample",
            "       #include \"UnityCG.cginc\"",
            "       sampler2D _MainTex;",
            "       float4 _MainTex_TexelSize;",
            "       float4 Downsample(v2f_img input):SV_TARGET {",
            "           float2 dx=float2(_MainTex_TexelSize.x,0);",
            "           return 0.5*tex2D(_MainTex,input.uv)+0.25*tex2D(_MainTex,input.uv-dx)+0.25*tex2D(_MainTex,input.uv+dx);",
            "       }",
            "       ENDCG",
            "   }",
            "}",
            "}"
        });
    }
#endif
    static Vector2Int Small(Vector2Int p)=>new Vector2Int(p.x/3+2,p.y/2+1);
    static RenderTexture Surface(){
        var t=new RenderTexture(W,H,0,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear);
        t.filterMode=FilterMode.Bilinear;t.wrapMode=TextureWrapMode.Clamp;
        t.Create();return t;
    }
    void Snapshot(){
        foreach(string key in new[]{"unity_MatrixV","glstate_matrix_projection","unity_MatrixVP",
            "unity_MatrixInvV","unity_MatrixInvP","unity_MatrixInvVP"}){
            var m=Shader.GetGlobalMatrix(key);
            Add(m.GetColumn(0));Add(m.GetColumn(2));Add(m.GetColumn(3));
        }
    }
    void Matrices(){
        Snapshot();
        cmds.BeginSample("ProjectionRestore");
        cmds.EndSample("ProjectionRestore");
        Graphics.ExecuteCommandBuffer(cmds);cmds.Clear();
        Snapshot();
        var v=Matrix4x4.Translate(new Vector3(4,8,-2));
        var p=Matrix4x4.Scale(new Vector3(.25f,.5f,2));
        Shader.SetGlobalMatrix("unity_MatrixV",p);
        Shader.SetGlobalMatrix("glstate_matrix_projection",v);
        Shader.SetGlobalMatrix("_PrivateProjection",v);
        Snapshot();
        RenderingUtils.SetViewAndProjectionMatrices(cmds,v,p,true);
        CoreUtils.SetKeyword(cmds,LightName,true);
        Graphics.ExecuteCommandBuffer(cmds);cmds.Clear();
        Check(Shader.IsKeywordEnabled(LightName));
        Snapshot();
        CoreUtils.SetKeyword(cmds,LightName,false);
        Graphics.ExecuteCommandBuffer(cmds);cmds.Clear();
        Check(!Shader.IsKeywordEnabled(LightName));
        Snapshot();
        Check(Shader.GetGlobalMatrix("_PrivateProjection")==v);
    }
    void Open(){
        Check(lens.TryGetCullingParameters(out var options));
        Add((int)options.cullingOptions);
        options.cullingOptions&=~CullingOptions.OcclusionCull;
        Add((int)options.cullingOptions);
        options.cullingOptions=CullingOptions.NeedsLighting|CullingOptions.ShadowCasters;
        Check(options.cullingOptions== (CullingOptions.NeedsLighting|CullingOptions.ShadowCasters));
        var scaled=new TextureDesc(Small,false,true);
        Check(scaled.sizeMode==TextureSizeMode.Functor);
        var d=scaled.CalculateFinalDimensions();
        var size=RTHandles.CalculateDimensions(Small);
        Check(d.x==size.x&&d.y==size.y);
        pixels=new Texture2D(W,H,TextureFormat.RGBA32,false,true);
        pixels.filterMode=FilterMode.Bilinear;pixels.wrapMode=TextureWrapMode.Clamp;
        for(int y=0;y<H;y++)for(int x=0;x<W;x++)
            pixels.SetPixel(x,y,new Color(x<4?0:1,y%2,((x+y)%3==0)?1:0,1));
        pixels.Apply();
        readback=new Texture2D(W,H,TextureFormat.RGBA32,false,true);
        mosaic=Surface();panel=Surface();
        cmds=new CommandBuffer();props=new MaterialPropertyBlock();
        Matrices();
    }
    void Capture(RenderTexture t){
        var active=RenderTexture.active;
        RenderTexture.active=t;
        readback.ReadPixels(new Rect(0,0,W,H),0,0,false);
        RenderTexture.active=active;
        for(int y=0;y<H;y++)for(int x=0;x<W;x++)Add(readback.GetPixel(x,y));
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            var old=RenderTexture.active;
            if(phase==0){
                Open();
                Graphics.Blit(pixels,mosaic);
                Capture(mosaic);
            }else if(phase==1){
                props.SetTexture("_BlitTexture",mosaic);
                CoreUtils.DrawFullScreen(cmds,tone,(RenderTargetIdentifier)panel,props,0);
                props.Clear();
                Graphics.ExecuteCommandBuffer(cmds);cmds.Clear();
                Capture(panel);
            }else if(phase==2){
                cmds.SetRenderTarget(mosaic);
                cmds.SetGlobalTexture("_BlitTexture",panel);
                cmds.DrawProcedural(Matrix4x4.identity,tone,0,MeshTopology.Triangles,3);
                Graphics.ExecuteCommandBuffer(cmds);cmds.Clear();
                Capture(mosaic);
            }else if(phase==3){
                Graphics.Blit(mosaic,panel,blur,0);
                Capture(panel);
            }else if(phase==4){
                cmds.Blit(panel,mosaic,blur,0);
                Graphics.ExecuteCommandBuffer(cmds);cmds.Clear();
                Capture(mosaic);
            }else if(phase==5){
                for(int y=0;y<H;y++)for(int x=0;x<W;x++){
                    int n=x+W*y;
                    pixels.SetPixel(x,y,new Color(((n*43+73)%256)/255f,((n*17+21)%256)/255f,
                        (n*n%256)/255f,((n*7+101)%256)/255f));
                }
                pixels.Apply();
                Graphics.Blit(pixels,panel);
                Capture(panel);
            }else if(phase==6){
                Graphics.Blit(panel,mosaic,blur,0);
                Capture(mosaic);
            }else if(phase==7){
                Graphics.Blit(mosaic,panel,blur,0);
                Capture(panel);
            }else if(phase==8){
                Graphics.Blit(panel,mosaic,contrast);
                Capture(mosaic);
            }else if(phase==9){
                contrast.SetFloat("_Strength",.75f);
                cmds.Blit(mosaic,panel,contrast);
                Graphics.ExecuteCommandBuffer(cmds);cmds.Clear();
                Capture(panel);
            }else{
                cmds.Dispose();Destroy(pixels);Destroy(readback);
                panel.Release();mosaic.Release();Destroy(panel);Destroy(mosaic);
                Finish();return;
            }
            RenderTexture.active=old;
            Mark();
        }catch(Exception e){Fail(e);}
    }
}
