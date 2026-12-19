using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using UnityEngine.Networking;
using static PolySpecs.Editor.Format;
using Newtonsoft.Json.Linq;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        // The public URL, form and multipart encoders ship as ordinary IL.
        // Retain their installed implementations, including static tables,
        // custom section getters, validation order and encoding fallbacks.
        static bool WebRecord(Type t)=>t==typeof(UnityEngine.WWWForm)||
            t==typeof(MultipartFormDataSection)||t==typeof(MultipartFormFileSection)||
            t.Assembly==typeof(UnityWebRequest).Assembly&&
                t.FullName is "UnityEngine.WWWTranscoder" or "UnityEngineInternal.WebRequestUtils";
        static bool WebBody(MethodBase m)
        {
            var t=m.DeclaringType;
            if(t==typeof(UnityWebRequestTexture))return m.Name=="GetTexture";
            if(t==typeof(UnityWebRequestMultimedia))return m.Name=="GetAudioClip";
            if(t==typeof(UnityWebRequest))return m.Name is
                ".ctor" or "Dispose" or "DisposeHandlers" or "Send" or "SendWebRequest" or
                "Get" or "Delete" or "Head" or "Put" or "Post" or "PostWwwForm" or
                "SetupPost" or "SetupPostWwwForm" or "GenerateBoundary" or "SerializeSimpleForm" or
                "SerializeFormSections" or "EscapeURL" or "UnEscapeURL" or "SetRequestHeader" or
                "GetResponseHeaders" or "GetResponseTrailers" or "get_httpForcedVersion" or "set_httpForcedVersion" or
                "get_isDone" or "get_isNetworkError" or "get_isHttpError" or "get_isError" or
                "get_method" or "set_method" or "InternalSetMethod" or "InternalSetCustomMethod" or
                "get_url" or "set_url" or "get_uri" or "set_uri" or "InternalSetUrl" or
                "get_uploadProgress" or "get_downloadProgress" or "get_timeout" or "set_timeout" or
                "get_chunkedTransfer" or "set_chunkedTransfer" or "get_useHttpContinue" or "set_useHttpContinue" or
                "get_redirectLimit" or "set_redirectLimit" or "set_uploadHandler" or "set_downloadHandler" or
                "set_certificateHandler" || m.Name=="ClearCookieCache"&&m.IsPublic;
            return m.Name=="Dispose"&&(t==typeof(DownloadHandlerBuffer)||t==typeof(DownloadHandlerTexture)||
                t==typeof(DownloadHandlerAudioClip)||t==typeof(UploadHandlerRaw));
        }

        void LinkWebOwnership(Type t,string operation)
        {
            // CLR callvirt references the *base* Dispose even for a sealed
            // handler. Root only the implementations created by live APIs.
            // The same table handles using statements and interface calls.
            void Link(Type type){
                var body=type.GetMethod("Dispose",Instance, null,Type.EmptyTypes,null);
                if(body==null||!WebBody(body))return;
                LinkDisposal();
                types["$dispose"][TypeKey(type)]=Id(body);
            }
            if(t==typeof(UnityWebRequest)){
                Link(t);
                if(operation is "Get" or "Put" or "Post" or "PostWwwForm")Link(typeof(DownloadHandlerBuffer));
                if(operation is "Put" or "Post" or "PostWwwForm")Link(typeof(UploadHandlerRaw));
            }else if(t==typeof(UnityWebRequestTexture)){
                Link(typeof(UnityWebRequest));Link(typeof(DownloadHandlerTexture));
            }else if(t==typeof(UnityWebRequestMultimedia)){
                Link(typeof(UnityWebRequest));Link(typeof(DownloadHandlerAudioClip));
            }else if(operation==".ctor"&&(typeof(DownloadHandler).IsAssignableFrom(t)||typeof(UploadHandler).IsAssignableFrom(t)))
                Link(t);
        }

        string WebLifetime(MethodBase m,Type t,string name,bool dispatch,string self,string[] args)
        {
            LinkWebOwnership(t,name);
            if(t==typeof(DownloadHandler)&&name=="DisposeNativeArray"){
                UsesBuffers=true;
                return "R.requests.releaseData("+args[0]+")";
            }
            if(t==typeof(UnityWebRequest)&&name=="InternalDestroy")return "R.requests.destroy("+self+")";
            if(t==typeof(CertificateHandler)&&name=="Dispose")return "R.release("+self+")";
            if(dispatch&&name=="Dispose"&&(typeof(DownloadHandler).IsAssignableFrom(t)||typeof(UploadHandler).IsAssignableFrom(t)))
                return "R.release("+self+")";
            var list="["+string.Join(",",args)+"]";
            if(WebBody(m)){
                if(m.IsConstructor&&self=="null")return "R.make("+Quote(TypeKey(t))+","+Id(m)+","+list+",-1)";
                return "R.run("+Id(m)+","+(m.IsStatic?list:"["+self+"].concat("+list+")")+")";
            }
            if(t==typeof(UnityWebRequest)&&!m.IsPublic&&name is "Create" or "InternalSetDefaults" or
                "BeginWebRequest" or "SetMethod" or "SetCustomMethod" or "GetMethod" or "GetCustomMethod" or
                "GetWebErrorString" or "get_use100Continue" or "set_use100Continue" or
                "GetUrl" or "SetUrl" or "GetUploadProgress" or "GetDownloadProgress" or "IsExecuting" or
                "GetRedirectLimit" or "SetRedirectLimitFromScripting" or "GetChunked" or "SetChunked" or
                "InternalSetRequestHeader" or "GetResponseHeaderKeys" or "GetResponseTrailerKeys" or
                "GetHttpForcedVersion" or "SetHttpForcedVersion" or "SetUploadHandler" or
                "SetDownloadHandler" or "SetCertificateHandler" or "GetTimeoutMsec" or "SetTimeoutMsec" or
                "ClearCookieCache")
                return "R.requests.boundary("+Quote(name)+","+self+","+list+")";
            if(t==typeof(UnityWebRequestAsyncOperation)&&name=="set_webRequest")
                return "("+self+".webRequest="+args[0]+")";
            return null;
        }

        void RegisterWebCallbacks(Type t,string key)
        {
            var contract=typeof(UnityEngine.Networking.IMultipartFormSection);
            if (contract.IsAssignableFrom(t))
            {
                var map=t.GetInterfaceMap(contract);
                var table=new JObject();
                for(int j=0;j<map.TargetMethods.Length;j++)
                    if(Compiles(map.TargetMethods[j].DeclaringType))
                        table[map.InterfaceMethods[j].Name.Substring(4)]=Id(map.TargetMethods[j]);
                types["$multipart"]??=new JObject();
                types["$multipart"][key]=table;
            }
            if (!typeof(UnityEngine.Networking.DownloadHandlerScript).IsAssignableFrom(t)) return;
            var hooks=new JObject();
            foreach(var method in t.GetMethods(Instance))
                if (method.IsVirtual&&method.GetBaseDefinition().DeclaringType==typeof(UnityEngine.Networking.DownloadHandler)&&
                    scripts.Contains(method.DeclaringType.Assembly))hooks[method.Name]=Id(method);
            types["$downloads"]??=new JObject();
            types["$downloads"][key]=hooks;
        }
    }

    internal sealed partial class SceneCompiler
    {
        bool ReadOrigins(string text, string label, SortedSet<string> origins)
        {
            foreach (string entry in (text ?? "").Split(new[] { ' ', '\t', '\r', '\n', ',' }, StringSplitOptions.RemoveEmptyEntries))
            {
                string value = entry.EndsWith("/", StringComparison.Ordinal) ? entry.Substring(0, entry.Length - 1) : entry;
                if (Uri.TryCreate(value, UriKind.Absolute, out var uri) &&
                    (uri.Scheme == Uri.UriSchemeHttps || options.allowInsecureWeb && uri.Scheme == Uri.UriSchemeHttp) &&
                    uri.Port > 0 && (uri.HostNameType == UriHostNameType.IPv4 || uri.HostNameType == UriHostNameType.IPv6 ||
                    uri.HostNameType == UriHostNameType.Dns && uri.Host.Split('.').All(part =>
                        part.Length > 0 && part.Length <= 63 && part[0] != '-' && part[part.Length - 1] != '-' &&
                        part.All(c => c >= 'a' && c <= 'z' || c >= '0' && c <= '9' || c == '-'))))
                {
                    var authority = uri.Scheme + "://" + uri.Host;
                    var explicitPort = authority + ":" + uri.Port.ToString(System.Globalization.CultureInfo.InvariantCulture);
                    // Require an exact authority. This also rules out normalized numeric hosts,
                    // embedded credentials, paths, zone IDs and obscure URL parser differences.
                    if (string.Equals(value, explicitPort, StringComparison.OrdinalIgnoreCase) ||
                        uri.IsDefaultPort && string.Equals(value, authority, StringComparison.OrdinalIgnoreCase))
                    {
                        origins.Add(uri.IsDefaultPort ? authority : explicitPort);
                        continue;
                    }
                }
                report.Error("PS197", label, "Use exact HTTPS origins, optionally with ports. Omit paths, credentials, wildcards, queries and fragments. HTTP requires Experimental HTTP in a private preview.");
                return false;
            }
            return true;
        }

        void ConfigureRequests()
        {
            var origins = new SortedSet<string>(StringComparer.Ordinal);
            if (scripts.SetsCertificateHandler)
                report.Warn("PS332","TLS verification","Only the default trust policy (null certificateHandler) is available. Lens does not expose peer certificates. Custom certificate handlers cannot run.");
            if (scripts.SendsRequests || scripts.UsesVideoUrls || movieUrls.Count > 0)
            {
                var adapters = new SortedSet<string>(StringComparer.Ordinal);
                if (!ReadOrigins(options.webOrigins, "Web origins", origins) ||
                    !ReadOrigins(options.webAdapterOrigins, "HTTP adapter origins", adapters)) return;
                foreach (var video in movieUrls)
                    if (!origins.Contains(video.uri.GetLeftPart(UriPartial.Authority)))
                        report.Error("PS197", video.path, "Add the VideoPlayer server to Web origins before exporting.");
                if (scripts.SendsRequests && origins.Count == 0 && !scripts.UsesLocalPaths)
                    report.Error("PS197", "UnityWebRequest", "Set Web origins in Build and Preview for each server this game uses.");
                if (scripts.WebDecoders) data["webDecoders"] = true;
                if (!adapters.IsSubsetOf(origins))
                    report.Error("PS197", "HTTP adapter origins", "Add every adapter origin to Web origins as well.");
                if (adapters.Count > 0) data["webAdapterOrigins"] = new JArray(adapters);
                if (!options.includeAudio && scripts.UsesVoices) data["webMute"] = true;
                if (scripts.WantsRedirectControl && adapters.Count < origins.Count)
                    report.Warn("PS320", "Direct web requests", "Some Lens hosts follow redirects internally and reject HEAD and OPTIONS. Use the same-origin HTTP adapter for explicit redirect control, sensitive headers and additional methods.");
                if (scripts.WantsWireOptions)
                    report.Warn("PS321", "HTTP framing", "The transport controls chunking and 100-continue negotiation. The request retains the C# options but cannot force server wire behavior.");
                if (scripts.UsesHttpVersion)
                    report.Warn("PS484", "HTTP version", "The Lens negotiates its connection. A forced version requires a matching connection at the same-origin HTTP endpoint. Check connectionVersion before deploying.");
                if (scripts.ReadsResponseTrailers)
                    report.Warn("PS485", "Response trailers", "Direct Lens responses have no trailer API. Supply responseTrailers on the same-origin HTTP endpoint for routes that use trailing fields.");
                if (scripts.UsesDownloadScript)
                    report.Warn("PS322", "Buffered download", "Lens buffers the response before script callbacks and audio decoding. Streaming and compression preferences cannot override the platform decoder.");
                if (options.webResponseBytes > 0) data["webResponseBytes"] = options.webResponseBytes;
                if (options.allowInsecureWeb) data["allowInsecureWeb"] = true;
            }
            data["webOrigins"] = new JArray(origins);
        }
    }
}
