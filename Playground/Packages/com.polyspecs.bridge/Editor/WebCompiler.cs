using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        void ConfigureRequests()
        {
            var origins = new SortedSet<string>(StringComparer.Ordinal);
            if (scripts.SendsRequests)
            {
                var fields = (options.webOrigins ?? "").Split(new[] { ' ', '\t', '\r', '\n', ',' },
                    StringSplitOptions.RemoveEmptyEntries);
                foreach (string entry in fields)
                {
                    string value=entry.EndsWith("/",StringComparison.Ordinal) ? entry.Substring(0,entry.Length-1) : entry;
                    if (!Uri.TryCreate(value, UriKind.Absolute, out var uri) ||
                        uri.Scheme != Uri.UriSchemeHttps || uri.HostNameType != UriHostNameType.Dns ||
                        !uri.IsDefaultPort || !uri.Host.Contains('.') || uri.Host.EndsWith(".",StringComparison.Ordinal) ||
                        !uri.Host.All(c=>c>='a'&&c<='z'||c>='0'&&c<='9'||c=='-'||c=='.') ||
                        !(string.Equals(value,"https://"+uri.Host,StringComparison.OrdinalIgnoreCase) ||
                          string.Equals(value,"https://"+uri.Host+":443",StringComparison.OrdinalIgnoreCase)))
                    {
                        report.Error("PS197", "HTTPS origins", "Enter HTTPS origins with DNS names only. Omit paths, credentials, wildcards, query parameters and custom ports.");
                        return;
                    }
                    origins.Add("https://" + uri.Host);
                }
                if (origins.Count == 0)
                    report.Error("PS197", "UnityWebRequest", "Set HTTPS origins in Build and Preview for this scene. Use public read-only endpoints that accept GET, or remove the request.");
            }
            data["webOrigins"]=new JArray(origins);
        }
    }
}
