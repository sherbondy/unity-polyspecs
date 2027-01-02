using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace PolySpecs.Editor
{
    /// <summary>How the resulting Lens runs.</summary>
    public enum BuildMode { Standalone, Live, GeometryOnly }

    /// <summary>Choose Unity's compilation target for managed standalone scripts without switching the project's active target.</summary>
    public enum ScriptTarget
    {
        /// <summary>Compile for the current Unity build target.</summary>
        Active,
        /// <summary>Use Unity's StandaloneLinux64 C# branch, including UNITY_STANDALONE_LINUX.</summary>
        Linux64,
        /// <summary>Compile managed player code with Unity's Android target and its mobile preprocessor symbols. Requires Android Build Support.</summary>
        Android
    }

    /// <summary>Compatibility value for Application.platform. Affects player logic, never the target ABI.</summary>
    public enum PlayerProfile
    {
        /// <summary>Return RuntimePlatform.Android for Application.platform checks. Select ScriptTarget.Android to also compile code inside UNITY_ANDROID.</summary>
        Mobile,
        /// <summary>EmbeddedLinuxArm64 branches for projects that expect desktop-style input.</summary>
        Embedded
    }

    /// <summary>Sample rate, channel count and offline soundtrack encoding.</summary>
    public enum AudioEncoding
    {
        /// <summary>Retain stereo up to 48 kHz. Try 24 kHz stereo and then mono if the signed build exceeds its budget.</summary>
        Adaptive,
        /// <summary>Downmix to mono at up to 24 kHz and compress longer tracks.</summary>
        Compact,
        /// <summary>Keep 16-bit PCM up to 48 kHz without Vorbis encoding.</summary>
        Pcm,
        /// <summary>Retain stereo and limit the sample rate to 24 kHz.</summary>
        Balanced
    }

    /// <summary>Standalone three-dimensional physics solver policy.</summary>
    public enum PhysicsBackend3D
    {
        /// <summary>Use native PhysX for dynamic scenes and detailed surface queries when enabled.</summary>
        Adaptive,
        /// <summary>Require the full native 3D solver.</summary>
        PhysX,
        /// <summary>Use the portable contact solver, with no native physics dependency.</summary>
        Compact
    }

    /// <summary>Standalone two-dimensional physics solver policy.</summary>
    public enum PhysicsBackend2D
    {
        /// <summary>Include Box2D for dynamic or scripted bodies and joints.</summary>
        Adaptive,
        /// <summary>Always include the full planar solver.</summary>
        Box2D,
        /// <summary>Use the small contact solver. Incompatible with joints.</summary>
        Compact,
        /// <summary>Try the native Box2D module and retain script Box2D for unsupported shapes and constraints.</summary>
        Accelerated
    }

    /// <summary>Control layout for a standalone game panel.</summary>
    public enum ScreenControls
    {
        /// <summary>Enable a virtual stick when movement bindings are active.</summary>
        Adaptive,
        /// <summary>Both hands point and pinch. Disable the virtual keyboard and stick.</summary>
        PointerOnly,
        /// <summary>Reserve the left hand for movement throughout the game.</summary>
        Movement,
        /// <summary>Use one pinch for steering, acceleration and braking. The other hand can point or click.</summary>
        Driving,
        /// <summary>Two captured sticks for WASD and arrow keys, or both sticks of one gamepad.</summary>
        DualStick
    }

    /// <summary>Include a monochrome face when saved text needs it, for dynamic text, or never.</summary>
    public enum EmojiFallbackMode { WhenMissing, Always, Disabled }

    /// <summary>Build policy. The deployment limit cannot be raised by a profile.</summary>
    [Serializable]
    public sealed class BuildOptions
    {
        public const long MaximumBytes = 25000000;
        public BuildMode mode = BuildMode.Standalone;
        public bool native = true;
        /// <summary>Fully qualified URP renderer feature types to omit from every camera for this standalone build. Empty preserves the project's feature list.</summary>
        public string[] excludedRendererFeatures=Array.Empty<string>();
        /// <summary>Optional project-relative folders with trusted, portable C/C++ sources, separated by semicolons. Empty discovers reachable Plugins libraries.</summary>
        public string nativePluginRoots = "";
        /// <summary>Ordered project font paths for TextCore OS fallback lookups. Include only redistributable font assets with Include Font Data enabled.</summary>
        public string[] fallbackFontPaths=Array.Empty<string>();
        /// <summary>Portable final fallback for TextCore system font requests. Project fonts are checked first.</summary>
        public EmojiFallbackMode emojiFallback=EmojiFallbackMode.WhenMissing;
        /// <summary>Platform identity used by runtime Application.platform checks.</summary>
        public PlayerProfile playerProfile = PlayerProfile.Mobile;
        /// <summary>Managed player compilation target. Application.platform and Lens native compilation are independent.</summary>
        public ScriptTarget scriptTarget = ScriptTarget.Active;
        /// <summary>Extra C# symbols for this standalone build and its Unity build callbacks. Each entry is one symbol.</summary>
        public string[] extraScriptingDefines = Array.Empty<string>();
        /// <summary>Choose whether to include the Box2D simulation in the standalone Lens.</summary>
        public PhysicsBackend2D physics2D;
        /// <summary>Select native PhysX or compact 3D simulation.</summary>
        public PhysicsBackend3D physics3D;
        /// <summary>Allow standalone export of AudioClip samples. Disable for a silent build with no clip payloads.</summary>
        public bool includeAudio = true;
        /// <summary>Choose adaptive, balanced stereo, compact mono or uncompressed audio for included tracks.</summary>
        public AudioEncoding audioEncoding = AudioEncoding.Adaptive;
        /// <summary>Optional HTTPS directory for verified binary media. Leave empty for an offline build. Build writes a Content folder and never uploads it.</summary>
        public string contentBaseUrl = "";
        /// <summary>Space-separated origins for UnityWebRequest. HTTPS is the default. Empty disables game HTTP requests.</summary>
        public string webOrigins = "";
        /// <summary>Subset of webOrigins running the optional same-origin HTTP endpoint. Enables explicit redirect and verb handling.</summary>
        public string webAdapterOrigins = "";
        /// <summary>Request experimental networking for explicit HTTP origins in private previews.</summary>
        public bool allowInsecureWeb;
        /// <summary>Optional response byte limit per web request. Zero uses the platform limit.</summary>
        public int webResponseBytes;
        /// <summary>Semicolon-separated local keys for computed Addressables lookups. An empty list includes all eligible entries for dynamic keys.</summary>
        public string addressableKeys = "";
        /// <summary>Opt into Snap's experimental Bluetooth game controller module for local gamepads and per-device rumble.</summary>
        public bool bluetoothGamepad;
        /// <summary>Allow experimental per-point confidence in private AR point cloud builds. Off by default.</summary>
        public bool pointCloudConfidence;
        /// <summary>Allow ARCameraManager in a standalone build to request world camera frames.
        /// Opt in only for a Lens that needs sensor data. Review Transparent Permission for connected Lenses.</summary>
        public bool cameraFrames;
        public bool microphoneInput;
        /// <summary>Expose motion-capable Bluetooth gamepads as Input System gyroscopes and accelerometers. Off by default.</summary>
        public bool bluetoothMotion;
        /// <summary>Expose each Bluetooth gamepad touchpad as an independent Input System Touchscreen. Off by default.</summary>
        public bool bluetoothTouchpad;
        /// <summary>Expose SPECS position and north-aligned headings. Requests precise location permission.</summary>
        public bool locationServices;
        /// <summary>Derive motion sensor samples from the tracked headset pose. This is not a raw IMU stream.</summary>
        public bool trackedMotion;
        /// <summary>Let Application.systemLanguage read the Lens device language. Off by default. Snap treats this as user data.</summary>
        public bool deviceLanguage;
        /// <summary>Include the enabled Build Settings scenes in a single standalone Lens, starting in the active scene.</summary>
        public bool includeBuildScenes;
        /// <summary>Run a clean temporary desktop player build before exporting saved scenes. Unity rebuilds cached player data and runs the project's build callbacks. Off by default.</summary>
        public bool runUnityBuild;
        /// <summary>Reuse a desktop player built by LensBuild.PreparePlayer for one or more standalone exports.</summary>
        [NonSerialized] public PreparedPlayer preparedPlayer;
        /// <summary>Optional path to the top-level text .manifest produced by BuildPipeline.BuildAssetBundles. Keep scripts required only by bundled assets.</summary>
        public string assetBundleManifestPath="";
        /// <summary>Optional additional scene asset paths for a smaller bundle. Published build indices are preserved.</summary>
        public string[] additionalScenes=Array.Empty<string>();
        /// <summary>Include SPECS keyboard support in private Play to Lens sessions. Use non-sensitive development text. Standalone builds detect keyboard APIs automatically.</summary>
        public bool liveTextInput;
        /// <summary>Define ENABLE_PROFILER for player source and show delivery rate, tick time and script work in a private standalone preview.</summary>
        public bool profileFrames;
        /// <summary>Include source filenames, lines and columns in managed stack frames when portable symbols are available. Does not include absolute paths or the PDB.</summary>
        public bool includeSourceLocations;
        /// <summary>Log consecutive wall time and bridge durations for Tools~/frame-times.mjs without adding a display overlay.</summary>
        public bool recordFrameIntervals;
        /// <summary>Public application arguments baked into the Lens, after the package ID. Never include credentials.</summary>
        public string[] launchArguments = Array.Empty<string>();
        /// <summary>Additional UPM package IDs to compile from player source in standalone builds. Project scripts and third-party source packages are discovered automatically.</summary>
        public string[] managedPackages = Array.Empty<string>();
        /// <summary>Record public IL sites and managed method entries. Print a summary at this standalone frame. Zero disables collection, -1 enables snapshots from a local extension only.</summary>
        public int apiUsageFrame;
        /// <summary>Show a local frame-time measurement in standalone builds. Zero disables it. Use 15–3600 uninterrupted seconds.</summary>
        public int frameTestSeconds;
        /// <summary>Render Debug lines and supported Gizmos callbacks in a private standalone build.</summary>
        public bool drawGizmos;
        public bool warningsAsErrors;
        /// <summary>Retry oversized builds with smaller texture limits, down to 64 pixels.</summary>
        public bool fitTextures = true;
        /// <summary>Read the current render target for selected translucent layers in a linear project. Costs an additional texture dependency per layer.</summary>
        public bool linearTransparency;
        public long budgetBytes = 23000000;
        public string packageId = "dev.polyspecs.arcade";
        public string version = "1.0.0";
        public string lensStudio = "/Applications/Lens Studio.app/Contents/MacOS/Lens Studio";
        public string endpoint = "ws://127.0.0.1:7568";
        public string pairingKey = "";
        [NonSerialized] internal bool encryptedLan;
        public string extension = "";
        public int textureLimit = 512;
        /// <summary>Present conventional games on a spatial screen, including perspective and runtime cameras. A PolyVolume keeps its room placement.</summary>
        public bool gameView;
        /// <summary>Width divided by height for a game screen. Zero follows the camera or player defaults.</summary>
        public float displayAspect;
        /// <summary>Initial standalone Screen.width in logical pixels. Zero uses the canvas width, a shared UI Toolkit screen reference width or 1280, in that order. Screen.height follows the display aspect.</summary>
        public int viewportWidth;
        /// <summary>Logical dots per inch for standalone Screen.dpi, physical UI units and touch gestures. Zero follows the display provider. A provider with no DPI reports zero so Unity defaults can apply.</summary>
        public float viewportDpi;
        /// <summary>Physical distance to the game screen, in metres. Zero uses 1.12 m.</summary>
        public float screenDistance;
        /// <summary>Physical screen width, in metres. Zero fits the panel at the selected distance.</summary>
        public float screenWidth;
        /// <summary>Allow either tracked index tip to press the physical game screen.</summary>
        public bool screenPoke = true;
        /// <summary>Blend the final game panel with the room using the game surface's alpha, including solid-color camera clears.</summary>
        public bool transparentScreen;
        /// <summary>Choose whether to reserve a hand for movement on a flat screen.</summary>
        public ScreenControls screenControls;
        /// <summary>Optional extra buttons below the game panel. Enter up to six KeyCode names such as Space E Mouse1 Escape, or leave empty for detection.</summary>
        public string screenKeys = "";
        // Keep Inspector labels and serialized bindings independent of the
        // current keyboard layout. Map enum names by code so aliases such as
        // Alpha0 and actual text input ("0") share the same virtual key.
        static readonly Dictionary<string,string> controlNames = MakeControlNames();

        static Dictionary<string,string> MakeControlNames()
        {
            var map = new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase)
            {
                ["esc"]="esc", ["enter"]="return", ["ctrl"]="ctrl", ["control"]="ctrl",
                ["shift"]="shift", ["alt"]="alt", ["leftctrl"]="leftctrl", ["rightctrl"]="rightctrl",
                ["pgup"]="pageup", ["pgdown"]="pagedown"
            };
            foreach (var name in Enum.GetNames(typeof(KeyCode)))
            {
                int id = (int)(KeyCode)Enum.Parse(typeof(KeyCode), name);
                string token = id switch
                {
                    27 => "esc",
                    >=33 and <=126 => char.ToLowerInvariant((char)id).ToString(),
                    305 => "rightctrl", 306 => "leftctrl",
                    309 => "rightcommand", 310 => "leftcommand",
                    8 or 9 or 12 or 13 or 19 or 32 or 127 or
                    >=256 and <=296 or >=300 and <=313 or >=315 and <=319 or
                    >=323 and <=509 => name.ToLowerInvariant(),
                    _ => null
                };
                if (token == null) continue;
                map[name] = token;
                map[token] = token;
            }
            return map;
        }

        internal string[] PanelKeys=>(screenKeys??"")
            .Split(new[]{' ',',','\t','\r','\n'},StringSplitOptions.RemoveEmptyEntries)
            .Select(k=>controlNames.TryGetValue(k,out var key)?key:null)
            .Distinct().ToArray();
        [NonSerialized] internal PlayerAssetState preparedAssets;
        [NonSerialized] internal AudioVariants audioVariants;
        internal BuildOptions Copy()=>(BuildOptions)MemberwiseClone();
        internal long Budget => Math.Min(MaximumBytes, Math.Max(1,budgetBytes));
    }

    /// <summary>A diagnostic includes a stable code and the source object or method that needs attention.</summary>
    [Serializable]
    public sealed class Issue
    {
        public string severity, code, path, message;
    }

    /// <summary>Portable audit of the last build. Only checks against a real, finalized SPK can set accepted.</summary>
    public sealed class BuildReport
    {
        public string scene, mode, unity, packageId, sha256, signingKeySha256;
        /// <summary>Unity target used for player script compilation. The SPECS export never includes the Unity player.</summary>
        public string playerTarget;
        /// <summary>True after Unity successfully ran a temporary player build before capture.</summary>
        public bool playerPrepared;
        /// <summary>How many scenes Unity prepared before this export. Zero means no player build was used.</summary>
        public int preparedSceneCount;
        /// <summary>Authored scripts matched to the serialized player for equal-priority callback order.</summary>
        public int playerRankedScripts;
        /// <summary>Physics components ranked using registration data from the serialized player.</summary>
        public int playerRankedPhysics;
        /// <summary>Authored scripts ranked by stable identities from saved scenes, excluding player matches.</summary>
        public int sceneRankedScripts;
        /// <summary>Physics components ranked from saved scene and prefab identities, excluding player matches.</summary>
        public int sceneRankedPhysics;
        /// <summary>Reachable C ABI entry points and device library digest. Zero imports can still require the native Marshal heap.</summary>
        public int nativeImports;
        public string pluginSha256;
        /// <summary>Whether the generated project includes the native PhysX solver.</summary>
        public bool physX;
        public bool debug, signatureVerified;
        public int textureLimit, attempts;
        /// <summary>Measured signed bytes, encoding and texture limit for every budget attempt.</summary>
        public readonly List<JObject> sizeChecks = new List<JObject>();
        public long payloadBytes, nativeBytes;
        /// <summary>Whether the signed package contains the native Box2D stepping module.</summary>
        public bool nativePlanar;
        /// <summary>Whether the signed package contains the Unity.U2D.Physics solver.</summary>
        public bool nativePhysicsCore2D;
        public int objects, meshes, triangles, textures, scripts, methods;
        public long sourceBytes, packageBytes, budgetBytes;
        /// <summary>Binary media bytes fetched per cold start, separate from the signed Lens size.</summary>
        public long contentBytes;
        /// <summary>Number of unique files to host from the exported Content folder.</summary>
        public int contentFiles;
        /// <summary>Lowercase SHA-256 of content.json for a build with external media. Compare before publishing the referenced pages.</summary>
        public string contentSha256;
        public bool accepted;
        /// <summary>URP features observed on active renderers and their standalone mapping.</summary>
        public readonly List<string> rendererFeatures = new List<string>();
        /// <summary>Managed method bodies reached by the standalone compiler, grouped by assembly. Includes game code.</summary>
        public readonly SortedDictionary<string,int> managedMethods = new SortedDictionary<string,int>(StringComparer.Ordinal);
        /// <summary>Hashes, versions and method indices of reachable precompiled player libraries. No host paths.</summary>
        public readonly SortedDictionary<string,JObject> managedLibraries = new SortedDictionary<string,JObject>(StringComparer.Ordinal);
        /// <summary>Interface slots behind type guards with no concrete receiver in this player.</summary>
        public readonly SortedDictionary<string,string> uninhabitedSlots = new SortedDictionary<string,string>(StringComparer.Ordinal);
        /// <summary>Emitted method indices for each public CLR declaration, before runtime call counting.</summary>
        public readonly SortedDictionary<string,List<int>> emittedDeclarations = new SortedDictionary<string,List<int>>(StringComparer.Ordinal);
        /// <summary>Distinct call signatures encountered in reachable IL, including overloads. Translation does not imply execution.</summary>
        public readonly SortedDictionary<string,string> callSites = new SortedDictionary<string,string>(StringComparer.Ordinal);
        /// <summary>Public declarations referenced by this player, with generic instances folded to their definitions. Excludes literals. A reference is not proof of runtime behavior.</summary>
        public readonly SortedDictionary<string,string> apiReferences = new SortedDictionary<string,string>(StringComparer.Ordinal);
        /// <summary>Usage map identity for an instrumented standalone build. Absent for production builds.</summary>
        [JsonProperty(NullValueHandling=NullValueHandling.Ignore)] public string apiUsageId;
        /// <summary>Public declarations in usage bit order. Method entry bits follow in emitted method order.</summary>
        [JsonProperty(NullValueHandling=NullValueHandling.Ignore)] public List<string> apiUsageSlots;
        /// <summary>Assembly membership for every program entry in an instrumented build, including source assemblies.</summary>
        [JsonProperty(NullValueHandling=NullValueHandling.Ignore)]
        public SortedDictionary<string,List<int>> apiUsageAssemblies;
        public readonly List<Issue> issues = new List<Issue>();
        public readonly SortedDictionary<string,long> assets = new SortedDictionary<string,long>();
        [JsonIgnore] public bool Failed => issues.Any(x=>x.severity=="error");
        // Preparation happens once. Preserve its diagnostics for strict
        // mode and budget retries, without inheriting a prior attempt's
        // texture warnings, counters, byte totals or acceptance state.
        internal BuildReport BeginAttempt(int number)
        {
            var next=new BuildReport{
                attempts=number,playerPrepared=playerPrepared,playerTarget=playerTarget,preparedSceneCount=preparedSceneCount
            };
            foreach(var issue in issues)next.Add(issue.severity,issue.code,issue.path,issue.message);
            return next;
        }
        internal void Error(string code,string path,string message) => Add("error",code,path,message);
        internal void Warn(string code,string path,string message) => Add("warning",code,path,message);
        readonly HashSet<string> unique = new HashSet<string>();
        void Add(string severity,string code,string path,string message)
        {
            if(unique.Add(severity+"|"+code+"|"+path+"|"+message))
                issues.Add(new Issue{severity=severity,code=code,path=path,message=message});
        }
        /// <summary>Indented JSON, without pairing credentials or machine paths to keys.</summary>
        public string ToJson() => JsonConvert.SerializeObject(this,Formatting.Indented);
    }

    internal static class Format
    {
        public static JArray V(Vector2 v)=>new JArray(v.x,v.y);
        public static JArray V(Vector3 v)=>new JArray(v.x,v.y,v.z);
        public static JArray V(Quaternion q)=>new JArray(q.x,q.y,q.z,q.w);
        public static JArray V(Color c)=>new JArray(c.r,c.g,c.b,c.a);
        public static string Hash(byte[] data)
        {
            using var hash=SHA256.Create();
            return BitConverter.ToString(hash.ComputeHash(data)).Replace("-","").ToLowerInvariant();
        }
        // CLI user strings may contain any UTF-16 code units, even an
        // isolated surrogate. Such values cannot round-trip through UTF-8
        // or Mono's native metadata-name lookup. Keep them intact in JS.
        internal static bool UnpairedSurrogate(string s)
        {
            if(s==null)return false;
            for(int i=0;i<s.Length;i++){
                if(!char.IsSurrogate(s[i]))continue;
                if(!char.IsSurrogatePair(s,i))return true;
                i++;
            }
            return false;
        }
        public static string Quote(string s)=>s==null?"null":UnpairedSurrogate(s)?
            JsonConvert.ToString(s,'"',StringEscapeHandling.EscapeNonAscii):JsonConvert.ToString(s);
        public static string PathOf(Transform t)=>t.parent? PathOf(t.parent)+"/"+t.name:t.name;
        // A compiled assembly needs separate vtables and static storage for
        // each closed generic. Bound engine APIs still share a family key.
        [ThreadStatic] internal static Func<Type,bool> compiled;
        static string TypeArgument(Type t)
        {
            if(t.IsByRef)return TypeArgument(t.GetElementType())+"&";
            if(t.IsArray)return TypeArgument(t.GetElementType())+"["+new string(',',t.GetArrayRank()-1)+"]";
            if(!t.IsGenericType||t.IsGenericTypeDefinition)return t.FullName??t.Name;
            return t.GetGenericTypeDefinition().FullName+"<"+string.Join(",",t.GetGenericArguments().Select(TypeArgument))+">";
        }
        // The CLR ships ordinary IL for the sequential LINQ operators and
        // their iterators. Preserve generic identity for each closed cursor,
        // including when it is consumed through a non-generic interface.
        public static bool FrameworkSequence(Type type)=>type.Assembly==typeof(Enumerable).Assembly&&
            (type.Namespace=="System.Linq"&&!type.Name.Contains("Parallel")&&!type.Name.Contains("Queryable")||
             type.Namespace=="System.Collections.Generic"&&type.Name is "ArrayBuilder`1" or "LargeArrayBuilder`1" or
                 "SparseArrayBuilder`1" or "EnumerableHelpers" or "CopyPosition" or "Marker")||
            type.Assembly==typeof(Stream).Assembly&&type.Namespace=="System.IO"&&
            type.IsGenericType&&type.GetGenericTypeDefinition().FullName=="System.IO.Iterator`1";
        // The target library implements ordered collections in IL. Keep
        // its tree operations, list indexes, range views and versioned
        // enumerators together. Nested views share their owner's type
        // arguments but require distinct fields and dispatch tables.
        public static bool FrameworkOrdered(Type type)
        {
            if(type.Assembly!=typeof(SortedSet<>).Assembly&&type.Assembly!=typeof(object).Assembly)return false;
            while(type.DeclaringType!=null)type=type.DeclaringType;
            if(type.IsGenericType)type=type.GetGenericTypeDefinition();
            return type==typeof(SortedSet<>)||type==typeof(SortedDictionary<,>)||type==typeof(SortedList<,>)||
                type==typeof(System.Collections.SortedList)||type==typeof(System.Collections.DictionaryEntry)||
                type==typeof(System.Collections.Comparer)||
                type.Namespace=="System.Collections.Generic"&&type.Name is "TreeSet`1" or "BitHelper" or
                    "TreeRotation" or "EnumerableHelpers" or "SortedSetEqualityComparer`1" or "TreeWalkPredicate`1";
        }
        // Distinct closed tuples have different component layouts, equality
        // comparers and interface maps, including the nested Rest value.
        public static bool FrameworkTuple(Type t)=>t.Assembly==typeof(ValueTuple).Assembly&&
            (t.Namespace=="System"&&(t.Name.StartsWith("ValueTuple`",StringComparison.Ordinal)||
                t.Name.StartsWith("Tuple`",StringComparison.Ordinal)||t.Name is "Tuple" or "ValueTuple" or
                "TupleExtensions" or "IValueTupleInternal" or "ITupleInternal")||
             t.FullName is "System.Runtime.CompilerServices.ITuple" or "System.Numerics.Hashing.HashHelpers");
        // Nested subscribers with equal input types can close over different
        // result types on the same chain. Keep their interface maps, delegate
        // fields and static storage separate, just like a game's own classes.
        public static bool ManagedObservable(Type type)
        {
            // A compiled player dependency can have its own in-memory assembly
            // identity. Classify both images by the canonical module and owner
            // while keeping the original image for field and IL resolution.
            if(type.Namespace is not ("UnityEngine.InputSystem.Utilities" or "UnityEngine.InputSystem.LowLevel")||
                ScriptCompiler.ModuleName(type.Assembly)!="Unity.InputSystem")return false;
            while(type.DeclaringType!=null)type=type.DeclaringType;
            if(type.FullName==typeof(UnityEngine.InputSystem.Utilities.Observable).FullName)return true;
            if(type.IsValueType||type.IsAbstract)return false;
            return type.GetInterfaces().Any(t=>t.IsGenericType&&
                (t.GetGenericTypeDefinition()==typeof(IObserver<>)||t.GetGenericTypeDefinition()==typeof(IObservable<>)));
        }
        // Mono aborts the Editor when GetTypeCode reaches a function
        // pointer signature, even if it is only a field in a reflected
        // framework type. Query the player scalar types once. All other
        // managed signatures have the Object code, including pointers.
        static readonly Dictionary<Type,TypeCode> scalarCodes=new[]{
            typeof(bool),typeof(char),typeof(sbyte),typeof(byte),typeof(short),typeof(ushort),
            typeof(int),typeof(uint),typeof(long),typeof(ulong),typeof(float),typeof(double),
            typeof(decimal),typeof(DateTime),typeof(string),typeof(DBNull)
        }.ToDictionary(t=>t,t=>Type.GetTypeCode(t));

        internal static TypeCode StorageCode(Type t)
        {
            if(t==null)return TypeCode.Empty;
            if(t.IsEnum)t=Enum.GetUnderlyingType(t);
            return scalarCodes.TryGetValue(t,out var code)?code:TypeCode.Object;
        }

        public static string TypeKey(Type t)
        {
            if(t.IsByRef)return TypeKey(t.GetElementType());
            if(t.IsArray)return TypeKey(t.GetElementType())+"["+new string(',',t.GetArrayRank()-1)+"]";
            if(t.IsGenericType&&!t.ContainsGenericParameters&&compiled!=null&&
                (compiled(t)||FrameworkSequence(t)||FrameworkOrdered(t)||FrameworkTuple(t)||
                 ManagedObservable(t)||t.GetGenericTypeDefinition()==typeof(IObservable<>)||t.GetGenericTypeDefinition()==typeof(IObserver<>)||
                 t.GetGenericTypeDefinition()==typeof(LinkedList<>)||
                 t.GetGenericTypeDefinition()==typeof(LinkedListNode<>)||t.GetGenericTypeDefinition()==typeof(LinkedList<>.Enumerator)))
                return TypeArgument(t);
            if(t.IsGenericType)t=t.GetGenericTypeDefinition();
            var name=t.FullName??t.Name;
            return name.StartsWith("UnityEngine.",StringComparison.Ordinal) ? name.Substring(12) : name;
        }
        public static string PackageRoot => UnityEditor.PackageManager.PackageInfo.FindForAssembly(typeof(Format).Assembly).resolvedPath;
        internal static string Node {
            get {
                string custom=Environment.GetEnvironmentVariable("POLYSPECS_NODE");
                if(!string.IsNullOrEmpty(custom))return custom;
                return new[]{"/opt/homebrew/bin/node","/usr/local/bin/node","/usr/bin/node"}.FirstOrDefault(File.Exists)??"node";
            }
        }
        public static string Source(string file)=>File.ReadAllText(Path.Combine(PackageRoot,"Runtime~",file));
    }
}
