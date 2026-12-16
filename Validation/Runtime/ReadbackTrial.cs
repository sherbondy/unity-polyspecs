using System;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Experimental.Rendering;
using Unity.Collections;

// One client drives every overload of AsyncGPUReadback and the readback
// commands. Each operation has a distinct source pattern, region or owner.
public sealed class ReadbackTrial : MonoBehaviour
{
    public bool complete;
    public string failure;
    public int checks,count;
    public float[] samples=new float[4096];
    NativeArray<byte> output;
    NativeSlice<byte> window;
    int which,destination,inspected,callbacks;
    void Check(bool ok){if(!ok)throw new Exception("readback "+inspected+" assertion "+checks);++checks;}
    void Record(int v){samples[count++]=v;}
    void Begin(int source,int target){
        which=source;destination=target;
        if(target!=0)for(int i=0;i<output.Length;i++)output[i]=231;
    }
    void OnDone(AsyncGPUReadbackRequest request){
        ++callbacks;
        try{Inspect(request);}catch(Exception e){failure=e.Message;}
    }
    void Inspect(AsyncGPUReadbackRequest r){
        Check(r.done&&!r.hasError);
        Check(r.layerCount==1&&r.depth==1);
        bool picture=which==2||which==3;
        int w=which==3?4:picture?8:which==4?12:which==5?16:32;
        int h=which==3?2:picture?4:1;
        int size=w*h*(picture?4:1);
        Check(r.width==w&&r.height==h);
        Check(r.layerDataSize==size);
        var bytes=r.GetData<byte>();
        Check(bytes.Length==size&&r.GetData<uint>().Length==size/4);
        int sum=0,wrong=0;
        for(int i=0;i<bytes.Length;i++){
            int pixel=i/4;
            int offset=which==3?((pixel/4+1)*8+pixel%4+2):pixel;
            int expected=picture?i%4==0?offset*7:i%4==1?255-offset*3:i%4==2?51:255:
                i%4==0?pixel+(which==0?1:which==4?3:which==5?22:21):0;
            if(bytes[i]!=expected)++wrong;
            if(destination!=0&&output[i+(destination==2?4:0)]!=expected)++wrong;
            sum+=(i+1)*bytes[i];
        }
        Check(wrong==0);
        if(destination==2)Check(output[0]==231&&output[3]==231);
        if(destination!=0)Check(output[output.Length-1]==231);
        Record(which);Record(destination);Record(r.width);Record(r.height);Record(size);Record(sum);
        ++inspected;
    }
    void Wait(AsyncGPUReadbackRequest r){
        int previous=callbacks;
        r.forcePlayerLoopUpdate=false;
        Check(!r.forcePlayerLoopUpdate);
        r.Update();
        r.WaitForCompletion();
        Check(callbacks==previous+1&&r.done&&!r.hasError);
        if(!string.IsNullOrEmpty(failure))throw new Exception(failure);
    }
    void Submit(CommandBuffer cmd){
        int previous=callbacks;
        cmd.WaitAllAsyncReadbackRequests();
        Graphics.ExecuteCommandBuffer(cmd);
        AsyncGPUReadback.WaitAllRequests();
        Check(previous+1==callbacks);
        cmd.Clear();
        if(!string.IsNullOrEmpty(failure))throw new Exception(failure);
    }
    void Layers(Texture image,int depth){
        var r=AsyncGPUReadback.Request(image,0);
        r.WaitForCompletion();
        Check(r.done&&!r.hasError);
        Check(r.layerCount==depth&&r.depth==depth&&r.layerDataSize==64);
        for(int i=0;i<depth;i++){
            var bytes=r.GetData<byte>(i);
            Check(bytes.Length==64);
            Record(bytes[0]);Record(bytes[63]);
            Check(bytes[0]==i*16+1&&bytes[63]==255);
        }
    }
    void TextureCases(){
        var slices=new Texture2DArray(4,4,3,TextureFormat.RGBA32,false,true);
        var volume=new Texture3D(4,4,3,TextureFormat.RGBA32,false);
        try{
            var all=new Color32[48];var cells=new Color32[16];
            for(int i=0;i<3;i++){
                for(int j=0;j<16;j++)all[i*16+j]=cells[j]=new Color32((byte)(i*16+j+1),9,11,255);
                slices.SetPixels32(cells,i);
            }
            volume.SetPixels32(all);slices.Apply();volume.Apply();
            Layers(slices,3);Layers(volume,3);
            var r=AsyncGPUReadback.Request(slices,0,1,2,1,2,1,2,TextureFormat.R8);
            r.WaitForCompletion();
            Check(r.layerCount==2&&r.layerDataSize==4&&!r.hasError);
            for(int i=0;i<2;i++){
                var a=r.GetData<byte>(i);
                for(int j=0;j<4;j++){Record(a[j]);Check(a[j]==22+i*16+j%2+4*(j/2));}
            }
        }finally{Destroy(slices);Destroy(volume);}
    }
    async void Start(){
        var image=new Texture2D(8,4,TextureFormat.RGBA32,false,true);
        try{
            Check(SystemInfo.supportsAsyncGPUReadback);
            var pixels=new Color32[32];
            for(int i=0;i<32;i++)pixels[i]=new Color32((byte)(7*i),(byte)(255-i*3),51,255);
            image.SetPixels32(pixels);image.Apply(false);
            var rgba=GraphicsFormat.R8G8B8A8_UNorm;
            using var numbers=new ComputeBuffer(8,4);
            using var gpu=new GraphicsBuffer(GraphicsBuffer.Target.Structured,8,4);
            numbers.SetData(new int[]{1,2,3,4,5,6,7,8});
            gpu.SetData(new int[]{21,22,23,24,25,26,27,28});
            output=new NativeArray<byte>(136,Allocator.Persistent);
            window=new NativeSlice<byte>(output,4,128);
            using var cmd=new CommandBuffer();
            // Direct requests.
            Begin(0,0);
            Wait(AsyncGPUReadback.Request(numbers,OnDone));
            Begin(4,0);
            Wait(AsyncGPUReadback.Request(numbers,12,8,OnDone));
            Begin(1,0);
            Wait(AsyncGPUReadback.Request(gpu,OnDone));
            Begin(5,0);
            Wait(AsyncGPUReadback.Request(gpu,16,4,OnDone));
            Begin(2,0);
            Wait(AsyncGPUReadback.Request(image,0,OnDone));
            Begin(2,0);
            Wait(AsyncGPUReadback.Request(image,0,TextureFormat.RGBA32,OnDone));
            Begin(2,0);
            Wait(AsyncGPUReadback.Request(image,0,rgba,OnDone));
            Begin(3,0);
            Wait(AsyncGPUReadback.Request(image,0,2,4,1,2,0,1,OnDone));
            Begin(3,0);
            Wait(AsyncGPUReadback.Request(image,0,2,4,1,2,0,1,TextureFormat.RGBA32,OnDone));
            Begin(3,0);
            Wait(AsyncGPUReadback.Request(image,0,2,4,1,2,0,1,rgba,OnDone));
            Begin(0,1);
            Wait(AsyncGPUReadback.RequestIntoNativeArray(ref output,numbers,OnDone));
            Begin(4,1);
            Wait(AsyncGPUReadback.RequestIntoNativeArray(ref output,numbers,12,8,OnDone));
            Begin(1,1);
            Wait(AsyncGPUReadback.RequestIntoNativeArray(ref output,gpu,OnDone));
            Begin(5,1);
            Wait(AsyncGPUReadback.RequestIntoNativeArray(ref output,gpu,16,4,OnDone));
            Begin(2,1);
            Wait(AsyncGPUReadback.RequestIntoNativeArray(ref output,image,0,OnDone));
            Begin(2,1);
            Wait(AsyncGPUReadback.RequestIntoNativeArray(ref output,image,0,TextureFormat.RGBA32,OnDone));
            Begin(2,1);
            Wait(AsyncGPUReadback.RequestIntoNativeArray(ref output,image,0,rgba,OnDone));
            Begin(3,1);
            Wait(AsyncGPUReadback.RequestIntoNativeArray(ref output,image,0,2,4,1,2,0,1,TextureFormat.RGBA32,OnDone));
            Begin(3,1);
            Wait(AsyncGPUReadback.RequestIntoNativeArray(ref output,image,0,2,4,1,2,0,1,rgba,OnDone));
            Begin(0,2);
            Wait(AsyncGPUReadback.RequestIntoNativeSlice(ref window,numbers,OnDone));
            Begin(4,2);
            Wait(AsyncGPUReadback.RequestIntoNativeSlice(ref window,numbers,12,8,OnDone));
            Begin(1,2);
            Wait(AsyncGPUReadback.RequestIntoNativeSlice(ref window,gpu,OnDone));
            Begin(5,2);
            Wait(AsyncGPUReadback.RequestIntoNativeSlice(ref window,gpu,16,4,OnDone));
            Begin(2,2);
            Wait(AsyncGPUReadback.RequestIntoNativeSlice(ref window,image,0,OnDone));
            Begin(2,2);
            Wait(AsyncGPUReadback.RequestIntoNativeSlice(ref window,image,0,TextureFormat.RGBA32,OnDone));
            Begin(2,2);
            Wait(AsyncGPUReadback.RequestIntoNativeSlice(ref window,image,0,rgba,OnDone));
            Begin(3,2);
            Wait(AsyncGPUReadback.RequestIntoNativeSlice(ref window,image,0,2,4,1,2,0,1,TextureFormat.RGBA32,OnDone));
            Begin(3,2);
            Wait(AsyncGPUReadback.RequestIntoNativeSlice(ref window,image,0,2,4,1,2,0,1,rgba,OnDone));
            // Unity Awaitable overloads.
            Begin(0,0);
            Inspect(await AsyncGPUReadback.RequestAsync(numbers));
            Begin(4,0);
            Inspect(await AsyncGPUReadback.RequestAsync(numbers,12,8));
            Begin(1,0);
            Inspect(await AsyncGPUReadback.RequestAsync(gpu));
            Begin(5,0);
            Inspect(await AsyncGPUReadback.RequestAsync(gpu,16,4));
            Begin(2,0);
            Inspect(await AsyncGPUReadback.RequestAsync(image,0));
            Begin(2,0);
            Inspect(await AsyncGPUReadback.RequestAsync(image,0,TextureFormat.RGBA32));
            Begin(2,0);
            Inspect(await AsyncGPUReadback.RequestAsync(image,0,rgba));
            Begin(3,0);
            Inspect(await AsyncGPUReadback.RequestAsync(image,0,2,4,1,2,0,1));
            Begin(3,0);
            Inspect(await AsyncGPUReadback.RequestAsync(image,0,2,4,1,2,0,1,TextureFormat.RGBA32));
            Begin(3,0);
            Inspect(await AsyncGPUReadback.RequestAsync(image,0,2,4,1,2,0,1,rgba));
            Begin(0,1);
            Inspect(await AsyncGPUReadback.RequestIntoNativeArrayAsync(ref output,numbers));
            Begin(4,1);
            Inspect(await AsyncGPUReadback.RequestIntoNativeArrayAsync(ref output,numbers,12,8));
            Begin(1,1);
            Inspect(await AsyncGPUReadback.RequestIntoNativeArrayAsync(ref output,gpu));
            Begin(5,1);
            Inspect(await AsyncGPUReadback.RequestIntoNativeArrayAsync(ref output,gpu,16,4));
            Begin(2,1);
            Inspect(await AsyncGPUReadback.RequestIntoNativeArrayAsync(ref output,image,0));
            Begin(2,1);
            Inspect(await AsyncGPUReadback.RequestIntoNativeArrayAsync(ref output,image,0,TextureFormat.RGBA32));
            Begin(2,1);
            Inspect(await AsyncGPUReadback.RequestIntoNativeArrayAsync(ref output,image,0,rgba));
            Begin(3,1);
            Inspect(await AsyncGPUReadback.RequestIntoNativeArrayAsync(ref output,image,0,2,4,1,2,0,1,TextureFormat.RGBA32));
            Begin(3,1);
            Inspect(await AsyncGPUReadback.RequestIntoNativeArrayAsync(ref output,image,0,2,4,1,2,0,1,rgba));
            Begin(0,2);
            Inspect(await AsyncGPUReadback.RequestIntoNativeSliceAsync(ref window,numbers));
            Begin(4,2);
            Inspect(await AsyncGPUReadback.RequestIntoNativeSliceAsync(ref window,numbers,12,8));
            Begin(1,2);
            Inspect(await AsyncGPUReadback.RequestIntoNativeSliceAsync(ref window,gpu));
            Begin(5,2);
            Inspect(await AsyncGPUReadback.RequestIntoNativeSliceAsync(ref window,gpu,16,4));
            Begin(2,2);
            Inspect(await AsyncGPUReadback.RequestIntoNativeSliceAsync(ref window,image,0));
            Begin(2,2);
            Inspect(await AsyncGPUReadback.RequestIntoNativeSliceAsync(ref window,image,0,TextureFormat.RGBA32));
            Begin(2,2);
            Inspect(await AsyncGPUReadback.RequestIntoNativeSliceAsync(ref window,image,0,rgba));
            Begin(3,2);
            Inspect(await AsyncGPUReadback.RequestIntoNativeSliceAsync(ref window,image,0,2,4,1,2,0,1,TextureFormat.RGBA32));
            Begin(3,2);
            Inspect(await AsyncGPUReadback.RequestIntoNativeSliceAsync(ref window,image,0,2,4,1,2,0,1,rgba));
            // Requests recorded in, and submitted from, a command buffer.
            Begin(0,0);
            cmd.RequestAsyncReadback(numbers,OnDone);Submit(cmd);
            Begin(4,0);
            cmd.RequestAsyncReadback(numbers,12,8,OnDone);Submit(cmd);
            Begin(1,0);
            cmd.RequestAsyncReadback(gpu,OnDone);Submit(cmd);
            Begin(5,0);
            cmd.RequestAsyncReadback(gpu,16,4,OnDone);Submit(cmd);
            Begin(2,0);
            cmd.RequestAsyncReadback(image,OnDone);Submit(cmd);
            Begin(2,0);
            cmd.RequestAsyncReadback(image,0,OnDone);Submit(cmd);
            Begin(2,0);
            cmd.RequestAsyncReadback(image,0,TextureFormat.RGBA32,OnDone);Submit(cmd);
            Begin(2,0);
            cmd.RequestAsyncReadback(image,0,rgba,OnDone);Submit(cmd);
            Begin(3,0);
            cmd.RequestAsyncReadback(image,0,2,4,1,2,0,1,OnDone);Submit(cmd);
            Begin(3,0);
            cmd.RequestAsyncReadback(image,0,2,4,1,2,0,1,TextureFormat.RGBA32,OnDone);Submit(cmd);
            Begin(3,0);
            cmd.RequestAsyncReadback(image,0,2,4,1,2,0,1,rgba,OnDone);Submit(cmd);
            Begin(0,1);
            cmd.RequestAsyncReadbackIntoNativeArray(ref output,numbers,OnDone);Submit(cmd);
            Begin(4,1);
            cmd.RequestAsyncReadbackIntoNativeArray(ref output,numbers,12,8,OnDone);Submit(cmd);
            Begin(1,1);
            cmd.RequestAsyncReadbackIntoNativeArray(ref output,gpu,OnDone);Submit(cmd);
            Begin(5,1);
            cmd.RequestAsyncReadbackIntoNativeArray(ref output,gpu,16,4,OnDone);Submit(cmd);
            Begin(2,1);
            cmd.RequestAsyncReadbackIntoNativeArray(ref output,image,OnDone);Submit(cmd);
            Begin(2,1);
            cmd.RequestAsyncReadbackIntoNativeArray(ref output,image,0,OnDone);Submit(cmd);
            Begin(2,1);
            cmd.RequestAsyncReadbackIntoNativeArray(ref output,image,0,TextureFormat.RGBA32,OnDone);Submit(cmd);
            Begin(2,1);
            cmd.RequestAsyncReadbackIntoNativeArray(ref output,image,0,rgba,OnDone);Submit(cmd);
            Begin(3,1);
            cmd.RequestAsyncReadbackIntoNativeArray(ref output,image,0,2,4,1,2,0,1,OnDone);Submit(cmd);
            Begin(3,1);
            cmd.RequestAsyncReadbackIntoNativeArray(ref output,image,0,2,4,1,2,0,1,TextureFormat.RGBA32,OnDone);Submit(cmd);
            Begin(3,1);
            cmd.RequestAsyncReadbackIntoNativeArray(ref output,image,0,2,4,1,2,0,1,rgba,OnDone);Submit(cmd);
            Begin(0,2);
            cmd.RequestAsyncReadbackIntoNativeSlice(ref window,numbers,OnDone);Submit(cmd);
            Begin(4,2);
            cmd.RequestAsyncReadbackIntoNativeSlice(ref window,numbers,12,8,OnDone);Submit(cmd);
            Begin(1,2);
            cmd.RequestAsyncReadbackIntoNativeSlice(ref window,gpu,OnDone);Submit(cmd);
            Begin(5,2);
            cmd.RequestAsyncReadbackIntoNativeSlice(ref window,gpu,16,4,OnDone);Submit(cmd);
            Begin(2,2);
            cmd.RequestAsyncReadbackIntoNativeSlice(ref window,image,OnDone);Submit(cmd);
            Begin(2,2);
            cmd.RequestAsyncReadbackIntoNativeSlice(ref window,image,0,OnDone);Submit(cmd);
            Begin(2,2);
            cmd.RequestAsyncReadbackIntoNativeSlice(ref window,image,0,TextureFormat.RGBA32,OnDone);Submit(cmd);
            Begin(2,2);
            cmd.RequestAsyncReadbackIntoNativeSlice(ref window,image,0,rgba,OnDone);Submit(cmd);
            Begin(3,2);
            cmd.RequestAsyncReadbackIntoNativeSlice(ref window,image,0,2,4,1,2,0,1,OnDone);Submit(cmd);
            Begin(3,2);
            cmd.RequestAsyncReadbackIntoNativeSlice(ref window,image,0,2,4,1,2,0,1,TextureFormat.RGBA32,OnDone);Submit(cmd);
            Begin(3,2);
            cmd.RequestAsyncReadbackIntoNativeSlice(ref window,image,0,2,4,1,2,0,1,rgba,OnDone);Submit(cmd);
            Check(inspected==89&&callbacks==61);
            Record(inspected);Record(callbacks);
            TextureCases();
            var expired=AsyncGPUReadback.Request(numbers,6,0);
            expired.WaitForCompletion();
            Check(expired.GetData<int>().Length==1);
            try{expired.GetData<byte>(-1);Check(false);}catch(ArgumentException){++checks;}
            try{expired.GetData<byte>(1);Check(false);}catch(ArgumentException){++checks;}
            await Awaitable.NextFrameAsync();
            await Awaitable.NextFrameAsync();
            Check(expired.hasError);
            try{expired.GetData<byte>();Check(false);}catch(InvalidOperationException){++checks;}
            complete=true;
        }catch(Exception e){failure=e.GetType().Name+" "+e.Message;}
        finally{
            if(output.IsCreated)output.Dispose();
            Destroy(image);
        }
    }
}
