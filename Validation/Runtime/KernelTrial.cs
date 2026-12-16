using System;
using System.Collections.Generic;
using Unity.Collections;
using UnityEngine;
using UnityEngine.Rendering;

public sealed class KernelTrial:MonoBehaviour
{
    public ComputeShader shader;
    public bool complete;
    public string failure;
    public int checks,count;
    public float[] samples=new float[4096];
    public RenderTexture image;
    struct Element
    {
        public Vector3 coords;
        public uint index;
    }
    void Add(float x){samples[count++]=x;}
    void Flag(bool v){Add(v?1:0);checks++;}
    void Vector(Vector4 v){Add(v.x);Add(v.y);Add(v.z);Add(v.w);checks++;}
    void Read(ComputeBuffer buffer,int size)
    {
        var v=new Vector4[size];
        buffer.GetData(v);
        for(int i=0;i<size;i++)Vector(v[i]);
    }
    void Attributes()
    {
        Flag(SystemInfo.supportsComputeShaders);
        Flag(!shader.HasKernel("Absent"));
        foreach(var entry in new[]{"Transform","Collect","Paint","Volume"}){
            Flag(shader.HasKernel(entry));
            int k=shader.FindKernel(entry);
            Flag(shader.IsSupported(k));
            shader.GetKernelThreadGroupSizes(k,out var x,out var y,out var z);
            Add(x);Add(y);Add(z);
        }
    }
    void Transformations()
    {
        const int size=15;
        var data=new Element[size];
        for(int i=0;i<size;i++)data[i]=new Element{coords=new Vector3(i,i-12,2*i+1),index=(uint)i};
        using(var input=new ComputeBuffer(size,16,ComputeBufferType.Structured))
        using(var output=new ComputeBuffer(size,16))
        using(var args=new GraphicsBuffer(GraphicsBuffer.Target.IndirectArguments,3,4)){
            int k=shader.FindKernel("Transform");
            input.SetData(data);
            Add(input.count);Add(input.stride);Flag(input.IsValid());
            Add(args.count);Add(args.stride);Add((int)args.target);
            Flag(args.IsValid());Flag(args.bufferHandle.Equals(args.bufferHandle));
            Flag(args.bufferHandle==args.bufferHandle);
            var offset=Shader.PropertyToID("_Offset");
            shader.SetInt("_Count",size);
            shader.SetFloat("_Gain",.5f);
            shader.SetMatrix("_Model",Matrix4x4.TRS(new Vector3(1,4,-2),Quaternion.identity,new Vector3(2,3,1)));
            shader.SetVector(offset,new Vector4(.25f,-.125f,2,1));
            shader.SetVectorArray("_Weights",new[]{Vector4.one,new Vector4(5,6,7,8)});
            shader.SetBuffer(k,"_Input",input);
            shader.SetBuffer(k,"_Output",output);
            shader.Dispatch(k,2,1,1);
            Read(output,size);
            shader.EnableKeyword("REFLECT_SAMPLE");
            Flag(shader.IsKeywordEnabled("REFLECT_SAMPLE"));
            args.SetData(new uint[]{2,1,1});
            shader.DispatchIndirect(k,args,0);
            Read(output,size);
            shader.DisableKeyword("REFLECT_SAMPLE");
            Flag(shader.IsKeywordEnabled("REFLECT_SAMPLE"));
            var model=Matrix4x4.Translate(new Vector3(7,-7,3));
            using(var command=new CommandBuffer()){
                command.SetComputeIntParam(shader,"_Count",size);
                command.SetComputeMatrixParam(shader,"_Model",model);
                command.SetComputeFloatParam(shader,Shader.PropertyToID("_Gain"),2f);
                command.SetComputeVectorParam(shader,offset,new Vector4(1,-2,.5f,2));
                data[1].coords=Vector3.left;
                command.SetBufferData(input,data,1,4,1);
                data[1].coords=Vector3.up;
                command.SetComputeBufferParam(shader,k,"_Input",input);
                command.SetComputeBufferParam(shader,k,"_Output",output);
                command.DispatchCompute(shader,k,args,0);
                Graphics.ExecuteCommandBuffer(command);
            }
            Read(output,size);
        }
    }
    void Counters()
    {
        const int size=15;
        int k=shader.FindKernel("Collect");
        using(var selection=new ComputeBuffer(size,4,ComputeBufferType.Append))
        using(var totals=new ComputeBuffer(3,4,ComputeBufferType.Raw)){
            selection.SetCounterValue(0);
            shader.SetInt("_Count",size);
            shader.SetBuffer(k,"_Selection",selection);
            shader.Dispatch(k,2,1,1);
            totals.SetData(new uint[]{8,9,10});
            ComputeBuffer.CopyCount(selection,totals,4);
            var numbers=new uint[3];
            totals.GetData(numbers);
            Add(numbers[0]);Add(numbers[1]);Add(numbers[2]);
            var values=new uint[5];
            selection.GetData(values,0,0,5);
            Array.Sort(values);
            foreach(var value in values)Add(value);
            using(var command=new CommandBuffer()){
                command.SetBufferCounterValue(selection,0);
                command.SetComputeIntParam(shader,"_Count",9);
                command.SetComputeBufferParam(shader,k,"_Selection",selection);
                command.DispatchCompute(shader,k,2,1,1);
                command.CopyCounterValue(selection,totals,0);
                Graphics.ExecuteCommandBuffer(command);
            }
            totals.GetData(numbers);Add(numbers[0]);
        }
        var linear=new ComputeBuffer(8,4,ComputeBufferType.Default,ComputeBufferMode.SubUpdates);
        using(linear){
            var storage=linear.BeginWrite<int>(0,8);
            for(int i=0;i<8;i++)storage[i]=10*i;
            linear.EndWrite<int>(8);
            var copy=new int[8];linear.GetData(copy);
            foreach(var value in copy)Add(value);
            var floats=new List<int>{11,12};linear.SetData(floats,0,4,2);
            linear.GetData(copy,0,3,4);
            foreach(var value in copy)Add(value);
        }
        Flag(linear.IsValid());
    }
    void Paint()
    {
        var input=new Texture2D(8,8,TextureFormat.RGBA32,false,true);
        input.filterMode=FilterMode.Point;input.wrapMode=TextureWrapMode.Clamp;
        for(int i=0;i<8;i++)for(int j=0;j<8;j++)input.SetPixel(i,j,new Color(i%2,j%2,i<j?1:0,1));
        input.Apply();
        var read=new Texture2D(8,8,TextureFormat.RGBA32,false,true);
        var before=RenderTexture.active;
        try{
            image=new RenderTexture(8,8,0,RenderTextureFormat.ARGBFloat,RenderTextureReadWrite.Linear);
            image.enableRandomWrite=true;
            Flag(image.Create());
            int k=shader.FindKernel("Paint");
            using(var command=new CommandBuffer()){
                command.SetComputeTextureParam(shader,k,"_Colors",input);
                command.SetComputeTextureParam(shader,k,"_Image",image);
                command.SetComputeVectorParam(shader,"_Measure",new Vector4(.125f,.125f,8,8));
                command.DispatchCompute(shader,k,2,2,1);
                Graphics.ExecuteCommandBuffer(command);
            }
            RenderTexture.active=image;
            read.ReadPixels(new Rect(0,0,8,8),0,0,false);
            for(int j=0;j<8;j++)for(int i=0;i<8;i++)Vector(read.GetPixel(i,j));
        }finally{RenderTexture.active=before;Destroy(read);Destroy(input);}
    }
    void Volume()
    {
        var volume=new Texture3D(2,2,2,TextureFormat.RGBAFloat,false);
        var array=new Texture2DArray(2,2,2,TextureFormat.RGBAFloat,false,true);
        try{
            var colors=new Color[8];
            for(int i=0;i<8;i++)colors[i]=new Color(i,.125f,i-5,1);
            volume.SetPixels(colors);volume.Apply();
            var top=new[]{Color.red,Color.green,Color.blue,Color.yellow};
            var bottom=new[]{Color.cyan,Color.magenta,Color.white,Color.black};
            array.SetPixels(top,0);array.SetPixels(bottom,1);array.Apply();
            Add(volume.depth);Add(array.depth);
            Vector(volume.GetPixel(1,1,0));Vector(volume.GetPixelBilinear(.5f,.5f,.5f));
            Vector(array.GetPixels(1)[2]);
            int k=shader.FindKernel("Volume");
            using(var outbox=new ComputeBuffer(8,16)){
                shader.SetTexture(k,"_Volume",volume);shader.SetTexture(k,"_Layers",array);
                shader.SetBuffer(k,"_Output",outbox);
                shader.Dispatch(k,2,1,1);
                Read(outbox,8);
            }
        }finally{Destroy(volume);Destroy(array);}
    }
    void Start()
    {
        try{Attributes();Transformations();Counters();Paint();Volume();complete=true;}
        catch(Exception e){failure=e.Message;}
    }
    void OnDestroy()
    {
        if(image!=null){image.Release();Destroy(image);}
    }
}
