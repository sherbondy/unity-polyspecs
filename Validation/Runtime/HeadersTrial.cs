using System;
using System.Collections;
using System.IO;
using UnityEngine;
using UnityEngine.Networking;
#pragma warning disable 0618

// No external server. Exercise the same argument checks before, during
// and after a local transfer, including individual exception classes.
public sealed class HeadersTrial : MonoBehaviour
{
    public bool complete;
    public string failure;
    public int count,checks;
    public float[] samples=new float[2048];
    void Need(bool pass,string why){checks++;if(!pass)throw new Exception(why);}
    void Take(int value){samples[count++]=value;}
    void Equal(string actual,string expected,string label){
        Need(actual==expected,label+" "+actual);
        Take(actual==null?-1:actual.Length);
        if(actual!=null)foreach(var c in actual)Take(c);
    }
    void Reject(Action op,int expected,string label){
        int n=0;
        try{op();}
        catch(ArgumentNullException){n=1;}
        catch(ArgumentException){n=2;}
        catch(InvalidOperationException){n=3;}
        catch(UriFormatException){n=4;}
        catch(NullReferenceException){n=5;}
        Take(n);
        Need(n==expected,label+" error "+n);
    }
    void Locked(UnityWebRequest r){
        Reject(()=>r.method="DELETE",3,"method");
        Reject(()=>r.url="https://example.org/changed",3,"url");
        Reject(()=>r.timeout=7,3,"timeout");
        Reject(()=>r.redirectLimit=15,3,"limit");
        Reject(()=>r.SetRequestHeader("X-Level","9"),3,"header");
        Reject(()=>r.SetRequestHeader("","9"),2,"argument order");
        Reject(()=>r.uploadHandler=null,3,"upload");
        Reject(()=>r.downloadHandler=null,3,"download");
        Reject(()=>r.certificateHandler=null,3,"trust");
        Reject(()=>r.useHttpContinue=true,3,"expect");
        Reject(()=>r.chunkedTransfer=true,3,"transfer");
        Reject(()=>r.SendWebRequest(),3,"second send");
        Need(!r.isModifiable&&r.method=="GET","frozen");
    }
    IEnumerator Run(){
        using(var r=new UnityWebRequest()){
            Reject(()=>r.method=null,2,"null method");
            Reject(()=>r.method="",2,"empty method");
            Reject(()=>r.SetRequestHeader(null,"value"),2,"null name");
            Reject(()=>r.SetRequestHeader("","value"),2,"empty name");
            Reject(()=>r.SetRequestHeader("Level",null),2,"null value");
            foreach(var bad in new[]{"x bad","x:y","head\tkey"," "})
                Reject(()=>r.SetRequestHeader(bad,"ok"),3,"invalid name");
            foreach(var bad in new[]{"value\tend","雪","\u007f"})
                Reject(()=>r.SetRequestHeader("X-Tag",bad),3,"invalid value");
            Equal(r.GetRequestHeader(null),null,"absent request");
            Equal(r.GetResponseHeader(null),null,"absent response");
            foreach(var text in new[]{""," ","plain"," spaced ","a:b=123;#&?","final"}){
                r.SetRequestHeader("x-Header",text);
                Equal(r.GetRequestHeader("X-Header"),text,"replace");
            }
            r.SetRequestHeader("X-HEADER","v2");
            Equal(r.GetRequestHeader("x-header"),"v2","case");
            foreach(var method in new[]{"geT","hEad","options","delete","put","post","patch","propfind","merge"}){
                r.method=method;
                Equal(r.method,method.ToUpperInvariant(),"canonical method");
            }
            foreach(int limit in new[]{-30,-1,0,1,32,127,128}){
                r.redirectLimit=limit;
                Need(r.redirectLimit==Math.Max(-1,limit),"redirect limit");
                Take(r.redirectLimit);
            }
            Reject(()=>r.redirectLimit=129,2,"overflow");
            Need(r.redirectLimit==128,"unchanged limit");
            r.timeout=-7;Need(r.timeout==0,"negative timeout");
            r.timeout=275;Need(r.timeout==275,"millisecond conversion");
            Reject(()=>r.uri.ToString(),4,"empty address");
            Reject(()=>r.uri=null,5,"null URI");
            Reject(()=>r.uri=new Uri("room",UriKind.Relative),2,"relative URI");
            r.url="/level one";Equal(r.url,"https://localhost/level%20one","root");
            r.url="../room";Equal(r.url,"https://localhost/room","parent");
            r.url="world";Equal(r.url,"https://localhost/world","relative");
            r.url="example.org/demo";Equal(r.url,"https://example.org/demo","authority");
            r.url="https://example.org/a/../b%2f";Equal(r.url,"https://example.org/a/../b%2f","encoded");
            r.url="https://example.org/scene 1";Equal(r.url,"https://example.org/scene%201","space");
        }
        var name=Path.Combine(Application.temporaryCachePath,"headers-"+Guid.NewGuid().ToString("N"));
        try{
            File.WriteAllText(name,"keep");
            using(var r=UnityWebRequest.Get(new Uri(name))){
                var transfer=r.SendWebRequest();
                Locked(r);
                yield return transfer;
                Need(r.result==UnityWebRequest.Result.Success&&transfer.webRequest==r,"local read");
                Equal(r.downloadHandler.text,"keep","read data");
                Locked(r);
            }
        }finally{if(File.Exists(name))File.Delete(name);}
    }
    IEnumerator Start(){
        var steps=Run();
        using var cleanup=(IDisposable)steps;
        while(true){
            bool more;
            try{more=steps.MoveNext();}
            catch(Exception e){failure=e.GetType().Name+" "+e.Message;yield break;}
            if(!more){complete=true;yield break;}
            yield return steps.Current;
        }
    }
}
