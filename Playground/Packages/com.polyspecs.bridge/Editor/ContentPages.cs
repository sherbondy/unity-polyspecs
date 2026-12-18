using System;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using Newtonsoft.Json.Linq;

namespace PolySpecs.Editor
{
    // Only immutable, binary media crosses the network. The signed script
    // retains the scene graph, paths, all method bodies, sizes and digests.
    // No upload or credentials are part of export.
    internal sealed class ContentPages
    {
        internal const int PageSize=2*1024*1024;
        const int MinimumBytes=1024;
        readonly string folder,origin;
        readonly BuildReport report;
        readonly JArray pages=new JArray(),entries=new JArray();
        readonly MemoryStream stream=new MemoryStream(PageSize);

        internal static string Validate(BuildOptions options,BuildReport report)
        {
            string value=options.contentBaseUrl??"";
            if(value.Length==0)return null;
            bool local=false;
            bool Valid(){
                if(options.mode!=BuildMode.Standalone||value.Length>1024||
                   !Regex.IsMatch(value,@"\Ahttps?://[a-z0-9.-]+(:[0-9]{1,5})?(/[A-Za-z0-9._~-]+)*/?\z")||
                   !Uri.TryCreate(value,UriKind.Absolute,out var uri)||uri.Port<=0||
                   uri.AbsoluteUri.TrimEnd('/')!=value.TrimEnd('/')||
                   value.Split('/').Any(s=>s=="."||s==".."))return false;
                if(uri.Scheme=="https"&&!uri.IsLoopback)return true;
                local=options.allowInsecureWeb&&uri.Scheme=="http"&&uri.Host=="127.0.0.1";
                return local;
            }
            if(!Valid()){
                report.Error("PS455","Content","Use a standalone HTTPS directory with a lowercase host and no credentials, query or fragment. For local Simulator tests only, enable Experimental HTTP and use http://127.0.0.1 with the server port.");
                return null;
            }
            if(local)report.Warn("PS456","Content","Loopback content works only on this computer. Use an HTTPS directory for SPECS.");
            return value.TrimEnd('/')+"/";
        }

        internal ContentPages(string folder,string origin,BuildReport report)
        {
            this.folder=folder;this.origin=origin;this.report=report;
        }

        void Flush()
        {
            if(stream.Length==0)return;
            var bytes=stream.ToArray();
            string hash=Format.Hash(bytes);
            Directory.CreateDirectory(folder);
            string file=Path.Combine(folder,hash+".bin");
            if(!File.Exists(file)){
                File.WriteAllBytes(file,bytes);
                report.contentFiles++;
            }
            report.contentBytes+=bytes.Length;
            pages.Add(new JArray(hash,bytes.Length));
            stream.SetLength(0);
        }

        internal bool Add(string kind,object id,byte[] bytes)
        {
            if(bytes.Length<MinimumBytes)return false;
            int offset=0;
            while(offset<bytes.Length){
                int count=Math.Min(bytes.Length-offset,PageSize-(int)stream.Length);
                stream.Write(bytes,offset,count);
                offset+=count;
                if(stream.Length==PageSize)Flush();
            }
            entries.Add(new JArray(kind,id,bytes.Length));
            return true;
        }

        void Field(string kind,object key,JToken token)
        {
            if(token?.Type!=JTokenType.String)return;
            string encoded=(string)token;
            if(encoded.Length>=MinimumBytes&&Add(kind,key,Convert.FromBase64String(encoded)))
                token.Replace(JValue.CreateNull());
        }

        internal JObject Finish(JObject doc)
        {
            if(doc["meshes"] is JObject draws)
                foreach(var d in draws.Properties().OrderBy(p=>p.Name,StringComparer.Ordinal)){
                    Field("v",d.Name,d.Value["v"]);Field("i",d.Name,d.Value["i"]);
                }
            if(doc["textures"] is JObject textures)
                foreach(var d in textures.Properties().OrderBy(p=>p.Name,StringComparer.Ordinal))
                    Field("image",d.Name,d.Value);
            if(doc["mutableMeshes"] is JArray cpu)
                for(int i=0;i<cpu.Count;i++)if(cpu[i] is JObject mesh)Field("mesh",i,mesh["bytes"]);
            if(doc["collisionMeshes"] is JArray collision)
                for(int i=0;i<collision.Count;i++){
                    if(collision[i] is JObject surface)Field("body",i,surface["body"]);
                    else Field("collider",i,collision[i]);
                }
            Flush();
            if(entries.Count==0)return null;
            return new JObject{{"version",1},{"base",origin},{"pages",pages},{"entries",entries}};
        }
    }
}
