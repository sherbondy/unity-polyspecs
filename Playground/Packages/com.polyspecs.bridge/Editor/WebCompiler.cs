using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        void RegisterWebCallbacks(Type t,string key)
        {
            var contract=typeof(UnityEngine.Networking.IMultipartFormSection);
            if (contract.IsAssignableFrom(t))
            {
                var map=t.GetInterfaceMap(contract);
                var table=new JObject();
                for(int j=0;j<map.TargetMethods.Length;j++)
                    if(scripts.Contains(map.TargetMethods[j].DeclaringType.Assembly))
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
            if (scripts.SendsRequests)
            {
                var adapters = new SortedSet<string>(StringComparer.Ordinal);
                if (!ReadOrigins(options.webOrigins, "Web origins", origins) ||
                    !ReadOrigins(options.webAdapterOrigins, "HTTP adapter origins", adapters)) return;
                if (origins.Count == 0 && !scripts.UsesLocalPaths)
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
                if (scripts.UsesDownloadScript)
                    report.Warn("PS322", "Buffered download", "Lens buffers the response before script callbacks and audio decoding. Streaming and compression preferences cannot override the platform decoder.");
                if (options.webResponseBytes > 0) data["webResponseBytes"] = options.webResponseBytes;
                if (options.allowInsecureWeb) data["allowInsecureWeb"] = true;
            }
            data["webOrigins"] = new JArray(origins);
        }
    }
}
