using System;
using System.Collections;
using System.IO;
using System.Text;
using UnityEngine;
using UnityEngine.Networking;

public sealed class LocalRequestTrial : MonoBehaviour
{
    public int checks, transfers;
    public bool complete;
    public string failure;

    void Check(bool value,string name)
    {
        ++checks;
        if(!value&&string.IsNullOrEmpty(failure))failure=name;
    }
    IEnumerator Start()
    {
        var stream=Path.Combine(Application.streamingAssetsPath,"Archive","résumé 02.txt");
        var path=Path.Combine(Application.temporaryCachePath,"polyspecs-local-31.check");
        var note="ø שלום 🌱";
        Check(File.Exists(stream),"file exists");
        Check(File.ReadAllText(stream).Trim()==note,"utf8 text");
        var uri=new Uri(stream);
        Check(uri.IsFile&&uri.IsAbsoluteUri&&uri.LocalPath==stream,"file uri");
        if(File.Exists(path)){failure="unexpected prior test file";yield break;}
        try{
            using(var get=UnityWebRequest.Get(uri)){
                yield return get.SendWebRequest();transfers++;
                Check(get.result==UnityWebRequest.Result.Success&&get.responseCode==200,"file GET");
                Check(get.downloadHandler.text.Trim()==note,"text download");
                Check(get.downloadedBytes==(ulong)File.ReadAllBytes(stream).Length,"file length");
                Check(get.GetResponseHeaders()==null,"file headers");
            }
            using(var get=new UnityWebRequest("file://"+stream,"GET",new DownloadHandlerFile(path),null)){
                yield return get.SendWebRequest();transfers++;
                Check(get.result==UnityWebRequest.Result.Success,"cache download");
            }
            Check(File.ReadAllText(path).Trim()==note,"saved text");
            File.WriteAllBytes(path,new byte[]{0,42,255,0});
            using(var binary=UnityWebRequest.Get(new Uri(path))){
                yield return binary.SendWebRequest();transfers++;
                var bytes=binary.downloadHandler.data;
                Check(bytes.Length==4&&bytes[0]==0&&bytes[2]==255&&bytes[3]==0,"raw download");
            }
            using(var missing=UnityWebRequest.Get(new Uri(stream+".missing"))){
                yield return missing.SendWebRequest();transfers++;
                Check(missing.result==UnityWebRequest.Result.ProtocolError&&missing.responseCode==404,"not found");
            }
            using(var bad=UnityWebRequest.Head(uri)){
                yield return bad.SendWebRequest();transfers++;
                Check(bad.result==UnityWebRequest.Result.ConnectionError&&bad.responseCode==0,"not HTTP");
            }
            complete=true;
        }finally{if(File.Exists(path))File.Delete(path);}
    }
}
