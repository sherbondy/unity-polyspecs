using System;
using System.Collections.Concurrent;
using System.IO;
using System.Net.WebSockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace PolySpecs.Editor
{
    // One reader and one writer per WebSocket. No Unity APIs on these tasks.
    internal sealed class LiveTransport : IDisposable
    {
        readonly CancellationTokenSource cancel=new CancellationTokenSource();
        readonly ConcurrentQueue<string> outgoing=new ConcurrentQueue<string>();
        readonly ConcurrentQueue<JObject> incoming=new ConcurrentQueue<JObject>();
        readonly SemaphoreSlim signal=new SemaphoreSlim(0);
        readonly string key;
        readonly Uri url;
        ClientWebSocket socket;
        internal volatile string Status="Connecting";
        internal volatile bool Paired;
        internal int Devices,Previews,Mounted,Epoch;
        internal int Pending=>outgoing.Count;
        internal LiveTransport(string endpoint,string key)
        {
            url=new Uri(endpoint);this.key=key;
            _=Task.Run(Connect);
        }
        internal bool Receive(out JObject obj)
        {
            if(!incoming.TryDequeue(out obj))return false;
            // A ready message requests a new snapshot. Switch the paired flag
            // on the same thread that consumes it to avoid sending twice.
            string type=(string)obj["t"];
            if(type=="ready"||type=="waiting")Paired=type=="ready";
            if(type=="ready"||type=="waiting"||type=="peers"){
                Devices=(int?)obj["devices"]??0;
                Previews=(int?)obj["previews"]??0;
                Mounted=(int?)obj["mounted"]??0;
                Epoch=(int?)obj["e"]??0;
            }
            return true;
        }
        internal void Send(string str)
        {
            if(cancel.IsCancellationRequested||!Paired)return;
            outgoing.Enqueue(str);signal.Release();
        }
        async Task Connect()
        {
            var token=cancel.Token;
            while(!token.IsCancellationRequested)
            {
                using var connection=CancellationTokenSource.CreateLinkedTokenSource(token);
                using var ws=new ClientWebSocket();
                socket=ws;
                try
                {
                    using var timeout=CancellationTokenSource.CreateLinkedTokenSource(token);
                    timeout.CancelAfter(5000);
                    await ws.ConnectAsync(url,timeout.Token);
                    Status="Waiting for Lens";
                    await Write(ws,new JObject{{"v",1},{"role","unity"},{"t","join"},{"key",key},{"monitor",true},{"textInput",true}}.ToString(Formatting.None),token);
                    var reader=ReadLoop(ws,connection.Token);
                    var writer=WriteLoop(ws,connection.Token);
                    await await Task.WhenAny(reader,writer);
                    Status="Disconnected";
                }
                catch(Exception ex){Status="Retrying • "+ex.GetType().Name;}
                finally
                {
                    Paired=false;connection.Cancel();ws.Abort();
                    while(outgoing.TryDequeue(out _)){}
                    if(!token.IsCancellationRequested)incoming.Enqueue(new JObject{{"t","waiting"}});
                }
                if(!token.IsCancellationRequested)await Task.Delay(1200);
            }
        }
        async Task ReadLoop(ClientWebSocket ws,CancellationToken token)
        {
            var data=new byte[32768];
            while(!token.IsCancellationRequested)
            {
                int offset=0;
                WebSocketReceiveResult result;
                do{
                    if(offset==data.Length)throw new InvalidDataException();
                    result=await ws.ReceiveAsync(new ArraySegment<byte>(data,offset,data.Length-offset),token);
                    if(result.MessageType==WebSocketMessageType.Close)return;
                    if(result.MessageType!=WebSocketMessageType.Text)throw new InvalidDataException();
                    offset+=result.Count;
                }while(!result.EndOfMessage);
                if(incoming.Count>=512)throw new InvalidDataException();
                var message=JObject.Parse(Encoding.UTF8.GetString(data,0,offset));
                if((int?)message["v"]!=1)throw new InvalidDataException();
                string t=(string)message["t"];
                if(t=="ready"||t=="waiting")Status=t=="ready"?"Paired":"Waiting for Lens";
                incoming.Enqueue(message);
            }
        }
        static Task Write(ClientWebSocket ws,string str,CancellationToken token)=>
            ws.SendAsync(new ArraySegment<byte>(Encoding.UTF8.GetBytes(str)),WebSocketMessageType.Text,true,token);
        async Task WriteLoop(ClientWebSocket ws,CancellationToken token)
        {
            while(!token.IsCancellationRequested)
            {
                await signal.WaitAsync(token);
                if(outgoing.TryDequeue(out var message))await Write(ws,message,token);
            }
        }
        public void Dispose(){cancel.Cancel();try{socket?.Abort();}catch(ObjectDisposedException){}}
    }
}
