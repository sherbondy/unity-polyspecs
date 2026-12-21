using System;
using UnityEngine;
using UnityEngine.Rendering;
#if UNITY_EDITOR
using UnityEditor;
#endif

// A material variant switch for an emissive status panel. Record both
// immediate and deferred operations, and repeat with independent materials.
public sealed class SignalTrial : HallTrial
{
    public Material source;
    Material panel,other;
    LocalKeyword glow,clip;
    GlobalKeyword lamp;
    CommandBuffer queued;
    const string LightName="HALL_STATUS_LAMP";
#if UNITY_EDITOR
    public override void Prepare(string assets,Camera camera){
        source=new Material(Shader.Find("Universal Render Pipeline/Lit"));
        AssetDatabase.CreateAsset(source,assets+".mat");
    }
#endif
    static bool Has(GlobalKeyword[] keys,string name){
        for(int i=0;i<keys.Length;i++)if(keys[i].name==name)return true;
        return false;
    }
    static bool Has(LocalKeyword[] keys,LocalKeyword k){
        for(int i=0;i<keys.Length;i++)if(keys[i].Equals(k))return true;
        return false;
    }
    void Open(){
        panel=new Material(source);
        other=new Material(source);
        var shader=panel.shader;
        var space=shader.keywordSpace;
        glow=space.FindKeyword("_EMISSION");
        clip=new LocalKeyword(shader,"_ALPHATEST_ON");
        Check(space==other.shader.keywordSpace&&space.Equals(shader.keywordSpace));
        Check(!(space!=shader.keywordSpace)&&space.GetHashCode()==other.shader.keywordSpace.GetHashCode());
        Check(!space.FindKeyword("_NO_SUCH_INDICATOR_").isValid);
        Check(glow.isValid&&clip.isValid&&glow!=clip);
        Check(glow==new LocalKeyword(shader,"_EMISSION")&&clip.name==clip.ToString());
        Check(glow.GetHashCode()==space.FindKeyword(glow.name).GetHashCode());
        Add(glow.isOverridable);Add(clip.isOverridable);Add(glow.isDynamic);Add(clip.isDynamic);
        Add((int)glow.type);Add((int)clip.type);
        var names=space.keywordNames;
        var keys=space.keywords;
        Check(names.Length==space.keywordCount&&names.Length==keys.Length&&Has(keys,glow)&&Has(keys,clip));
        Check(panel.IsKeywordEnabled(glow)==source.IsKeywordEnabled(glow));
        panel.EnableKeyword(glow);
        Check(Has(panel.enabledKeywords,glow));
        panel.enabledKeywords=Array.Empty<LocalKeyword>();
        lamp=GlobalKeyword.Create(LightName);
        Check(lamp.name==LightName&&lamp.ToString()==LightName);
        Check(Has(Shader.globalKeywords,LightName)&&!Shader.IsKeywordEnabled(lamp));
        var again=new GlobalKeyword(LightName);
        Check(again.name==lamp.name);
        Shader.EnableKeyword(again);
        Check(Shader.IsKeywordEnabled(LightName)&&Has(Shader.enabledGlobalKeywords,LightName));
        Shader.SetKeyword(lamp,false);
        Check(!Shader.IsKeywordEnabled(again));
        queued=new CommandBuffer();
        Add(TextureXR.slices);Add((int)TextureXR.dimension);Add(TextureXR.useTexArray);
    }
    void State(){
        Check(Shader.IsKeywordEnabled(lamp)==Shader.IsKeywordEnabled(LightName));
        Check(Has(Shader.enabledGlobalKeywords,LightName)==Shader.IsKeywordEnabled(lamp));
        Add(Shader.IsKeywordEnabled(lamp));
        foreach(var material in new[]{panel,other,source}){
            var active=material.enabledKeywords;
            Check(Has(active,glow)==material.IsKeywordEnabled(glow));
            Check(Has(active,clip)==material.IsKeywordEnabled(clip));
            Check(material.IsKeywordEnabled(glow)==material.IsKeywordEnabled(glow.name));
            Add(active.Length);Add(material.IsKeywordEnabled(glow));Add(material.IsKeywordEnabled(clip));
        }
    }
    void Quality(){
        for(int i=0;i<8;i++){
            var v=(MaterialQuality)i;
            Add(v.ToFirstIndex());
            Add((int)v.GetHighestQuality());
            for(int j=0;j<3;j++)Add((int)v.GetClosestQuality(MaterialQualityUtilities.FromIndex(j)));
        }
        MaterialQuality.High.SetGlobalShaderKeywords();
        Check(Shader.IsKeywordEnabled("MATERIAL_QUALITY_HIGH"));
        MaterialQuality.Low.SetGlobalShaderKeywords(queued);
        Check(!Shader.IsKeywordEnabled("MATERIAL_QUALITY_LOW"));
        Graphics.ExecuteCommandBuffer(queued);
        Check(Shader.IsKeywordEnabled("MATERIAL_QUALITY_LOW")&&!Shader.IsKeywordEnabled("MATERIAL_QUALITY_HIGH"));
        ((MaterialQuality)0).SetGlobalShaderKeywords();
        queued.Clear();
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            if(phase==0){Open();Quality();}
            else if(phase==1){
                panel.SetKeyword(clip,true);other.DisableKeyword(glow);
                panel.EnableKeyword(glow);Shader.SetKeyword(lamp,true);
            }else if(phase==2){
                var k=glow;
                queued.DisableKeyword(panel,k);
                k=clip;
                queued.EnableKeyword(other,k);
                queued.DisableKeyword(lamp);
            }else if(phase==3){
                Graphics.ExecuteCommandBuffer(queued);queued.Clear();
                Check(!panel.IsKeywordEnabled(glow)&&panel.IsKeywordEnabled(clip)&&other.IsKeywordEnabled(clip));
            }else if(phase==4){
                queued.EnableKeyword(lamp);
                queued.SetKeyword(panel,clip,false);queued.SetKeyword(other,glow,true);
                Graphics.ExecuteCommandBuffer(queued);queued.Clear();
            }else if(phase==5){
                panel.enabledKeywords=other.enabledKeywords;
                other.shaderKeywords=new[]{"_EMISSION"};
                queued.SetKeyword(lamp,false);
                Graphics.ExecuteCommandBuffer(queued);
            }else{
                State();
                Shader.DisableKeyword(lamp);
                queued.Dispose();
                Destroy(panel);Destroy(other);
                Finish();return;
            }
            State();Mark();
        }catch(Exception ex){Fail(ex);}
    }
}
