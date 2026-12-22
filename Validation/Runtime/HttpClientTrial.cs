#if UNITY_6000_7_OR_NEWER
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using UnityEngine;
using UnityEngine.Networking;

// Both players use this script unchanged. Only the test's loopback service
// and its temporary port are supplied by the runner.
public sealed class HttpClientTrial : MonoBehaviour
{
    public string origin, direct;
    public bool complete;
    public string failed;
    public Run active;

    async void Start()
    {
        active = new Run();
        try
        {
            await active.Direct(direct);
            await active.Compare(origin);
            await active.UnityTransport(origin);
            complete = true;
        }
        catch (Exception e) { failed = active.stage + ": " + e.Message; }
    }

    sealed class Stamp : DelegatingHandler
    {
        public int calls;
        public Stamp(HttpMessageHandler inner) : base(inner) { }

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage msg, CancellationToken token)
        {
            msg.Headers.Add("X-Lab", "raven");
            var response = await base.SendAsync(msg, token).ConfigureAwait(false);
            response.Headers.Add("X-Stamp", "received");
            calls++;
            return response;
        }
    }

    public sealed class Run
    {
        public string stage;
        public int checks, messages, redirects, cancellations, bodies;
        void Check(bool value, string label)
        {
            if (!value) throw new InvalidOperationException(stage + " / " + label);
            ++checks;
        }

        static string Header(HttpResponseMessage r, string name) => r.Headers.GetValues("X-Lab-" + name).Single();

        async Task Echo(HttpResponseMessage response, string verb, byte[] expected)
        {
            using (response)
            {
                response.EnsureSuccessStatusCode();
                Check(Header(response, "Verb") == verb, "method");
                Check(Header(response, "Custom") == "yes", "request header");
                Check(response.Headers.GetValues("X-Stamp").Single() == "received", "return header");
                Check(Header(response, "Bytes") == (expected?.Length ?? 0).ToString(), "sent length");
                byte[] bytes = await response.Content.ReadAsByteArrayAsync();
                if (verb == "HEAD") Check(bytes.Length == 0, "no body");
                else if (expected == null) Check(Encoding.UTF8.GetString(bytes) == "café / 雪", "text");
                else Check(bytes.SequenceEqual(expected), "binary echo");
                ++messages;
            }
        }

        async Task Encoded(string root, bool directHost)
        {
            stage = directHost ? "direct gzip" : "adapter compression";
            using (var h = new HttpClientHandler { UseProxy = false })
            {
                Check(h.SupportsAutomaticDecompression && h.AutomaticDecompression == DecompressionMethods.None, "defaults");
                h.MaxRequestContentBufferSize = 12;
                Check(h.MaxRequestContentBufferSize == 0, "legacy request limit");
                h.AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate;
                Check((int)h.AutomaticDecompression == 3, "flags");
                using (var client = new HttpClient(h) { BaseAddress = new Uri(root) })
                {
                    using (var msg = await client.GetAsync("encoded/gzip"))
                    {
                        Check(msg.IsSuccessStatusCode, "gzip status");
                        Check(await msg.Content.ReadAsStringAsync() == "ledger / 雪 / 175", "decoded body");
                        Check(!msg.Content.Headers.ContentEncoding.Any(), "removed encoding");
                        if (!directHost) Check(Header(msg, "Accept") == "gzip, deflate", "negotiation");
                    }
                    if (directHost) return;
                    using (var msg = await client.GetAsync("encoded/raw"))
                    {
                        Check(await msg.Content.ReadAsStringAsync() == "ledger / 雪 / 175", "raw deflate");
                        Check(!msg.Content.Headers.ContentEncoding.Any(), "removed deflate");
                    }
                    using (var msg = await client.GetAsync("encoded/stack"))
                    {
                        Check(msg.Content.Headers.ContentEncoding.Single() == "deflate", "remaining coding");
                        var remaining = await msg.Content.ReadAsByteArrayAsync();
                        Check(remaining.SequenceEqual(Convert.FromBase64String("y0lNSU8tUtBXeDl7lYK+gqG5KQA=")), "outer layer");
                    }
                    using (var msg = await client.GetAsync("encoded/unknown"))
                    {
                        Check(msg.Content.Headers.ContentEncoding.Single() == "custom", "unknown coding");
                        Check(await msg.Content.ReadAsStringAsync() == "ledger / 雪 / 175", "preserved payload");
                    }
                    using (var msg = await client.GetAsync("encoded/long"))
                    {
                        var bytes = await msg.Content.ReadAsByteArrayAsync();
                        Check(bytes.Length == 98304 && bytes[0] == 66 && bytes[16384] == 66 && bytes[98303] == 66, "multiple buffers");
                    }
                    bool locked = false;
                    try { h.AutomaticDecompression = DecompressionMethods.None; }
                    catch (InvalidOperationException) { locked = true; }
                    Check(locked, "handler frozen");
                }
            }
            using (var client = new HttpClient(new HttpClientHandler { UseProxy = false }))
            using (var msg = await client.GetAsync(root + "/encoded/gzip"))
            {
                var bytes = await msg.Content.ReadAsByteArrayAsync();
                Check(bytes.SequenceEqual(Convert.FromBase64String("H4sIAAAAAAAAE8tJTUlPLVLQV3g5e5WCvoKhuSkAhC9FvxIAAAA=")), "preserved gzip");
                Check(msg.Content.Headers.ContentEncoding.Single() == "gzip", "disabled");
            }
        }

        public async Task Direct(string origin)
        {
            await Encoded(origin, true);
            stage = "direct HTTP";
            using (var c = new HttpClient { BaseAddress = new Uri(origin) })
            {
                byte[] bytes = await c.GetByteArrayAsync("bytes");
                Check(bytes.Length == 13 && bytes[1] == 131 && bytes[2] == 255 && bytes[12] == 77, "bytes");
                using (var r = await c.PostAsync("echo?name=direct", new StringContent("fruit 🍐")))
                {
                    Check(r.StatusCode == HttpStatusCode.OK, "POST status");
                    Check(Header(r, "Route") == "/echo?name=direct", "path");
                    Check(await r.Content.ReadAsStringAsync() == "fruit 🍐", "POST text");
                }
                using (var r = await c.GetAsync("empty"))
                {
                    Check(r.StatusCode == HttpStatusCode.NoContent, "empty response");
                    Check((await r.Content.ReadAsByteArrayAsync()).Length == 0, "empty content");
                }
                using (var r = await c.DeleteAsync("missing"))
                {
                    Check(r.StatusCode == HttpStatusCode.NotFound, "DELETE status");
                    Check(await r.Content.ReadAsStringAsync() == "missing", "DELETE error body");
                }
                using (var request = new HttpRequestMessage(HttpMethod.Get, "partial"))
                {
                    request.Headers.Range = new RangeHeaderValue(1, 4);
                    using (var r = await c.SendAsync(request))
                    {
                        Check(r.StatusCode == HttpStatusCode.PartialContent, "range status");
                        Check(r.Content.Headers.ContentRange.Length == 6, "range length");
                        Check(r.Content.Headers.ContentRange.From == 1 && r.Content.Headers.ContentRange.To == 4, "range positions");
                        Check(await r.Content.ReadAsStringAsync() == "bcde", "range data");
                    }
                }
            }
        }

        public async Task Compare(string origin)
        {
            await Encoded(origin, false);
            var root = new Uri(origin + "/");
            stage = "methods";
            var route = new Stamp(new HttpClientHandler { UseProxy = false, MaxConnectionsPerServer = 2 });
            using (var c = new HttpClient(route) { BaseAddress = root, Timeout = TimeSpan.FromSeconds(20) })
            {
                c.DefaultRequestHeaders.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json", 0.9));
                c.DefaultRequestHeaders.AcceptLanguage.ParseAdd("en-US, de;q=0.6");
                foreach (string verb in new[] { "GET", "HEAD", "OPTIONS", "DELETE", "PUT", "POST", "PATCH", "MERGE", "PROPFIND" })
                {
                    stage = verb;
                    using (var m = new HttpRequestMessage(new HttpMethod(verb), "items/../echo"))
                    {
                        byte[] expected = null;
                        if (verb == "PUT" || verb == "POST" || verb == "PATCH")
                        {
                            expected = new byte[] { 0, 170, 255, 7 };
                            m.Content = new ByteArrayContent(new byte[] { 99, 0, 170, 255, 7, 98 }, 1, 4);
                            m.Content.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
                        }
                        await Echo(await c.SendAsync(m, HttpCompletionOption.ResponseHeadersRead), verb, expected);
                    }
                }
                Check(messages == route.calls, "delegating handler");

                stage = "typed content";
                const string text = "{\"stage\":\"été ☀\"}";
                using (var content = new StringContent(text, Encoding.UTF8, "application/json"))
                using (var r = await c.PostAsync("echo", content))
                {
                    Check(r.Content.Headers.ContentType.MediaType == "application/json", "media type");
                    Check(r.Content.Headers.ContentType.CharSet == "utf-8", "character set");
                    Check(await r.Content.ReadAsStringAsync() == text, "UTF-8");
                    ++bodies;
                }
                stage = "form";
                var form = new Dictionary<string, string> { ["a b"] = "+ % 雪" };
                using (var content = new FormUrlEncodedContent(form))
                using (var r = await c.PostAsync("echo", content))
                {
                    Check(r.Content.Headers.ContentType.MediaType == "application/x-www-form-urlencoded", "form type");
                    Check(await r.Content.ReadAsStringAsync() == "a+b=%2B+%25+%E9%9B%AA", "form bytes");
                    ++bodies;
                }
                stage = "multipart";
                using (var content = new MultipartFormDataContent("boundary-2468"))
                {
                    content.Add(new StringContent("alpha"), "note");
                    content.Add(new ByteArrayContent(new byte[] { 32, 0, 128, 255 }), "file", "a.bin");
                    var reference = await content.ReadAsByteArrayAsync();
                    using (var r = await c.PostAsync("echo", content))
                    {
                        Check(r.Content.Headers.ContentType.MediaType == "multipart/form-data", "multipart type");
                        Check((await r.Content.ReadAsByteArrayAsync()).SequenceEqual(reference), "multipart bytes");
                        ++bodies;
                    }
                }
                stage = "streams";
                using (var stream = new MemoryStream(new byte[] { 98, 180, 255, 0, 1, 2, 3, 42 }))
                {
                    stream.Position = 1;
                    using (var content = new StreamContent(stream, 3))
                    using (var r = await c.PutAsync("echo", content))
                    using (var body = await r.Content.ReadAsStreamAsync())
                    using (var dst = new MemoryStream())
                    {
                        await body.CopyToAsync(dst, 3);
                        Check(dst.ToArray().SequenceEqual(new byte[] { 180, 255, 0, 1, 2, 3, 42 }), "partial read");
                        Check(body.ReadByte() == -1, "end of stream");
                        ++bodies;
                    }
                }
                stage = "parallel requests";
                var tasks = Enumerable.Range(0, 5).Select(i => c.GetStringAsync("echo?slot=" + i)).ToArray();
                var result = await Task.WhenAll(tasks);
                Check(result.Length == 5 && result.All(s => s == "café / 雪"), "all results");

                stage = "response error";
                using (var r = await c.GetAsync("missing"))
                {
                    Check(r.StatusCode == HttpStatusCode.NotFound && !r.IsSuccessStatusCode, "status");
                    Check(await r.Content.ReadAsStringAsync() == "missing", "error body");
                    bool caught = false;
                    try { r.EnsureSuccessStatusCode(); }
                    catch (HttpRequestException) { caught = true; }
                    Check(caught, "exception");
                }

                stage = "cookie jar";
                using (var r = await c.GetAsync("session")) r.EnsureSuccessStatusCode();
                using (var r = await c.GetAsync("echo")) Check(Header(r, "Cookie") == "yes", "returned");
                using (var other = new HttpClient(new HttpClientHandler { UseProxy = false }))
                using (var r = await other.GetAsync(new Uri(root, "echo"))) Check(Header(r, "Cookie") == "no", "separate client");
                using (var r = await c.GetAsync("session/end")) r.EnsureSuccessStatusCode();
                using (var r = await c.GetAsync("echo")) Check(Header(r, "Cookie") == "no", "expired");

                c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", "sample-only");
                foreach (var verb in new[] { "GET", "HEAD", "OPTIONS", "DELETE", "PUT", "POST", "PATCH", "MERGE", "PROPFIND" })
                foreach (int code in new[] { 300, 301, 302, 303, 307, 308 })
                {
                    stage = verb + " redirect " + code;
                    bool write = verb == "PUT" || verb == "POST" || verb == "PATCH";
                    bool get = code <= 303 && verb == "POST";
                    using (var m = new HttpRequestMessage(new HttpMethod(verb), "redirect/" + code + "#client"))
                    {
                        if (write) m.Content = new StringContent("round");
                        using (var r = await c.SendAsync(m))
                        {
                            Check(r.StatusCode == HttpStatusCode.OK, "followed");
                            Check(Header(r, "Verb") == (get ? "GET" : verb), "method");
                            Check(Header(r, "Auth") == "no", "no forwarded authorization");
                            Check(Header(r, "Bytes") == (write && !get ? "5" : "0"), "body");
                            Check(r.RequestMessage.RequestUri.PathAndQuery == "/echo?arrived=" + code, "effective URI");
                            Check(r.RequestMessage.RequestUri.Fragment == "#client", "inherited fragment");
                            Check(r.RequestMessage.Method.Method == Header(r, "Verb"), "effective method");
                            ++redirects;
                        }
                    }
                }
            }
            stage = "redirect cap";
            using (var options = new HttpClientHandler { UseProxy = false, MaxAutomaticRedirections = 1 })
            using (var c = new HttpClient(options) { BaseAddress = root })
            {
                using (var r = await c.GetAsync("hop"))
                {
                    Check((int)r.StatusCode == 308, "return last hop");
                    Check(r.Headers.Location.OriginalString == "../echo?arrived=308", "last location");
                    Check(r.RequestMessage.RequestUri.AbsolutePath == "/redirect/308", "last path");
                }
                using (var r = await c.GetAsync("loop"))
                {
                    Check((int)r.StatusCode == 302, "return loop");
                    Check(r.Headers.Location.OriginalString == "/loop", "loop location");
                }
                using (var r = await c.GetAsync("with-fragment#first"))
                {
                    Check(r.RequestMessage.RequestUri.Fragment == "#second", "explicit redirect fragment");
                }
            }
            stage = "manual redirect";
            using (var options = new HttpClientHandler { UseProxy = false, AllowAutoRedirect = false })
            using (var c = new HttpClient(options) { BaseAddress = root })
            using (var r = await c.GetAsync("redirect/302"))
            {
                Check((int)r.StatusCode == 302, "manual status");
                Check(r.Headers.Location.OriginalString == "../echo?arrived=302", "location");
                bool locked = false;
                try { options.AllowAutoRedirect = true; }
                catch (InvalidOperationException) { locked = true; }
                Check(locked, "locked options");
            }

            stage = "cancellation";
            using (var c = new HttpClient { BaseAddress = root })
            {
                foreach (bool before in new[] { true, false })
                using (var cts = new CancellationTokenSource())
                {
                    bool stopped = false;
                    if (before) cts.Cancel();
                    var request = c.GetAsync("slow", cts.Token);
                    if (!before) cts.Cancel();
                    try { using (await request) { } }
                    catch (OperationCanceledException) { stopped = true; }
                    Check(stopped, "canceled");
                    ++cancellations;
                }
                Check(await c.GetStringAsync("echo") == "café / 雪", "client still usable");
            }
        }

        public async Task UnityTransport(string origin)
        {
            stage = "Unity handler";
            using (var engine = new UnityHttpMessageHandler { CertificateHandler = null, HttpForcedVersion = HttpForcedVersion.NotForced })
            using (var c = new HttpClient(engine))
            {
                Check(engine.CertificateHandler == null, "host trust");
                Check(engine.HttpForcedVersion == HttpForcedVersion.NotForced, "protocol negotiation");
                using (var r = await c.GetAsync(origin + "/echo"))
                {
                    Check(r.IsSuccessStatusCode, "explicit handler response");
                    Check(await r.Content.ReadAsStringAsync() == "café / 雪", "explicit handler body");
                }
            }
            stage = "Unity HTTP version";
            using (var engine = new UnityHttpMessageHandler { HttpForcedVersion = HttpForcedVersion.HTTP1_1 })
            using (var c = new HttpClient(engine))
            using (var r = await c.GetAsync(origin + "/bytes"))
            {
                Check(r.IsSuccessStatusCode, "response");
                Check(r.Version.Major == 1 && r.Version.Minor == 1, "HTTP/1.1");
                Check((await r.Content.ReadAsByteArrayAsync())[1] == 131, "binary");
            }
        }
    }
}
#endif
