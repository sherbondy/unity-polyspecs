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

    /// <summary>Compatibility value for Application.platform. Affects player logic, never the target ABI.</summary>
    public enum PlayerProfile
    {
        /// <summary>Android branches, including the touch keyboard and mobile UI.</summary>
        Mobile,
        /// <summary>EmbeddedLinuxArm64 branches for projects that expect desktop-style input.</summary>
        Embedded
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
        Compact
    }

    /// <summary>Control layout for a standalone orthographic game panel.</summary>
    public enum ScreenControls
    {
        /// <summary>Enable a virtual stick when movement bindings are active.</summary>
        Adaptive,
        /// <summary>Both hands point and pinch. Disable the virtual keyboard and stick.</summary>
        PointerOnly,
        /// <summary>Reserve the left hand for movement throughout the game.</summary>
        Movement
    }

    /// <summary>Build policy. The deployment limit cannot be raised by a profile.</summary>
    [Serializable]
    public sealed class BuildOptions
    {
        public const long MaximumBytes = 25000000;
        public BuildMode mode = BuildMode.Standalone;
        public bool native = true;
        /// <summary>Platform identity used by runtime Application.platform checks.</summary>
        public PlayerProfile playerProfile = PlayerProfile.Mobile;
        /// <summary>Choose whether to include the Box2D simulation in the standalone Lens.</summary>
        public PhysicsBackend2D physics2D;
        /// <summary>Select native PhysX or compact 3D simulation.</summary>
        public PhysicsBackend3D physics3D;
        /// <summary>Allow standalone export of AudioClip samples. Disable for a silent build with no clip payloads.</summary>
        public bool includeAudio = true;
        /// <summary>Space-separated origins for UnityWebRequest. HTTPS is the default. Empty disables network access in the bridge.</summary>
        public string webOrigins = "";
        /// <summary>Subset of webOrigins running the optional same-origin HTTP endpoint. Enables explicit redirect and verb handling.</summary>
        public string webAdapterOrigins = "";
        /// <summary>Request experimental networking for explicit HTTP origins in private previews.</summary>
        public bool allowInsecureWeb;
        /// <summary>Optional response byte limit per web request. Zero uses the platform limit.</summary>
        public int webResponseBytes;
        /// <summary>Additional local Addressables keys for dynamic lookups. Separate keys with semicolons.</summary>
        public string addressableKeys = "";
        /// <summary>Opt into Snap's experimental Bluetooth game controller module for one local gamepad and rumble.</summary>
        public bool bluetoothGamepad;
        /// <summary>Include the enabled Build Settings scenes in a single standalone Lens, starting in the active scene.</summary>
        public bool includeBuildScenes;
        /// <summary>Optional additional scene asset paths for a smaller bundle. Published build indices are preserved.</summary>
        public string[] additionalScenes=Array.Empty<string>();
        /// <summary>Include SPECS keyboard support in a private player. Only for non-sensitive development text.</summary>
        public bool liveTextInput;
        /// <summary>Show delivery rate, bridge tick time and script work in a private standalone preview.</summary>
        public bool profileFrames;
        /// <summary>Render Debug lines and supported Gizmos callbacks in a private standalone build.</summary>
        public bool drawGizmos;
        public bool warningsAsErrors;
        /// <summary>Retry oversized builds with smaller texture limits, down to 64 pixels.</summary>
        public bool fitTextures = true;
        /// <summary>Read the current render target for selected translucent layers in a linear project. Costs an additional texture dependency per layer.</summary>
        public bool linearTransparency;
        public long budgetBytes = 23000000;
        public string packageId = "dev.polyspecs.arcade";
        public string version = "0.15.0";
        public string lensStudio = "/Applications/Lens Studio.app/Contents/MacOS/Lens Studio";
        public string endpoint = "ws://127.0.0.1:7568";
        public string pairingKey = "";
        [NonSerialized] internal bool encryptedLan;
        public string extension = "";
        public int textureLimit = 512;
        /// <summary>Width divided by height for an orthographic screen. Zero follows the camera or player defaults.</summary>
        public float displayAspect;
        /// <summary>Physical distance to the orthographic game screen, in metres. Zero uses 1.12 m.</summary>
        public float screenDistance;
        /// <summary>Physical screen width, in metres. Zero fits the panel at the selected distance.</summary>
        public float screenWidth;
        /// <summary>Allow either tracked index tip to press the physical game screen.</summary>
        public bool screenPoke = true;
        /// <summary>Choose whether to reserve a hand for movement on a flat screen.</summary>
        public ScreenControls screenControls;
        /// <summary>Optional extra buttons below the game panel. Up to six space-separated keys, for example Q E F5 F9. Empty detects keyboard actions.</summary>
        public string screenKeys = "";
        internal string[] PanelKeys=>(screenKeys??"").ToLowerInvariant()
            .Split(new[]{' ',',','\t'},StringSplitOptions.RemoveEmptyEntries).Distinct().ToArray();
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
        /// <summary>Whether the generated project includes the native PhysX solver.</summary>
        public bool physX;
        public bool debug, signatureVerified;
        public int textureLimit, attempts;
        public long payloadBytes, nativeBytes;
        public int objects, meshes, triangles, textures, scripts, methods;
        public long sourceBytes, packageBytes, budgetBytes;
        public bool accepted;
        /// <summary>URP features observed on active renderers and their standalone mapping.</summary>
        public readonly List<string> rendererFeatures = new List<string>();
        /// <summary>Managed method bodies reached by the standalone compiler, grouped by assembly. Includes game code.</summary>
        public readonly SortedDictionary<string,int> managedMethods = new SortedDictionary<string,int>(StringComparer.Ordinal);
        /// <summary>Distinct call signatures encountered in reachable IL, including overloads. Translation does not imply execution.</summary>
        public readonly SortedDictionary<string,string> callSites = new SortedDictionary<string,string>(StringComparer.Ordinal);
        /// <summary>Public declarations referenced by this player, with generic instances folded to their definitions. Excludes literals. A reference is not proof of runtime behavior.</summary>
        public readonly SortedDictionary<string,string> apiReferences = new SortedDictionary<string,string>(StringComparer.Ordinal);
        public readonly List<Issue> issues = new List<Issue>();
        public readonly SortedDictionary<string,long> assets = new SortedDictionary<string,long>();
        [JsonIgnore] public bool Failed => issues.Any(x=>x.severity=="error");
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
        public static string Quote(string s)=>JsonConvert.ToString(s);
        public static string PathOf(Transform t)=>t.parent? PathOf(t.parent)+"/"+t.name:t.name;
        // A compiled assembly needs separate vtables and static storage for
        // each closed generic. Bound engine APIs still share a family key.
        [ThreadStatic] internal static ISet<System.Reflection.Assembly> compiled;
        static string TypeArgument(Type t)
        {
            if(t.IsByRef)return TypeArgument(t.GetElementType())+"&";
            if(t.IsArray)return TypeArgument(t.GetElementType())+"["+new string(',',t.GetArrayRank()-1)+"]";
            if(!t.IsGenericType||t.IsGenericTypeDefinition)return t.FullName??t.Name;
            return t.GetGenericTypeDefinition().FullName+"<"+string.Join(",",t.GetGenericArguments().Select(TypeArgument))+">";
        }
        public static string TypeKey(Type t)
        {
            if(t.IsByRef)return TypeKey(t.GetElementType());
            if(t.IsArray)return TypeKey(t.GetElementType())+"["+new string(',',t.GetArrayRank()-1)+"]";
            if(t.IsGenericType&&!t.ContainsGenericParameters&&compiled!=null&&
                (compiled.Contains(t.Assembly)||t.GetGenericTypeDefinition()==typeof(LinkedList<>)||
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
