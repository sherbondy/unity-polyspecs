using System;
using System.Collections.Generic;
using UnityEngine;
#if UNITY_EDITOR
using UnityEditor;
#endif

// Two teams share one jersey mesh and the same pair of source materials.
// A damage flash affects both slots unless a team badge has its own block.
// Check four different pixels and read back the property blocks at each step.
public sealed class DyesTrial : HallTrial
{
    public Camera sensor;
    public MeshRenderer home,away;
    public Material cloth,badge;
    Material instance;
    MaterialPropertyBlock block;
    RenderTexture output;
    Texture2D image;
    int tint,transformId;
    readonly List<Material> slots=new List<Material>();
#if UNITY_EDITOR
    public override void Prepare(string assets,Camera camera){
        sensor=new GameObject("Scoreboard").AddComponent<Camera>();
        sensor.enabled=false;sensor.orthographic=true;sensor.orthographicSize=1;
        sensor.clearFlags=CameraClearFlags.SolidColor;sensor.backgroundColor=Color.black;
        sensor.transform.position=new Vector3(0,0,-5);
        var mesh=new Mesh{name="Jersey"};
        Vector3[] v=new Vector3[8];
        for(int i=0;i<2;i++){
            float x=i-1;
            v[4*i]=new Vector3(x+.1f,-.75f,0);v[4*i+1]=new Vector3(x+.1f,.75f,0);
            v[4*i+2]=new Vector3(x+.9f,.75f,0);v[4*i+3]=new Vector3(x+.9f,-.75f,0);
        }
        mesh.vertices=v;mesh.subMeshCount=2;
        mesh.SetTriangles(new[]{0,1,2,2,3,0},0);
        mesh.SetTriangles(new[]{4,5,6,6,7,4},1);
        mesh.RecalculateNormals();mesh.RecalculateBounds();
        AssetDatabase.CreateAsset(mesh,assets+"/Jersey.asset");
        cloth=Paint(assets+"/Team",Color.blue);
        badge=Paint(assets+"/Badge",Color.white);
        for(int k=0;k<2;k++){
            var go=new GameObject(k==0?"Home":"Guest");
            go.transform.position=new Vector3(2*k-1,0,0);
            go.AddComponent<MeshFilter>().sharedMesh=mesh;
            var r=go.AddComponent<MeshRenderer>();
            r.sharedMaterials=new[]{cloth,badge};
            if(k==0)home=r;else away=r;
        }
    }
#endif
    void Setup(){
        tint=Shader.PropertyToID("_BaseColor");transformId=Shader.PropertyToID("_Decal");
        output=new RenderTexture(64,32,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear);
        output.filterMode=FilterMode.Point;
        Check(output.Create());
        sensor.targetTexture=output;
        image=new Texture2D(64,32,TextureFormat.RGBA32,false,true);
        block=new MaterialPropertyBlock();
        Check(!home.HasPropertyBlock()&&home.sharedMaterial==away.sharedMaterial);
        home.GetSharedMaterials(slots);
        Check(slots.Count==2&&slots[1]==badge);
        Check(away.sharedMaterials[0]==cloth);
    }
    void Flash(Color c,int slot){
        block.Clear();
        block.SetColor(tint,c);
        block.SetMatrix(transformId,Matrix4x4.Translate(new Vector3(phase,slot,2)));
        block.SetFloatArray("_Ramp",new[]{.25f,.5f,.75f});
        block.SetInteger("_Number",phase+11);
        if(slot<0)home.SetPropertyBlock(block);
        else home.SetPropertyBlock(block,slot);
        block.SetColor(tint,Color.black);
        block.Clear();
    }
    void Query(int slot){
        block.SetColor(tint,Color.clear);
        if(slot<0)home.GetPropertyBlock(block);
        else home.GetPropertyBlock(block,slot);
        Add(block.isEmpty);
        Add(block.HasColor(tint));Add(block.GetColor(tint));
        Add(block.HasInteger("_Number"));Add(block.GetInteger("_Number"));
        if(!block.isEmpty){
            Add(block.GetMatrix(transformId).GetColumn(3));
            var q=block.GetFloatArray("_Ramp");
            Check(q.Length==3);
            Add(q[0]);Add(q[1]);Add(q[2]);
        }
    }
    void Observe(){
        Add(home.HasPropertyBlock());Add(away.HasPropertyBlock());
        Query(-1);Query(0);Query(1);
        home.GetSharedMaterials(slots);Check(slots.Count==2);
        Add(slots[0]==cloth);Add(slots[1]==badge);
        Add(slots[0].GetColor(tint));Add(slots[1].GetColor(tint));
        Add(away.sharedMaterials[0]==cloth);Add(away.sharedMaterials[1]==badge);
        sensor.Render();
        var last=RenderTexture.active;
        RenderTexture.active=output;
        image.ReadPixels(new Rect(0,0,64,32),0,0,false);
        RenderTexture.active=last;
        for(int i=0;i<4;i++){
            var c=image.GetPixel(8+16*i,16);
            Check(c.a>.98f&&c.r+c.g+c.b>.94f);
            Add(c);
        }
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            switch(phase){
                case 0:Setup();break;
                case 1:
                    instance=home.material;
                    Check(instance&&instance!=cloth&&instance==home.sharedMaterial);
                    instance.SetColor(tint,Color.green);
                    break;
                case 2:Flash(Color.red,-1);break;
                case 3:Flash(Color.magenta,1);break;
                case 4:Flash(Color.cyan,-1);cloth.SetColor(tint,Color.white);break;
                case 5:home.SetPropertyBlock(null);break;
                case 6:home.SetPropertyBlock(null,1);break;
                case 7:
                    home.sharedMaterials=new[]{badge,cloth};
                    var m=home.materials;
                    m[1].SetColor(tint,Color.magenta);
                    Check(m.Length==2&&m[1]!=cloth&&home.sharedMaterials[1]==m[1]);
                    home.SetMaterials(new List<Material>{instance,m[1]});
                    break;
                case 8:
                    away.material=instance;
                    home.SetSharedMaterials(new List<Material>{cloth,badge});
                    break;
            }
            Observe();
            if(phase==8){Finish();return;}
            Mark();
        }catch(Exception ex){Fail(ex);}
    }
}
