// Construct requests without sending. These use the same overloads and
// handlers in the Unity player compilation and the exported Lens.
using System;
using System.IO;
using System.Text;
using System.Collections.Generic;
using Unity.Collections;
using UnityEngine;
using UnityEngine.Networking;
#pragma warning disable CS0618
public sealed class TransferTrial : MonoBehaviour
{
    const string Endpoint="https://example.org/share?x=1";
    public int checks;
    public bool complete;
    public string failure;
    void Check(bool pass,string label){
        checks++;
        if(!pass&&string.IsNullOrEmpty(failure))failure=label+" at "+checks;
    }
    void Request(UnityWebRequest r,string method,bool download,string body=null){
        try{
            Check(r.method==method&&r.url==Endpoint,"method and URL");
            Check((r.downloadHandler!=null)==download,"download handler");
            Check(r.result==UnityWebRequest.Result.InProgress&&!r.isDone&&r.isModifiable,"initial state");
            Check(r.timeout==0&&r.redirectLimit==32&&r.responseCode==0,"limits");
            Check(r.error==null&&r.GetResponseHeaders()==null&&!r.isNetworkError&&!r.isHttpError,"no response");
            Check(r.uploadProgress==-1&&r.downloadProgress==-1&&r.downloadedBytes==0&&r.uploadedBytes==0,"initial progress");
            if(body!=null)Check(Encoding.UTF8.GetString(r.uploadHandler.data)==body,"encoded body");
        }finally{r.Dispose();}
    }
    void Part(IMultipartFormSection p,string name,string file,string type,int size){
        Check(p.sectionName==name&&p.fileName==file,"multipart names");
        Check(p.contentType==type&&p.sectionData.Length==size,"multipart format");
    }
    void Start(){
        var op=new UnityWebRequestAsyncOperation();
        Check(op.webRequest==null,"unattached operation");
        var uri=new Uri(Endpoint);
        var bytes=new byte[]{88,89,90};
        var text=Encoding.Unicode;
        using(var r=new UnityWebRequest()){
            Check(r.url==""&&r.method=="GET"&&r.downloadHandler==null&&r.uploadHandler==null,"empty request");
            Check(r.disposeDownloadHandlerOnDispose&&r.disposeUploadHandlerOnDispose&&
                r.disposeCertificateHandlerOnDispose&&r.certificateHandler==null,"ownership defaults");
            r.certificateHandler=null;
            Check(r.certificateHandler==null,"platform trust");
            r.url="https://example.org/";
            Check(r.uri.AbsolutePath=="/","URL setter");
            r.uri=uri;r.method="patch";
            Check(r.method=="PATCH"&&r.url==Endpoint,"URI setter");
            r.useHttpContinue=false;r.chunkedTransfer=true;r.redirectLimit=-3;r.timeout=-1;
            Check(!r.useHttpContinue&&r.chunkedTransfer&&r.redirectLimit==-1&&r.timeout==0,"wire and limits");
            r.disposeDownloadHandlerOnDispose=false;r.disposeUploadHandlerOnDispose=false;r.disposeCertificateHandlerOnDispose=false;
            var b=new DownloadHandlerBuffer();
            var u=new UploadHandlerRaw(bytes);
            r.downloadHandler=b;r.uploadHandler=u;
            Check(!r.disposeDownloadHandlerOnDispose&&!r.disposeUploadHandlerOnDispose&&
                !r.disposeCertificateHandlerOnDispose,"retain handlers");
            r.Dispose();
            Check(!b.isDone&&b.text==""&&b.data==null&&b.error=="","retained download");
            Check(u.contentType==""&&u.progress==0&&u.data[2]==90,"retained upload");
            b.Dispose();u.Dispose();
        }
        Request(new UnityWebRequest(Endpoint),"GET",false);
        Request(new UnityWebRequest(uri),"GET",false);
        Request(new UnityWebRequest(Endpoint,"options"),"OPTIONS",false);
        Request(new UnityWebRequest(uri,"delete"),"DELETE",false);
        Request(new UnityWebRequest(uri,"post",new DownloadHandlerBuffer(),new UploadHandlerRaw(bytes)),"POST",true,"XYZ");
        Request(UnityWebRequest.Get(Endpoint),"GET",true);
        Request(UnityWebRequest.Delete(Endpoint),"DELETE",false);
        Request(UnityWebRequest.Head(Endpoint),"HEAD",false);
        Request(UnityWebRequest.Put(uri,bytes),"PUT",true,"XYZ");
        Request(UnityWebRequest.Put(Endpoint,"🌱"),"PUT",true,"🌱");
        // String forms and dictionary values use different escaping in 6.7.
#if UNITY_6000_7_OR_NEWER
        const string pair="a=b", repeated="a==b&&=x&key&", expression="q=hello%2bworld&x%252B=y=%c3%a9";
#else
        const string pair="a%3db", repeated="a%3d%3db%26%26%3dx%26key%26", expression="q%3dhello%2bworld%26x%252B%3dy%3d%c3%a9";
#endif
        Request(UnityWebRequest.Post(Endpoint,"a=b"),"POST",true,pair);
        Request(UnityWebRequest.Post(uri,"a=b"),"POST",true,pair);
        Request(UnityWebRequest.PostWwwForm(uri,"a=b"),"POST",true,pair);
        Request(UnityWebRequest.PostWwwForm(Endpoint,"a==b&&=x&key&"),"POST",true,repeated);
        Request(UnityWebRequest.PostWwwForm(uri,"q=hello+world&x%2B=y=é"),"POST",true,expression);
        Request(UnityWebRequest.Post(Endpoint,"a+b=c&d","text/plain"),"POST",true,"a+b=c&d");
        Request(UnityWebRequest.Post(uri,new Dictionary<string,string>{{"x&y","a=b&c"}}),"POST",true,"x%26y=a%3db%26c");
        var escaped=new WWWForm();
        escaped.AddField("x=y","a&b=c");
        Request(UnityWebRequest.Post(Endpoint,escaped),"POST",true,"x%3dy=a%26b%3dc");
        Request(UnityWebRequest.Post(uri,"x=y","text/plain"),"POST",true,"x=y");
        Request(UnityWebRequest.Post(Endpoint,new Dictionary<string,string>{{"a","x y"}}),"POST",true,"a=x%20y");
        var www=new WWWForm();
        www.AddField("a","value");
        Request(UnityWebRequest.Post(uri,www),"POST",true,"a=value");
        www.AddBinaryData("file",bytes,"data.bin");
        www.AddBinaryData("more",bytes,"text.txt","text/plain");
        var wire=Encoding.UTF8.GetString(www.data);
        Check(wire.Contains("data.bin")&&wire.Contains("text.txt")&&wire.Contains("text/plain"),"legacy binaries");

        Part(new MultipartFormDataSection("label",bytes,"x/y"),"label",null,"x/y",3);
        Part(new MultipartFormDataSection("label",bytes),"label",null,null,3);
        Part(new MultipartFormDataSection(bytes),null,null,null,3);
        Part(new MultipartFormDataSection("label","A",text,"x/y"),"label",null,"x/y; encoding=utf-16",2);
        Part(new MultipartFormDataSection("label","A","x/y"),"label",null,"x/y; encoding=utf-8",1);
        Part(new MultipartFormDataSection("label","A"),"label",null,"text/plain; encoding=utf-8",1);
        Part(new MultipartFormDataSection("A"),null,null,"text/plain; encoding=utf-8",1);
        Part(new MultipartFormFileSection("label",bytes,"a","x/y"),"label","a","x/y",3);
        Part(new MultipartFormFileSection("a",bytes),null,"a","application/octet-stream",3);
        Part(new MultipartFormFileSection(bytes),null,"file.dat","application/octet-stream",3);
        Part(new MultipartFormFileSection("label","A",text,"doc"),"label","doc","text/plain; charset=utf-16",2);
        Part(new MultipartFormFileSection("A",text,"doc"),null,"doc","text/plain; charset=utf-16",2);
        Part(new MultipartFormFileSection("A","doc"),null,"doc","text/plain; charset=utf-8",1);
        var field=new MultipartFormDataSection("name","value");
        var file=new MultipartFormFileSection("key",bytes,"r.bin","x/y");
        Check(field.sectionName=="name"&&field.sectionData[1]==97&&field.fileName==null&&field.contentType=="text/plain; encoding=utf-8","data properties");
        Check(file.sectionName=="key"&&file.sectionData[1]==89&&file.fileName=="r.bin"&&file.contentType=="x/y","file properties");
        var form=new List<IMultipartFormSection>{field,file};
        Request(UnityWebRequest.Post(Endpoint,form),"POST",true);
        Request(UnityWebRequest.Post(uri,form),"POST",true);
        var bound=Encoding.ASCII.GetBytes("hello");
        Request(UnityWebRequest.Post(uri,form,bound),"POST",true,Encoding.UTF8.GetString(UnityWebRequest.SerializeFormSections(form,bound)));
        Check(UnityWebRequest.EscapeURL("a +:é")=="a+%2b%3a%c3%a9"&&UnityWebRequest.UnEscapeURL("a+%2b%3a%c3%a9")=="a +:é","escaping");
        var latin=Encoding.GetEncoding(28591);
        Check(UnityWebRequest.EscapeURL("café",latin)=="caf%e9"&&UnityWebRequest.UnEscapeURL("caf%e9",latin)=="café","explicit encoding");
        var array=new NativeArray<byte>(bytes,Allocator.Persistent);
        try{
            using(var up=new UploadHandlerRaw(array.AsReadOnly()))
                Check(up.data==null,"borrowed read-only bytes");
            using(var up=new UploadHandlerRaw(array,false))
                Check(up.data==null,"borrowed writable bytes");
            Check(array.IsCreated&&array[0]==88,"retained native bytes");
        }finally{array.Dispose();}
        var path=Path.Combine(Application.temporaryCachePath,"polyspecs-transfer-check.bin");
        try{
            var f=new DownloadHandlerFile(path);
            Check(!f.removeFileOnAbort,"retain partial download");
            f.removeFileOnAbort=true;
            Check(f.removeFileOnAbort,"remove partial download");
            f.Dispose();
        }finally{if(File.Exists(path))File.Delete(path);}
        var script=new DownloadHandlerScript();
        Check(!script.isDone,"script handler");
        script.Dispose();
        var clip=new DownloadHandlerAudioClip(Endpoint,AudioType.WAV);
        Check(!clip.streamAudio&&!clip.compressed,"audio defaults");
        clip.streamAudio=true;clip.compressed=true;
        Check(clip.streamAudio&&clip.compressed,"audio options");
        clip.Dispose();
        using(var h=new DownloadHandlerAudioClip(uri,AudioType.WAV))Check(!h.isDone,"audio URI");
        Request(UnityWebRequestMultimedia.GetAudioClip(uri,AudioType.WAV),"GET",true);
        var opts=DownloadedTextureParams.Default;
        Check(opts.readable&&opts.mipmapChain&&!opts.linearColorSpace&&opts.mipmapCount==-1,"texture defaults");
        opts.readable=false;opts.mipmapChain=false;opts.linearColorSpace=true;opts.mipmapCount=1;
        Check(!opts.readable&&!opts.mipmapChain&&opts.linearColorSpace&&(int)opts.flags==4&&opts.mipmapCount==1,"texture flags");
        var tex=new DownloadHandlerTexture();
        Check(!tex.isDone,"texture default");
        tex.Dispose();
        using(var h=new DownloadHandlerTexture(false))Check(!h.isDone,"unreadable texture");
        using(var h=new DownloadHandlerTexture(opts))Check(!h.isDone,"texture options");
        Request(UnityWebRequestTexture.GetTexture(Endpoint),"GET",true);
        Request(UnityWebRequestTexture.GetTexture(uri),"GET",true);
        Request(UnityWebRequestTexture.GetTexture(uri,true),"GET",true);
        Request(UnityWebRequestTexture.GetTexture(Endpoint,opts),"GET",true);
        Request(UnityWebRequestTexture.GetTexture(uri,opts),"GET",true);
        complete=true;
    }
}
#pragma warning restore CS0618
