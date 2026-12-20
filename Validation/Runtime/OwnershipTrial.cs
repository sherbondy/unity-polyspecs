using System;
using System.IO;
using System.Collections;
using Unity.Collections;
using UnityEngine;
using UnityEngine.Networking;

public sealed class OwnershipTrial:MonoBehaviour
{
    public bool complete;
    [System.NonSerialized] public string failure;
    public int checks,count;
    public float[] samples=new float[4096];

    class Reader:DownloadHandlerScript
    {
        public NativeArray<byte> content=new NativeArray<byte>(128,Allocator.Persistent);
        public int size,releases,completions;
        public Reader():base(new byte[7]){}
        protected override bool ReceiveData(byte[] data,int n){
            for(int i=0;i<n;i++)content[size++]=data[i];
            return true;
        }
        protected override void CompleteContent(){completions++;}
        protected override NativeArray<byte> GetNativeData()=>content;
        public override void Dispose(){
            releases++;
            if(content.IsCreated)content.Dispose();
            base.Dispose();
        }
    }
    sealed class EditedReader:Reader
    {
        protected override byte[] GetData()=>new byte[]{65,66};
        protected override string GetText()=>base.GetText().Substring(0,4);
    }
    sealed class HeaderRequest:UnityWebRequest
    {
        public HeaderRequest(string url):base(url,"GET",new DownloadHandlerBuffer(),null){
            SetRequestHeader("X-Client","Test");
        }
    }

    void Need(bool ok,string label){
        if(!ok&&failure==null)failure=label;
        checks++;
    }
    void Take(float x){samples[count++]=x;}
    void DisposeBoth(DownloadHandler h,UploadHandler u){
        using(var r=new UnityWebRequest("https://example.invalid/resource","POST",h,u)){
            Need(r.downloadHandler==h&&r.uploadHandler==u,"retained references");
            Need(r.disposeDownloadHandlerOnDispose&&r.disposeUploadHandlerOnDispose,"defaults");
            Take(u.data?.Length??-1);
        }
        h.Dispose();
        u.Dispose();
    }
    IEnumerator Start(){
        var bytes=new byte[128];
        for(int i=0;i<bytes.Length;i++)bytes[i]=(byte)(65+i%26);
        var path=Path.Combine(Application.persistentDataPath,"ownership-trial.bin");
        File.WriteAllBytes(path,bytes);
        string url=new Uri(path).AbsoluteUri;
        try{
            DisposeBoth(new DownloadHandlerTexture(false),new UploadHandlerRaw(bytes));
            DisposeBoth(new DownloadHandlerAudioClip("https://example.invalid/unopened",AudioType.WAV),new UploadHandlerRaw(new byte[0]));
            DisposeBoth(new DownloadHandlerBuffer(),new UploadHandlerRaw(new NativeArray<byte>(bytes,Allocator.Persistent),true));
            var native=new NativeArray<byte>(bytes,Allocator.Persistent);
            using(var r=new UnityWebRequest(url)){
                r.uploadHandler=new UploadHandlerRaw(native,false);
                Need(r.uploadHandler.data==null,"borrowed");
            }
            Need(native.IsCreated&&native[7]==72,"retained allocation");
            native.Dispose();
            var first=new Reader();
            using(var r=new UnityWebRequest(url,"GET",first,null)){
                yield return r.SendWebRequest();
                Need(r.result==UnityWebRequest.Result.Success,"script request");
                Need(first.size==bytes.Length&&first.completions==1,"stream complete");
                var seen=first.data;
                Take(seen?.Length??-1);
                Need(first.text.Length==128&&first.text[1]=='B',"native text");
                var view=first.nativeData;
                Need(view.Length==128,"native span");
                for(int k=0;k<view.Length;k++)Take(view[k]);
                Take(first.releases);
            }
            Need(first.releases==1&&!first.content.IsCreated,"owner disposal");
            var edited=new EditedReader();
            using(var r=new UnityWebRequest(url,"GET",edited,null)){
                r.disposeDownloadHandlerOnDispose=false;
                yield return r.SendWebRequest();
                Need(r.result==UnityWebRequest.Result.Success&&edited.size==128,"second download");
                Need(edited.data.Length==2&&edited.text=="ABCD","managed virtual dispatch");
            }
            Need(edited.releases==0&&edited.content.IsCreated,"detached");
            Take(edited.data[1]);
            IDisposable detach=edited;
            detach.Dispose();
            Need(edited.releases==1&&!edited.content.IsCreated,"interface disposal");
            using(var r=new HeaderRequest(url)){
                Need(r.GetRequestHeader("X-Client")=="Test","derived request");
                yield return r.SendWebRequest();
                Need(r.result==UnityWebRequest.Result.Success,"derived transfer");
                var view=r.downloadHandler.nativeData;
                Need(view.Length==128,"buffer view");
                for(int k=0;k<view.Length;k++)Take(view[k]);
            }
            var saved=new DownloadHandlerBuffer();
            using(var r=new UnityWebRequest(url,"GET",saved,null)){
                r.disposeDownloadHandlerOnDispose=false;
                yield return r.SendWebRequest();
                Need(r.result==UnityWebRequest.Result.Success,"saved request");
            }
            var retained=saved.data;
            Need(retained.Length==128&&saved.text.Length==128,"retained copy");
            saved.Dispose();
            Need(retained[2]==67&&retained[127]==88,"retained bytes");
            Take(first.releases);Take(edited.releases);Take(retained[127]);
        }finally{File.Delete(path);}
        complete=true;
    }
}
