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
        // Preserve the installed managed request pipeline, including custom
        // handlers and continuation state. Socket I/O lives in the Lens host.
        static bool HttpBody(Type t)
        {
            if(t.Namespace=="UnityEngine.Networking"&&ModuleName(t.Assembly)=="UnityEngine.UnityWebRequestModule"){
                while(t.IsNested)t=t.DeclaringType;
                return t.Name is "UnityHttpMessageHandler" or "IUnityHttpMessageHandler" or "IUnityHttpMessageHandlerFactory";
            }
            if(t.Assembly==typeof(object).Assembly&&t.FullName is "SR" or "System.Threading.SpinWait" or "System.Threading.PlatformHelper" or "Internal.Runtime.Augments.RuntimeThread")return true;
            if(t.Namespace=="System.Collections"&&t.Assembly==typeof(object).Assembly){
                var owner=t;
                while(owner.IsNested)owner=owner.DeclaringType;
                if(owner.Name is "Hashtable" or "ArrayList" or "HashHelpers")return true;
            }
            if(t.Name=="<PrivateImplementationDetails>"&&ModuleName(t.Assembly)=="System.Net.Http")return true;
            if(t.Namespace!=null&&t.Namespace.StartsWith("System.Net",StringComparison.Ordinal)){
                if(ModuleName(t.Assembly)=="System.Net.Http")return true;
                if(t.Assembly==typeof(Uri).Assembly&&t.Namespace=="System.Net"){
                    var owner=t;
                    while(owner.IsNested)owner=owner.DeclaringType;
                    if(owner.Name.StartsWith("Cookie",StringComparison.Ordinal)||owner.Name is "PathList" or "HeaderVariantInfo" or "Comparer" or "ValidationHelper")return true;
                }
                if(t.Assembly==typeof(Uri).Assembly&&t.FullName is
                    "System.Net.HttpVersion" or "System.Net.HttpStatusDescription" or "System.Net.Http.DelegatingStream" or
                    "System.Net.Mail.MailAddressParser" or "System.Net.Mail.MailAddress" or
                    "System.Net.Mail.WhitespaceReader" or "System.Net.Mime.MailBnfHelper" or
                    "System.Net.Mail.DotAtomReader" or "System.Net.Mail.DomainLiteralReader" or
                    "System.Net.Mail.QuotedStringFormatReader" or "System.Net.Mail.QuotedPairReader" or
                    "System.Net.Mime.EncodedStreamFactory")return true;
            }
            return t==typeof(Version)||t.Assembly==typeof(Uri).Assembly&&t.FullName=="System.StringExtensions"||
                t.IsGenericType&&t.GetGenericTypeDefinition()==typeof(System.Collections.ObjectModel.Collection<>);
        }

        internal bool UsesHttpClient {get;private set;}
        internal bool UsesHttpInflate {get;private set;}
        static bool TransportMethod(MethodBase m)=>m.Name!=".cctor"&&m.DeclaringType?.Namespace=="System.Net.Http"&&
            m.DeclaringType.Name is ("HttpClientHandler" or "SocketsHttpHandler")&&
            ModuleName(m.DeclaringType.Assembly)=="System.Net.Http";

        // Only the OS transport is replaced. Keep HttpClient, message
        // content, headers, delegating handlers and the Unity handler in IL.
        string TransportBody(MethodBase m)
        {
            if(!TransportMethod(m))return null;
            var name=m.Name;
            UsesHttpClient=UsesWeb=true;
            var unity=typeof(UnityWebRequest).Assembly.GetType("UnityEngine.Networking.UnityHttpMessageHandler");
            if(unity==null)
                throw new NotSupportedException("System.Net.Http needs Unity's managed UnityHttpMessageHandler. Use Unity 6.7.");
            var call="R.requests.http.";
            var head="function(R,a){R.step();return ";
            if(m.IsConstructor&&!m.IsStatic&&m.GetParameters().Length==0){
                var alloc=TranslateCall(unity.GetConstructor(Type.EmptyTypes),true,"null",Array.Empty<string>());
                var cookies=typeof(System.Net.CookieContainer);
                var jar=TranslateCall(cookies.GetConstructor(Type.EmptyTypes),true,"null",Array.Empty<string>());
                var send=Id(cookies.GetMethod("GetCookieHeader",new[]{typeof(Uri)}));
                var receive=Id(cookies.GetMethod("SetCookies",new[]{typeof(Uri),typeof(string)}));
                // Bind each message to its headers, so redirects update
                // the correct request even when other sends are awaiting.
                var message=m.DeclaringType.Assembly.GetType("System.Net.Http.HttpRequestMessage",true);
                var headers=message.GetProperty("Headers");
                var method=message.GetProperty("Method");
                var slots=new[]{headers.GetMethod,message.GetProperty("RequestUri").SetMethod,
                    method.SetMethod,method.PropertyType.GetProperty("Get").GetMethod,
                    message.GetProperty("Content").SetMethod,
                    headers.PropertyType.GetMethod("Remove",new[]{typeof(string)})};
                return head+call+"init(a[0],"+alloc+",()=>"+jar+","+send+","+receive+",["+
                    string.Join(",",slots.Select(s=>Id(s)))+"]);}";
            }
            if(name=="SendAsync"||name=="Dispose"){
                var body=unity.GetMethod(name,Instance,null,m.GetParameters().Select(p=>p.ParameterType).ToArray(),null);
                if(body!=null&&body.DeclaringType==unity)
                    return head+call+(name=="SendAsync"?"send":"dispose")+"(a,"+Id(body)+");}";
            }
            if(name=="get_Properties"){
                var create=TranslateCall(typeof(Dictionary<string,object>).GetConstructor(Type.EmptyTypes),true,"null",Array.Empty<string>());
                return head+"(a[0].$http.properties??="+create+");}";
            }
            if(name.StartsWith("get_",StringComparison.Ordinal)||name.StartsWith("set_",StringComparison.Ordinal)){
                string key=name.Substring(4);
                if(name=="set_AutomaticDecompression")UsesHttpInflate=true;
                if(key is "AllowAutoRedirect" or "MaxAutomaticRedirections" or "UseCookies" or "CookieContainer" or
                    "SupportsRedirectConfiguration" or "SupportsProxy" or "SupportsAutomaticDecompression" or
                    "UseProxy" or "UseDefaultCredentials" or "PreAuthenticate" or "MaxConnectionsPerServer" or
                    "MaxResponseHeadersLength" or "MaxRequestContentBufferSize" or "AutomaticDecompression" or
                    "Proxy" or "DefaultProxyCredentials" or "Credentials" or "ClientCertificateOptions")
                    return head+call+"property("+Quote(key)+",a);}";
            }
            throw new NotSupportedException("Lens Studio owns the HTTPS connection. No socket, client certificate, pooling or custom TLS policy is available for "+m.Name+".");
        }

        string HttpCall(MethodBase m,string self,string[] args)
        {
            var t=m.DeclaringType;
            var name=m.Name;
            if(t.FullName=="UnityEngine.Networking.UnityHttpMessageHandler"&&t.Assembly==typeof(UnityWebRequest).Assembly){
                UsesHttpClient=UsesWeb=true;
                if(name=="SetWebRequestHeaders"&&!m.IsStatic&&args.Length==2)
                    return "(R.requests.http.configure("+self+","+args[0]+","+args[1]+"),R.run("+Id(m)+",["+self+","+string.Join(",",args)+"]))";
            }
            if(t.FullName=="System.Net.NetworkInformation.IPGlobalProperties"&&t.Assembly==typeof(Uri).Assembly){
                // Lens scripts have no host DNS search suffix.
                if(name=="InternalGetIPGlobalProperties")return "(R.networkProperties??={$type:'System.Net.NetworkInformation.IPGlobalProperties'})";
                if(name=="get_DomainName")return Quote("");
            }
            if(t.Assembly==typeof(object).Assembly&&t.FullName=="Internal.Runtime.Augments.RuntimeThread"){
                if(name=="Yield")return "0";
                if(name=="SpinWait")return "(R.step("+args[0]+"),1)";
                if(name=="Sleep")return "("+args[0]+"===0?0:(()=>{throw R.exception('A Lens cannot block its script thread','System.PlatformNotSupportedException')})())";
            }
            if(t==typeof(Exception)&&name=="get_HResult")return "(R.get("+self+").HResult|0)";
            if(t==typeof(Exception)&&name=="set_HResult")return "(R.get("+self+").HResult="+args[0]+")";
            if(t.Assembly!=typeof(UnityWebRequest).Assembly)return null;
            if(t.FullName=="UnityEngine.Networking.IUnityHttpMessageHandlerFactory"){
                // The engine leaves its optional native handler factory null
                // on this host. Preserve the guarded dispatcher and null checks.
                testedContracts.Add(t);
            }
            if(t==typeof(UnityWebRequest)&&name is "set_profilerSource" or "get_responseVersionString")
                return "R.requests.boundary("+Quote(name)+","+self+",["+string.Join(",",args)+"])";
            if(t.Name is "DownloadHandlerStream" or "UploadHandlerStream"){
                UsesHttpClient=UsesSpans=UsesBuffers=UsesWeb=true;
                return "R.requests.http.pipe("+Quote(TypeKey(t))+","+Quote(name)+","+self+",["+string.Join(",",args)+"])";
            }
            return null;
        }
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
                "GetResponseHeaders" or "GetResponseTrailers" or "get_responseVersion" or "get_httpForcedVersion" or "set_httpForcedVersion" or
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
            if(scripts.UsesHttpClient)data["httpClient"]=true;
            if(scripts.UsesHttpInflate)data["httpInflate"]=true;
            data["webOrigins"] = new JArray(origins);
        }
    }
}
