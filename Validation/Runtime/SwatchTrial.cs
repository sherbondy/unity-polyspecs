using System;
using UnityEngine;
using UnityEngine.Rendering;
#if UNITY_EDITOR
using UnityEditor;
#endif

// Exercise compiled Metal and Vulkan variants through real dispatches.
// The two flags have different scopes, even when a global name collides.
public sealed class SwatchTrial : HallTrial
{
    public ComputeShader shader;
    const string Boost="HALL_GAIN";
    const string Shift="HALL_OFFSET";
    LocalKeyword gain,offset;
    GlobalKeyword globalGain,globalOffset;
    int kernel;
    ComputeBuffer data;
    CommandBuffer cmds;
    readonly float[] result=new float[16];
#if UNITY_EDITOR
    public override void Prepare(string assets,Camera camera){
        var path=assets+"/Palette.compute";
        System.IO.File.WriteAllLines(path,new[]{
            "#pragma kernel Palette",
            "#pragma multi_compile_local _ HALL_GAIN",
            "#pragma multi_compile _ HALL_OFFSET",
            "RWStructuredBuffer<float> _Stripe;",
            "[numthreads(8,1,1)]",
            "void Palette(uint3 id : SV_DispatchThreadID){",
            "    float v=float(id.x)+0.25f;",
            "    #if defined(HALL_GAIN)",
            "        v*=4.0f;",
            "    #endif",
            "    #if defined(HALL_OFFSET)",
            "        v+=32.0f;",
            "    #endif",
            "    _Stripe[id.x]=v;",
            "}"
        });
        AssetDatabase.ImportAsset(path,ImportAssetOptions.ForceSynchronousImport);
        shader=AssetDatabase.LoadAssetAtPath<ComputeShader>(path);
        if(!shader||!shader.HasKernel("Palette"))throw new InvalidOperationException("Missing palette kernel");
    }
#endif
    void Setup(){
        Check(SystemInfo.supportsComputeShaders);
        kernel=shader.FindKernel("Palette");
        Check(shader.IsSupported(kernel));
        gain=new LocalKeyword(shader,Boost);
        var space=shader.keywordSpace;
        offset=space.FindKeyword(Shift);
        Check(!space.FindKeyword("HALL_MISSING").isValid);
        Check(gain.isValid&&!gain.isOverridable&&offset.isValid&&offset.isOverridable);
        Check(gain!=offset&&gain==space.FindKeyword(Boost));
        globalGain=GlobalKeyword.Create(Boost);globalOffset=GlobalKeyword.Create(Shift);
        shader.enabledKeywords=Array.Empty<LocalKeyword>();
        data=new ComputeBuffer(16,sizeof(float));
        cmds=new CommandBuffer();
    }
    void Measure(bool immediate){
        if(immediate){
            shader.SetBuffer(kernel,"_Stripe",data);
            shader.Dispatch(kernel,2,1,1);
        }else{
            cmds.SetComputeBufferParam(shader,kernel,"_Stripe",data);
            cmds.DispatchCompute(shader,kernel,2,1,1);
            Graphics.ExecuteCommandBuffer(cmds);
            cmds.Clear();
        }
        data.GetData(result);
        Add(shader.IsKeywordEnabled(gain));Add(shader.IsKeywordEnabled(offset));
        Add(Shader.IsKeywordEnabled(globalGain));Add(Shader.IsKeywordEnabled(globalOffset));
        Add(shader.enabledKeywords.Length);Add(shader.shaderKeywords.Length);
        for(int i=0;i<result.Length;i++)Add(result[i]);
    }
    void Release(){
        Shader.DisableKeyword(globalOffset);
        Shader.DisableKeyword(globalGain);
        shader.DisableKeyword(gain);
        shader.DisableKeyword(offset);
        if(cmds!=null)cmds.Dispose();
        if(data!=null)data.Release();
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            if(phase==0)Setup();
            else if(phase==1)shader.SetKeyword(gain,true);
            else if(phase==2){shader.DisableKeyword(gain);shader.EnableKeyword(offset);}
            else if(phase==3)shader.enabledKeywords=new[]{gain,offset};
            else if(phase==4){shader.shaderKeywords=Array.Empty<string>();Shader.EnableKeyword(globalGain);}
            else if(phase==5)Shader.SetKeyword(globalOffset,true);
            else if(phase==6)cmds.SetKeyword(shader,gain,true);
            else if(phase==7){
                cmds.DisableKeyword(globalOffset);
                cmds.DisableKeyword(shader,gain);
                cmds.EnableKeyword(shader,offset);
            }else if(phase==8){
                cmds.EnableKeyword(shader,gain);
                cmds.SetKeyword(shader,offset,false);
            }else{
                Release();Finish();return;
            }
            Measure(phase<6);Check(result[15]>result[0]);Mark();
        }catch(Exception e){Fail(e);}
    }
}
