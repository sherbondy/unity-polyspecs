using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Security.Cryptography;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using TMPro;
using UnityEditor;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;
using static PolySpecs.Editor.Format;
using Object=UnityEngine.Object;
using Debug=UnityEngine.Debug;

namespace PolySpecs.Editor
{
    /// <summary>Unity-hosted simulation. The paired development Lens owns the visuals and sends input back.</summary>
    [InitializeOnLoad]
    public static class PlayToLens
    {
        const string Prefix="PolySpecs.Live.";
        const string Local="ws://127.0.0.1:7568";
        static LiveTransport connection;
        static PlayInput pump;
        static List<Tracked> tracked;
        static LiveMeshFeed meshFeed;
        static readonly List<Material> shared=new List<Material>();
        static double nextFrame,nextAudit;
        static int sequence,epoch;
        static bool treeChanged,reloading;
        static readonly HashSet<int> members=new HashSet<int>();
        static readonly List<GameObject> roots=new List<GameObject>();
        static bool snapshot;
        static readonly LiveKeyboard keyboard=new LiveKeyboard();
        static readonly LiveTouchscreen touches=new LiveTouchscreen();
        /// <summary>Route tracked presses to a virtual Unity Input System Touchscreen in Play Mode. Off by default.</summary>
        public static bool TouchInput
        {
            get=>SessionState.GetBool(Prefix+"touchInput",false);
            set{
                if(value==TouchInput)return;
                SessionState.SetBool(Prefix+"touchInput",value);
                if(!value)touches.Close();
                Resync();
            }
        }
        /// <summary>Held contacts received for the virtual touchscreen, before Unity applies the queued input events.</summary>
        public static int TouchCount=>touches.Count;
        static bool RoutesUi=>TouchInput&&UnityEngine.EventSystems.EventSystem.current&&
            UnityEngine.EventSystems.EventSystem.current.currentInputModule is UnityEngine.InputSystem.UI.InputSystemUIInputModule;
        /// <summary>Allow non-sensitive single-line XR text input during Play Mode. Off by default. Rebuild the host after enabling.</summary>
        public static bool TextInput
        {
            get=>SessionState.GetBool(Prefix+"textInput",false);
            set{
                SessionState.SetBool(Prefix+"textInput",value);
                if(!value)keyboard.Reset(connection);
            }
        }
        static string problem;
        /// <summary>The active endpoint. Plain WebSocket is restricted to loopback.</summary>
        public static string Endpoint=>SessionState.GetString(Prefix+"url",Local);
        /// <summary>True while the preview transport is enabled in this editor session.</summary>
        public static bool Enabled=>SessionState.GetBool(Prefix+"enabled",false);
        /// <summary>True after both the Unity host and a Lens have joined the relay.</summary>
        public static bool Paired=>connection?.Paired??false;
        /// <summary>Number of connected clients reporting SPECS hardware outside Lens Studio.</summary>
        public static int DeviceCount=>Paired?connection.Devices:0;
        /// <summary>Number of Lens Studio clients, including off-screen previews.</summary>
        public static int PreviewCount=>Paired?connection.Previews:0;
        /// <summary>Number of SPECS clients that acknowledged mounting the current scene in Edit or Play Mode.</summary>
        public static int MountedDevices=>Paired&&epoch>0&&connection.Epoch==epoch?connection.Mounted:0;
        /// <summary>Human-readable connection status.</summary>
        public static string Status=>problem??connection?.Status??"Stopped";
        /// <summary>Count of delta frames sent after the most recent snapshot.</summary>
        public static int Sequence=>sequence;
        /// <summary>Input events applied on Unity’s main thread since this connection started or scripts reloaded.</summary>
        public static int Inputs {get;private set;}
        /// <summary>Most recent full snapshot generation.</summary>
        public static int Epoch=>epoch;
        static string Secret(string name,int length=24){
            string key=SessionState.GetString(Prefix+name,"");
            if(key.Length==0){
                using var rng=RandomNumberGenerator.Create();
                var bytes=new byte[length];rng.GetBytes(bytes);
                key=BitConverter.ToString(bytes).Replace("-","");
                SessionState.SetString(Prefix+name,key);
            }
            return key;
        }
        static string LanHost=>SessionState.GetString(Prefix+"lanHost","");
        static string LanKey=>Secret("lanKey",32);
        static string Gateway=>SessionState.GetString(Prefix+"gateway","");
        /// <summary>True when a WSS gateway forwards the encrypted Lens connection to a loopback-only device port.</summary>
        public static bool Tunnel=>WiFi&&!string.IsNullOrEmpty(Gateway);
        /// <summary>Pair a Lens through a WSS tunnel to 127.0.0.1:7569. The application-layer key stays on the Mac and the Lens.</summary>
        public static void StartTunnel(string endpoint)
        {
            if(!Uri.TryCreate(endpoint,UriKind.Absolute,out var uri)||uri.Scheme!="wss"||
                uri.HostNameType!=UriHostNameType.Dns||!string.IsNullOrEmpty(uri.UserInfo)||
                !string.IsNullOrEmpty(uri.Query)||!string.IsNullOrEmpty(uri.Fragment)||uri.IsLoopback)
                throw new ArgumentException("Use a wss:// tunnel hostname without credentials, query or fragment.");
            Configure(Local,null,null,"127.0.0.1",uri.AbsoluteUri);
        }
        /// <summary>The URL built into the development Lens. Local Wi-Fi uses a separate Lens-only port.</summary>
        public static string LensEndpoint=>Tunnel?Gateway:string.IsNullOrEmpty(LanHost)?Endpoint:"ws://"+LanHost+":7569";
        /// <summary>True for a local editor with a second encrypted device listener.</summary>
        public static bool WiFi=>!string.IsNullOrEmpty(LanHost)&&Enabled;
        internal static bool PrivateAddress(string address)
        {
            if(!IPAddress.TryParse(address,out var ip)||ip.AddressFamily!=AddressFamily.InterNetwork||address!=ip.ToString())return false;
            var p=ip.GetAddressBytes();
            return p[0]==10||p[0]==172&&p[1]>=16&&p[1]<32||p[0]==192&&p[1]==168;
        }
        /// <summary>Local RFC 1918 IPv4 interfaces available to a paired Lens.</summary>
        public static string[] LocalAddresses()
        {
            return NetworkInterface.GetAllNetworkInterfaces()
                .Where(n=>n.NetworkInterfaceType!=NetworkInterfaceType.Loopback&&n.OperationalStatus!=OperationalStatus.Down)
                .SelectMany(n=>n.GetIPProperties().UnicastAddresses).Select(a=>a.Address.ToString())
                .Where(PrivateAddress).Distinct().ToArray();
        }
        /// <summary>Start a development player for this Wi-Fi network. No external relay is needed.</summary>
        public static void StartWiFi(string address)
        {
            // Loopback is available for the encrypted transport conformance test.
            if(address!="127.0.0.1"&&!LocalAddresses().Contains(address))
                throw new ArgumentException("Select a private IPv4 address assigned to this computer.");
            Configure(Local,null,null,address);
        }
        internal static string LensKey=>Secret("lens");
        internal static string UnityKey=>Secret("unity");
        static PlayToLens()
        {
            AssemblyReloadEvents.beforeAssemblyReload+=()=>{reloading=true;Shutdown();};
            EditorApplication.quitting+=Stop;
            EditorApplication.playModeStateChanged+=mode=>{
                if(mode==PlayModeStateChange.EnteredPlayMode||mode==PlayModeStateChange.EnteredEditMode)Rebind();
                if(mode==PlayModeStateChange.ExitingPlayMode||mode==PlayModeStateChange.ExitingEditMode)Shutdown();
            };
            EditorApplication.delayCall+=()=>{if(!reloading&&connection==null)Rebind();};
            EditorApplication.update+=Update;
            EditorApplication.hierarchyChanged+=()=>treeChanged=true;
            Undo.undoRedoPerformed+=Resync;
        }
        /// <summary>Launch a loopback relay, or connect to a separately configured WSS relay with credentials.</summary>
        public static void Start(string endpoint=Local,string lensKey=null,string editorKey=null)=>Configure(endpoint,lensKey,editorKey,"");
        static void Configure(string endpoint,string lensKey,string editorKey,string lan,string gateway="")
        {
            if(!Uri.TryCreate(endpoint,UriKind.Absolute,out var uri)||!(endpoint==Local||uri.Scheme=="wss")||!string.IsNullOrEmpty(uri.UserInfo))
                throw new ArgumentException("Use the loopback default or a wss:// endpoint.");
            if(endpoint!=Local&&(string.IsNullOrEmpty(lensKey)||string.IsNullOrEmpty(editorKey)||editorKey==lensKey||
                !new[]{lensKey,editorKey}.All(k=>System.Text.RegularExpressions.Regex.IsMatch(k,@"\A[A-Za-z0-9_-]{24,128}\z"))))
                throw new ArgumentException("A remote development relay needs distinct 24–128 character pairing keys.");
            bool switching=Endpoint!=endpoint||lan!=LanHost||Gateway!=gateway;
            Stop();
            if(switching)Forget();
            Inputs=0;sequence=0;epoch=0;nextFrame=0;
            SessionState.SetString(Prefix+"lanHost",lan);
            SessionState.SetString(Prefix+"gateway",gateway);
            SessionState.SetString(Prefix+"url",endpoint);
            if(endpoint==Local)LaunchRelay();
            else{
                SessionState.SetString(Prefix+"lens",lensKey);
                SessionState.SetString(Prefix+"unity",editorKey);
            }
            SessionState.SetBool(Prefix+"enabled",true);Rebind();
        }
        /// <summary>Build a development Lens paired to this session. Keep the output private and rotate keys if shared.</summary>
        public static BuildReport BuildHost(string outputDirectory,bool package=true,string lensStudio=null,bool native=true,string extension=null)
        {
            if(!Enabled)throw new InvalidOperationException("Start a Play to Lens session before building its host.");
            var options=new BuildOptions{mode=BuildMode.Live,liveTextInput=TextInput,packageId="dev.polyspecs.player",endpoint=LensEndpoint,encryptedLan=WiFi,pairingKey=WiFi?LanKey:LensKey,native=native,extension=extension??""};
            if(!string.IsNullOrEmpty(lensStudio))options.lensStudio=lensStudio;
            return LensBuild.Build(outputDirectory,options,package);
        }
        static void LaunchRelay()
        {
            var relay=Path.Combine(PackageRoot,"Tools~","relay.cjs");
            var start=new ProcessStartInfo(Format.Node,"\""+relay+"\" --parent "+Process.GetCurrentProcess().Id)
                {UseShellExecute=false,CreateNoWindow=true};
            start.EnvironmentVariables["POLYSPECS_KEY"]=LensKey;
            start.EnvironmentVariables["POLYSPECS_EDITOR_KEY"]=UnityKey;
            if(!string.IsNullOrEmpty(LanHost)){
                start.EnvironmentVariables["POLYSPECS_LAN_HOST"]=LanHost;
                start.EnvironmentVariables["POLYSPECS_LAN_KEY"]=LanKey;
            }
            using var process=Process.Start(start)??throw new IOException("Install Node 20 or later and set POLYSPECS_NODE.");
            SessionState.SetInt(Prefix+"pid",process.Id);
            SessionState.SetString(Prefix+"start",process.StartTime.ToUniversalTime().Ticks.ToString());
        }
        /// <summary>Stop the bridge and its own relay. Reusable pairing credentials last only for this editor session.</summary>
        public static void Stop()
        {
            SessionState.SetBool(Prefix+"enabled",false);
            Shutdown();
            if(pump)Object.DestroyImmediate(pump.gameObject);
            int pid=SessionState.GetInt(Prefix+"pid",0);
            if(pid>0)try
            {
                using var proc=Process.GetProcessById(pid);
                if(proc.StartTime.ToUniversalTime().Ticks.ToString()==SessionState.GetString(Prefix+"start","")&&
                   proc.ProcessName.IndexOf("node",StringComparison.OrdinalIgnoreCase)>=0){
                    proc.Kill();
                    proc.WaitForExit(1000);
                }
            }
            catch(ArgumentException){}
            catch(InvalidOperationException){}
            SessionState.SetInt(Prefix+"pid",0);
            problem=null;
        }
        /// <summary>Stop any connection, invalidate both keys and require a new development Lens.</summary>
        public static void RotateKeys()
        {
            Stop();TextInput=false;TouchInput=false;Forget();
        }
        static void Forget(){
            foreach(var key in new[]{"lens","unity","lanKey","lanHost","gateway"})SessionState.EraseString(Prefix+key);
        }
        static void Shutdown()
        {
            touches.Close();
            keyboard.Reset(connection);
            connection?.Dispose();connection=null;
            LensBridge.OnSend-=Send;
            SpatialInput.Reset();tracked=null;meshFeed=null;
            members.Clear();LiveObjectIds.Reset();
        }
        static void Rebind()
        {
            if(!Enabled)return;
            if(pump)pump.BeforeUpdate=Drain;
            if(connection==null)connection=new LiveTransport(Endpoint,UnityKey);
            LensBridge.OnSend-=Send;LensBridge.OnSend+=Send;
            if(Application.isPlaying&&!pump)
            {
                var go=new GameObject("PolySpecs Input"){hideFlags=HideFlags.HideAndDontSave};
                Object.DontDestroyOnLoad(go);pump=go.AddComponent<PlayInput>();pump.BeforeUpdate=Drain;
            }
            Resync();
        }
        /// <summary>Send a complete replacement snapshot on the next connected update.</summary>
        public static void Resync(){snapshot=true;problem=null;}
        static void Send(string topic,string value)
        {
            if(connection!=null&&connection.Pending<128)
                connection.Send(JsonConvert.SerializeObject(new{v=1,t="message",topic,value}));
        }
        static readonly Pose[] handFrame=new Pose[SpecsHands.JointCount];
        static Vector3 Point(JToken array,int i=0)=>new Vector3((float)array[i],(float)array[i+1],(float)array[i+2]);
        static Quaternion Orientation(JToken array,int i=0)=>new Quaternion((float)array[i],(float)array[i+1],(float)array[i+2],(float)array[i+3]);
        static void Spatial(JObject m)
        {
            var slot=(SpatialSource)(int)m["slot"];
            if((bool?)m["cancel"]==true){SpatialInput.Cancel(slot);return;}
            var ray=m["ray"];
            if(slot!=SpatialSource.Touch)
            {
                var joints=m["joints"];
                uint mask=(uint)m["mask"];
                if(mask==0)SpecsHands.Lost(slot);
                else{
                    for(int i=0;i<handFrame.Length;i++)
                        handFrame[i]=new Pose(Point(joints,i*7),Orientation(joints,i*7+3));
                    SpecsHands.Submit(slot,handFrame,mask,(uint)m["estimated"]);
                }
            }
            int id=(int)m["id"];
            var item=id!=0?tracked?.Find(o=>o.id==id):null;
            var go=item!=null&&item.t?item.t.gameObject:null;
            bool held=(bool)m["held"];
            if(held&&go&&!RoutesUi&&!SpatialInput.Get(slot).Held&&go.TryGetComponent<Button>(out var btn)&&btn.isActiveAndEnabled&&btn.IsInteractable())
                btn.onClick.Invoke();
            SpatialInput.Submit(slot,(SpatialMode)(int)m["mode"],new Vector2((float)m["x"],(float)m["y"]),
                new Ray(Point(ray),Point(ray,3)),Point(m["point"]),Orientation(m["rotation"]),go,held,(float)m["strength"]);
        }
        static void Drain()
        {
            if(connection==null)return;
            while(connection!=null&&connection.Receive(out var m))
            {
                switch((string)m["t"])
                {
                    case "ready":case "resync":Resync();break;
                    case "waiting":touches.Close();keyboard.Reset(connection);SpatialInput.Reset();break;
                    case "touches":
                        if(Application.isPlaying&&!EditorApplication.isPaused&&TouchInput&&touches.Receive(m,epoch))Inputs++;
                        break;
                    case "text":if(keyboard.Receive(m,connection))Inputs++;break;
                    case "message":LensBridge.Receive((string)m["topic"],(string)m["value"]);break;
                    case "surface":
                        if(m["hit"] is JArray hit&&hit.Count==6)SpecsSurface.Submit(Point(hit),Point(hit,3));
                        else SpecsSurface.Clear();
                        break;
                    case "spatial":
                        if(Application.isPlaying&&!EditorApplication.isPaused){keyboard.Observe(m,epoch);Spatial(m);Inputs++;}
                        break;
                    case "input":
                        if(!Application.isPlaying||EditorApplication.isPaused)break;
                        var pointer=new Vector2((float)m["x"],(float)m["y"]);
                        bool pressed=(bool)m["held"];
                        int target=(int)m["id"];
                        if(pressed&&!RoutesUi&&!SpecsInput.Held&&target!=0&&tracked!=null)
                        {
                            var item=tracked.Find(o=>o.id==target);
                            if(item!=null&&item.t&&item.t.TryGetComponent<Button>(out var button)&&button.isActiveAndEnabled&&button.IsInteractable())
                                button.onClick.Invoke();
                        }
                        SpecsInput.Submit(pointer,pressed);Inputs++;break;
                }
            }
        }
        static double nextHealthCheck;
        static void Update()
        {
            if(Enabled&&Endpoint==Local&&EditorApplication.timeSinceStartup>=nextHealthCheck)
            {
                nextHealthCheck=EditorApplication.timeSinceStartup+2;
                bool alive=false;
                int pid=SessionState.GetInt(Prefix+"pid",0);
                try{
                    using var proc=Process.GetProcessById(pid);
                    alive=!proc.HasExited&&proc.StartTime.ToUniversalTime().Ticks.ToString()==SessionState.GetString(Prefix+"start","");
                }
                catch(ArgumentException){}
                catch(InvalidOperationException){}
                if(!alive){
                    Stop();
                    problem="Relay stopped. Check Node, port 7568 and the selected network.";
                    Debug.LogWarning("PolySpecs • "+problem);
                    return;
                }
            }
            // A compile can clear a queued delayCall while Unity is restoring
            // the layout. Recover on a stable frame after the domain reload.
            if(connection==null)
            {
                if(!reloading&&Enabled&&!EditorApplication.isCompiling&&!EditorApplication.isUpdating&&
                    Application.isPlaying==EditorApplication.isPlayingOrWillChangePlaymode)Rebind();
                if(connection==null)return;
            }
            if(EditorApplication.isPaused)touches.Cancel();
            if(!Application.isPlaying||EditorApplication.isPaused||!pump)Drain();
            double now=EditorApplication.timeSinceStartup;
            if(!Paired||connection==null||connection.Pending>4||now<nextFrame||problem!=null)return;
            nextFrame=now+1.0/30;
            try
            {
                if(snapshot||tracked==null){Snapshot();return;}
                keyboard.Tick(connection,epoch,members);
                bool audit=now>=nextAudit;
                if(audit)nextAudit=now+.5;
                if(treeChanged||audit)
                {
                    treeChanged=false;
                    if(!MatchesHierarchy()){Resync();return;}
                }
                var changes=new JArray();
                foreach(var item in tracked)
                {
                    if(!item.t||item.StructureChanged(audit)){Resync();return;}
                    var change=item.Change();
                    if(item.Rebuild){Resync();return;}
                    if(change!=null)changes.Add(change);
                }
                var meshes=meshFeed.Changes(audit);
                if(changes.Count==0&&meshes==null)return;
                var frame=new JObject{{"v",1},{"t","frame"},{"e",epoch},{"s",++sequence},{"changes",changes}};
                if(meshes!=null)frame["meshes"]=meshes;
                SendFrame(frame,connection.Send);
            }
            catch(Exception ex){problem=ex.Message;Debug.LogWarning("PolySpecs live preview stopped updating. "+problem);}
        }
        // A large geometry edit is still one atomic delta. Use the same
        // per-message bound as snapshots without remounting the live scene.
        internal static void SendFrame(JObject frame,Action<string> send)
        {
            string json=frame.ToString(Formatting.None);
            if(json.Length<=64000){send(json);return;}
            const int chunk=32768;
            if(json.Length>chunk*1024)throw new InvalidDataException("Live changes exceed 32 Mi characters. Reduce dynamic geometry or add PolyIgnore.");
            int count=(json.Length+chunk-1)/chunk;
            for(int i=0;i<count;i++){
                string part=json.Substring(i*chunk,Math.Min(chunk,json.Length-i*chunk));
                send(JsonConvert.SerializeObject(new{v=1,t="frame",e=(int)frame["e"],s=(int)frame["s"],i,n=count,data=part},
                    new JsonSerializerSettings{StringEscapeHandling=StringEscapeHandling.EscapeNonAscii}));
            }
        }
        static bool MatchesHierarchy()
        {
            int count=0;
            bool Check(Transform t)
            {
                bool known=members.Contains(LiveObjectIds.Get(t.gameObject));
                if(!SceneCompiler.VisibleInTree(t,!known))return true;
                if(!known)return false;
                count++;
                for(int i=0;i<t.childCount;i++)if(!Check(t.GetChild(i)))return false;
                return true;
            }
            for(int i=0;i<SceneManager.sceneCount;i++)
            {
                var scene=SceneManager.GetSceneAt(i);
                if(!scene.isLoaded)continue;
                scene.GetRootGameObjects(roots);
                foreach(var item in roots)if(!Check(item.transform))return false;
            }
            roots.Clear();
            return count==members.Count;
        }
        static void Snapshot()
        {
            keyboard.Reset(connection);
            snapshot=false;
            var report=new BuildReport();
            var scene=new SceneCompiler(new BuildOptions{mode=BuildMode.Live,textureLimit=256},report);
            scene.Capture();
            if(report.Failed)throw new InvalidOperationException(report.issues.First(i=>i.severity=="error").message);
            meshFeed=scene.liveMeshes;
            tracked=scene.Objects.Select(t=>new Tracked(t,scene.assets.spriteCache,scene.liveOptions,scene.liveCarriers)).ToList();
            members.Clear();
            foreach(var item in tracked)members.Add(item.id);
            LiveObjectIds.Retain(members);
            treeChanged=false;sequence=0;epoch++;
            touches.Cancel();
            if(TouchInput&&Application.isPlaying){
                touches.Open();
                scene.data["remoteTouches"]=true;
            }
            var json=scene.data.ToString(Formatting.None);
            if(json.Length>32*1024*1024)throw new InvalidDataException("Live scene exceeds 32 Mi characters. Reduce geometry or add PolyIgnore.");
            const int chunk=32768;
            int count=(json.Length+chunk-1)/chunk;
            for(int i=0;i<count;i++)
            {
                string part=json.Substring(i*chunk,Math.Min(chunk,json.Length-i*chunk));
                connection.Send(JsonConvert.SerializeObject(new{v=1,t="chunk",e=epoch,i,n=count,data=part},
                    new JsonSerializerSettings{StringEscapeHandling=StringEscapeHandling.EscapeNonAscii}));
            }
        }
        sealed class Tracked
        {
            internal readonly Transform t;
            internal readonly int id;
            readonly int components;
            readonly Transform parent;
            readonly Renderer renderer;
            readonly MeshFilter mesh;
            readonly Mesh original,originalStream;
            readonly MeshRenderer model;
            readonly SkinnedMeshRenderer skin;
            float[] blendWeights;
            readonly SpriteRenderer sprite;
            readonly SpriteMask spriteMask;
            readonly SpriteMaskInteraction maskInteraction;
            readonly (Sprite,float,bool,int,int,int,int) initialMask;
            (Sprite,float,bool,int,int,int,int) MaskState()=>(spriteMask.sprite,spriteMask.alphaCutoff,spriteMask.isCustomRangeActive,
                spriteMask.frontSortingLayerID,spriteMask.frontSortingOrder,spriteMask.backSortingLayerID,spriteMask.backSortingOrder);
            readonly Behaviour spriteDriver;
            bool deform;
            readonly LineRenderer line;
            readonly TrailRenderer trail;
            JObject lineState;
            readonly ParticleSystem particles;
            readonly ParticleSystem.Particle[] particleBuffer;
            JArray particleState;
            readonly Image image;
            // Resolve the active Sprite from the snapshot catalog so
            // SpriteSwap, animation and script overrides share one delta.
            (int sprite,int shape,int method,int origin,int flags,float multiplier,Vector2 pivot) picture;
            float referencePixels;
            (int,int,int,int,int,float,Vector2) ReadPicture()
            {
                var active=image.overrideSprite;
                int index=-1;
                if(active&&!sprites.TryGetValue(active,out index))Rebuild=true;
                int flags=(image.fillClockwise?1:0)|(image.fillCenter?2:0)|(image.preserveAspect?4:0)|(image.useSpriteMesh?8:0);
                return (index,(int)image.type,(int)image.fillMethod,image.fillOrigin,flags,image.pixelsPerUnitMultiplier,rect.pivot);
            }
            readonly Dictionary<Sprite,int> sprites;
            readonly RectTransform rect;
            readonly CanvasGroup group;
            readonly Canvas canvas;
            readonly Graphic graphic;
            readonly RawImage raw;
            readonly Texture rawSource;
            readonly RectMask2D clip;
            readonly Mask mask;
            Color crossFade=Color.white;
            Vector4 padding,hitPadding;
            int uiFlags;
            Rect lastRect,lastUv;
            float alpha=1,fill=1;
            bool canvasEnabled=true;
            int imageId=-1,order;
            Vector2 spriteSize;
            SpriteDrawMode drawMode;
            SpriteTileMode tileMode;
            float threshold;
            readonly TextMesh text;
            readonly TMP_Text tmp;
            readonly Text ui;
            readonly Light light;
            readonly string name;
            readonly List<Color> colors=new List<Color>();
            LiveSurface[] surfaces;
            MaterialPropertyBlock globalBlock,indexedBlock;
            (LightType,float,float,float,int,bool,float,LightShadows,float,float) lightState;
            internal bool Rebuild {get;private set;}
            Vector3 p,s;Quaternion q;bool on,visible,fx,fy,lit;
            string label; Color tint,lightColor;float intensity;
            readonly Func<JArray> readOptions;
            readonly bool viewEffect;
            JArray visualOptions;
            // BaseInputModule lazily creates a plain BaseInput when a
            // text field first asks for IME state. This composition-only
            // helper has no visual. Resnapshotting it dismisses the keyboard.
            static int ComponentCount(GameObject go)
            {
                int count=go.GetComponentCount();
                if(go.TryGetComponent<UnityEngine.EventSystems.BaseInput>(out var input)&&
                    input.GetType()==typeof(UnityEngine.EventSystems.BaseInput))count--;
                return count;
            }
            internal Tracked(Transform t,Dictionary<Sprite,int> spriteCatalog,Dictionary<int,Func<JArray>> options,HashSet<int> liveCarriers)
            {
                sprites=spriteCatalog;
                rect=t as RectTransform;group=t.GetComponent<CanvasGroup>();canvas=t.GetComponent<Canvas>();
                graphic=t.GetComponent<Graphic>();raw=graphic as RawImage;rawSource=raw?raw.texture:null;
                clip=t.GetComponent<RectMask2D>();mask=t.GetComponent<Mask>();
                this.t=t;id=LiveObjectIds.Get(t.gameObject);name=t.name;components=ComponentCount(t.gameObject);parent=t.parent;
                renderer=t.GetComponent<Renderer>();mesh=t.GetComponent<MeshFilter>();skin=renderer as SkinnedMeshRenderer;original=mesh?mesh.sharedMesh:skin?skin.sharedMesh:null;
                model=renderer as MeshRenderer;originalStream=model?model.additionalVertexStreams:null;
                line=renderer as LineRenderer;trail=renderer as TrailRenderer;
                particles=t.GetComponent<ParticleSystem>();
                if(particles)particleBuffer=new ParticleSystem.Particle[Math.Min(256,particles.main.maxParticles)];
                sprite=renderer as SpriteRenderer;
                spriteMask=renderer as SpriteMask;
                if(spriteMask)initialMask=MaskState();
                if(sprite)maskInteraction=sprite.maskInteraction;
                spriteDriver=sprite?SceneCompiler.SpriteDriver(sprite):null;
                image=t.GetComponent<Image>();
                text=t.GetComponent<TextMesh>();tmp=t.GetComponent<TMP_Text>();ui=t.GetComponent<Text>();light=t.GetComponent<Light>();
                options.TryGetValue(id,out readOptions);
                viewEffect=liveCarriers.Contains(id);
                Change();
            }
            internal bool StructureChanged(bool audit)=>t.parent!=parent||
                mesh&&mesh.sharedMesh!=original||model&&model.additionalVertexStreams!=originalStream||
                audit&&(spriteMask&&initialMask!=MaskState()||sprite&&sprite.maskInteraction!=maskInteraction||
                ComponentCount(t.gameObject)!=components||t.name!=name||skin&&skin.sharedMesh!=original||sprite&&sprite.sprite&&!sprites.ContainsKey(sprite.sprite)||raw&&raw.texture!=rawSource);
            internal JArray Change()
            {
                JArray surfaceChange=null,lightChange=null;
                bool changedFinish=false;
                var pos=t.localPosition;var scale=t.localScale;var rot=t.localRotation;
                bool show=t.gameObject.activeSelf,draw=!viewEffect&&(graphic?graphic.enabled:renderer?renderer.enabled:true);
                bool dirty=p!=pos||s!=scale||q!=rot||show!=on||draw!=visible;
                p=pos;s=scale;q=rot;on=show;visible=draw;
                string str=text?text.text:tmp?tmp.text:ui?ui.text:null;
                Color color=text?text.color:tmp?tmp.color:ui?ui.color:Color.white;
                if(label!=str||tint!=color){dirty=true;label=str;tint=color;}
                if(rect)
                {
                    float nextAlpha=group&&group.enabled?group.alpha:1;
                    float nextFill=image?image.fillAmount:1;
                    if(image){
                        var current=ReadPicture();
                        if(current!=picture){picture=current;dirty=true;}
                    }
                    if(canvas&&referencePixels!=canvas.referencePixelsPerUnit){
                        referencePixels=canvas.referencePixelsPerUnit;dirty=true;
                    }
                    // Selectable transitions and Toggle fades change the
                    // CanvasRenderer separately from Graphic.color.
                    var nextTint=graphic?graphic.canvasRenderer.GetColor():Color.white;
                    var nextPadding=clip?clip.padding:default;
                    var nextHitPadding=graphic?graphic.raycastPadding:default;
                    int flags=(group&&group.enabled?1:0)|(group&&group.interactable?2:0)|
                        (group&&group.blocksRaycasts?4:0)|(group&&group.ignoreParentGroups?8:0)|
                        ((mask?mask.enabled:clip&&clip.enabled)?16:0)|(mask&&mask.showMaskGraphic?32:0)|
                        (graphic&&graphic.raycastTarget?64:0)|(graphic is MaskableGraphic mg&&!mg.maskable?128:0)|
                        (graphic&&graphic.canvasRenderer.cull?256:0);
                    if(nextTint!=crossFade||flags!=uiFlags||padding!=nextPadding||hitPadding!=nextHitPadding){
                        dirty=true;crossFade=nextTint;uiFlags=flags;padding=nextPadding;hitPadding=nextHitPadding;
                    }
                    Rect nextUv=raw?raw.uvRect:default;
                    bool nextCanvas=!canvas||canvas.enabled;
                    if(lastRect!=rect.rect||alpha!=nextAlpha||fill!=nextFill||lastUv!=nextUv||canvasEnabled!=nextCanvas)
                    {dirty=true;lastRect=rect.rect;alpha=nextAlpha;fill=nextFill;lastUv=nextUv;canvasEnabled=nextCanvas;}
                }
                if(sprite||image||raw)
                {
                    var c=sprite?sprite.color:graphic.color;
                    if(sprite){
                        int index=sprite.sprite&&sprites.TryGetValue(sprite.sprite,out int found)?found:-1;
                        bool activeSkin=spriteDriver&&spriteDriver.enabled;
                        if(drawMode!=sprite.drawMode||tileMode!=sprite.tileMode||spriteSize!=sprite.size||threshold!=sprite.adaptiveModeThreshold){
                            dirty=true;drawMode=sprite.drawMode;tileMode=sprite.tileMode;
                            spriteSize=sprite.size;threshold=sprite.adaptiveModeThreshold;
                        }
                        if(index!=imageId||order!=sprite.sortingOrder||deform!=activeSkin)
                        {dirty=true;imageId=index;order=sprite.sortingOrder;deform=activeSkin;}
                    }
                    if(colors.Count==0)colors.Add(c);
                    if(c!=colors[0]){colors[0]=c;dirty=true;}
                    if(sprite&&(fx!=sprite.flipX||fy!=sprite.flipY)){fx=sprite.flipX;fy=sprite.flipY;dirty=true;}
                }
                else if(!viewEffect&&renderer&&!text&&!tmp)
                {
                    renderer.GetSharedMaterials(shared);
                    bool surface=mesh||skin;
                    bool blocks=surface&&renderer.HasPropertyBlock();
                    if(blocks){
                        globalBlock??=new MaterialPropertyBlock();
                        indexedBlock??=new MaterialPropertyBlock();
                        renderer.GetPropertyBlock(globalBlock);
                    }
                    if(surface){
                        if(surfaces!=null&&shared.Count!=surfaces.Length){Rebuild=true;return null;}
                        surfaces??=new LiveSurface[shared.Count];
                    }
                    for(int i=0;i<shared.Count;i++)
                    {
                        var mat=shared[i];
                        Color c;
                        if(surface){
                            MaterialPropertyBlock block=null;
                            if(blocks){
                                renderer.GetPropertyBlock(indexedBlock,i);
                                block=indexedBlock.isEmpty?globalBlock:indexedBlock;
                            }
                            var next=LiveSurface.Read(mat,block);
                            if(i<colors.Count){
                                if(!next.SameLayout(surfaces[i])){Rebuild=true;return null;}
                                if(!next.SameValues(surfaces[i]))changedFinish=true;
                            }
                            surfaces[i]=next;
                            c=next.tint;
                        }else c=mat&&mat.HasProperty("_BaseColor")?mat.GetColor("_BaseColor"):mat&&mat.HasProperty("_Color")?mat.GetColor("_Color"):Color.white;
                        if(colors.Count<=i)colors.Add(c);
                        if(colors[i]!=c){colors[i]=c;dirty=true;}
                    }
                    if(changedFinish){
                        dirty=true;surfaceChange=new JArray();
                        foreach(var current in surfaces)surfaceChange.Add(current.Row());
                    }
                }
                if(light){
                    var photometry=(light.type,light.range,light.spotAngle,light.innerSpotAngle,light.cullingMask,light.useColorTemperature,light.colorTemperature,light.shadows,light.shadowStrength,light.shadowNearPlane);
                    if(photometry!=lightState){
                        lightState=photometry;
                        lightChange=new JArray(light.type.ToString(),light.range,light.spotAngle,light.innerSpotAngle,
                            light.cullingMask,light.useColorTemperature,light.colorTemperature,(int)light.shadows,light.shadowStrength,light.shadowNearPlane);
                        dirty=true;
                    }
                }
                if(light&&(lightColor!=light.color||intensity!=light.intensity||lit!=light.enabled))
                {lightColor=light.color;intensity=light.intensity;lit=light.enabled;dirty=true;}
                if(line||trail){
                    var nextLine=line?SceneCompiler.LineState(line):SceneCompiler.TrailState(trail,true);
                    if(!JToken.DeepEquals(lineState,nextLine)){lineState=nextLine;dirty=true;}
                }
                if(particles){
                    var nextParticles=SceneCompiler.ParticleSnapshot(particles,particleBuffer);
                    if(!JToken.DeepEquals(particleState,nextParticles)){dirty=true;particleState=nextParticles;}
                }
                if(readOptions!=null){
                    var next=readOptions();
                    if(!JToken.DeepEquals(next,visualOptions)){visualOptions=next;dirty=true;}
                }
                if(skin&&original&&original.blendShapeCount>0){
                    if(blendWeights==null||blendWeights.Length!=original.blendShapeCount)
                        blendWeights=new float[original.blendShapeCount];
                    for(int i=0;i<blendWeights.Length;i++){
                        float weight=skin.GetBlendShapeWeight(i);
                        if(blendWeights[i]!=weight){blendWeights[i]=weight;dirty=true;}
                    }
                }
                if(!dirty)return null;
                var row=new JArray(id,V(p),V(q),V(s),on,visible,label,V(tint),colors.Count>0?new JArray(colors.Select(V)):null,
                    light?V(lightColor):null,intensity,lit,fx,fy,
                    sprite?new JArray(imageId,order,deform,(int)drawMode,spriteSize.x,spriteSize.y,(int)tileMode,threshold):null,
                    rect?new JArray(lastRect.x,lastRect.y,lastRect.width,lastRect.height,fill,alpha,canvasEnabled,
                        graphic?V(crossFade):null,uiFlags,clip?new JArray(padding.x,padding.y,padding.z,padding.w):null,
                        graphic&&hitPadding!=Vector4.zero?new JArray(hitPadding.x,hitPadding.y,hitPadding.z,hitPadding.w):null,
                        image?new JArray(picture.sprite,picture.shape,picture.method,picture.origin,picture.flags,picture.multiplier,
                            picture.pivot.x,picture.pivot.y):null,canvas?referencePixels:0):null,
                    raw?new JArray(lastUv.width,lastUv.height,lastUv.x,lastUv.y):null,visualOptions,lineState,particleState,blendWeights==null?null:new JArray(blendWeights));
                if(surfaceChange!=null||lightChange!=null)row.Add(surfaceChange);
                if(lightChange!=null)row.Add(lightChange);
                return row;
            }
        }
    }
}
