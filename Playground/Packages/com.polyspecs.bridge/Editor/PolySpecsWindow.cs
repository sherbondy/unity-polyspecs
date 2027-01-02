using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.SceneManagement;
using Object = UnityEngine.Object;

namespace PolySpecs.Editor
{
    [FilePath("UserSettings/PolySpecs.asset",FilePathAttribute.Location.ProjectFolder)]
    internal sealed class LocalSettings : ScriptableSingleton<LocalSettings>
    {
        [SerializeField] internal BuildOptions options = new BuildOptions();
        [SerializeField] internal bool separatePreviewTemp;
        [SerializeField] internal bool manualEffects;
        [SerializeField] internal string folder = "Builds/PolySpecs";
        internal void Persist() { options.pairingKey=""; Save(true); }
    }

    /// <summary>The PolySpecs build, diagnostics, package inspection and Play to Lens dashboard.</summary>
    public sealed class PolySpecsWindow : EditorWindow
    {
        static readonly string[] Tabs={"Build","Play to Lens","Diagnostics"};
        static readonly string[] Modes={"Standalone game","Geometry only"};
        static readonly int[] Limits={64,128,256,512,1024,2048};
        static readonly string[] Labels=Limits.Select(x=>x+" px").ToArray();
        static readonly Color Mint=new Color(.388f,.953f,.753f);
        static readonly Color Ink=new Color(.067f,.087f,.166f);
        static readonly Color Gold=new Color(1,.788f,.383f);
        [SerializeField] int tab;
        [SerializeField] bool simulation,inputs,content,sources,development,advanced;
        [SerializeField] int transport;
        [NonSerialized] string[] addresses;
        [NonSerialized] int network;
        [NonSerialized] string lensKey="",editorKey="",endpoint="wss://";
        [NonSerialized] string filter="",error,output;
        [NonSerialized] BuildReport report;
        [NonSerialized] Hash128 reportSettings;
        [NonSerialized] bool changed;
        [NonSerialized] Vector2 scroll;
        void LaunchPreview(string project)
        {
            if(Application.platform!=RuntimePlatform.OSXEditor||!Settings.separatePreviewTemp){
                EditorUtility.OpenWithDefaultApp(project);
                return;
            }
            try{
                var bundle=new FileInfo(Options.lensStudio).Directory?.Parent?.Parent;
                if(bundle==null||!bundle.Exists||!bundle.Name.EndsWith(".app",StringComparison.OrdinalIgnoreCase))
                    throw new IOException("Select the Lens Studio app executable in Advanced settings.");
                // Limit both the Foundation and Qt temporary paths to the
                // newly launched process and its child Simulator. Never move
                // or remove entries in the normal system temporary folder.
                var temp=Path.Combine(Path.GetTempPath(),"PolySpecsTest");
                Directory.CreateDirectory(temp);
                string Arg(string s)=>"\""+s.Replace("\\","\\\\").Replace("\"","\\\"")+"\"";
                var args="-n --env DIRHELPER_USER_DIR_SUFFIX=PolySpecsTest --env "+
                    Arg("TMPDIR="+temp+Path.DirectorySeparatorChar)+" -a "+Arg(bundle.FullName)+" "+Arg(Path.GetFullPath(project));
                using var launch=System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo("/usr/bin/open",args){
                    UseShellExecute=false,CreateNoWindow=true
                })??throw new IOException("Unable to open Lens Studio.");
                if(launch.WaitForExit(1500)&&launch.ExitCode!=0)throw new IOException("macOS could not launch the selected app.");
            }catch(Exception error){
                EditorUtility.DisplayDialog("Open Lens Studio",error.Message+" Try Reveal files to open the project manually.","OK");
            }
        }
        LocalSettings Settings=>LocalSettings.instance;
        BuildOptions Options=>Settings.options;
        static string Size(long bytes)=>bytes>=1000000?$"{bytes/1000000f:0.00} MB":bytes>=1000?$"{bytes/1000f:0.0} KB":bytes+" B";

        /// <summary>Open Tools → PolySpecs → Build and Preview.</summary>
        [MenuItem("Tools/PolySpecs/Build and Preview",false,1)]
        public static void Open()
        {
            var window=GetWindow<PolySpecsWindow>(false,"PolySpecs",true);
            window.minSize=new Vector2(418,390);
            if(!window.docked&&(window.position.width<460||window.position.height<550))
                window.position=new Rect(window.position.position,new Vector2(530,690));
            window.Show();
        }

        [MenuItem("Tools/PolySpecs/Add Scene Volume",false,12)]
        static void AddVolume()
        {
            var current=SceneObjects.Active<PolyVolume>();
            if(current){Selection.activeObject=current.gameObject;return;}
            var go=new GameObject("PolySpecs Volume",typeof(PolyVolume));
            Undo.RegisterCreatedObjectUndo(go,"Add PolySpecs volume");
            Selection.activeObject=go;
        }

        void OnInspectorUpdate(){if(tab==1)Repaint();}
        void OnHierarchyChange()
        {
            if(report!=null&&report.mode!=nameof(BuildMode.Live)&&report.scene!=SceneManager.GetActiveScene().name)
            {report=null;output=null;Repaint();}
        }
        [NonSerialized] string packageLabel;
        void OnEnable()
        {
            minSize=new Vector2(418,390);
            var package=UnityEditor.PackageManager.PackageInfo.FindForAssembly(typeof(PolySpecsWindow).Assembly);
            packageLabel=string.IsNullOrEmpty(package?.version)?"Preview":package.version+"   /   Preview";
        }
        void OnGUI()
        {
            Header();
            GUILayout.Space(9);
            EditorGUILayout.BeginHorizontal();
            GUILayout.Space(12);
            EditorGUILayout.BeginVertical();
            int selected=GUILayout.Toolbar(tab,Tabs,GUILayout.Height(24));
            if(tab!=selected){tab=selected;scroll=Vector2.zero;error=null;GUI.FocusControl(null);}
            GUILayout.Space(8);
            scroll=EditorGUILayout.BeginScrollView(scroll);
            float prev=EditorGUIUtility.labelWidth;
            EditorGUIUtility.labelWidth=Mathf.Min(170,position.width*.4f);
            EditorGUI.BeginChangeCheck();
            int panel=tab;
            if(panel==0)BuildPanel();
            else if(panel==1)LivePanel();
            else Diagnostics();
            if(EditorGUI.EndChangeCheck()&&panel==0)
            {
                Settings.Persist();
                if(report!=null)changed=reportSettings!=Hash128.Compute(JsonUtility.ToJson(Options));
            }
            if(!string.IsNullOrEmpty(error))EditorGUILayout.HelpBox(error,MessageType.Error);
            if(panel==1&&report!=null&&report.mode==nameof(BuildMode.Live))Summary();
            EditorGUIUtility.labelWidth=prev;
            GUILayout.Space(10);
            EditorGUILayout.EndScrollView();
            if(panel==0)BuildActions();
            EditorGUILayout.EndVertical();
            GUILayout.Space(12);
            EditorGUILayout.EndHorizontal();
        }
        void Header()
        {
            Rect r=GUILayoutUtility.GetRect(10,64,GUILayout.ExpandWidth(true));
            EditorGUI.DrawRect(r,Ink);
            // The three faces of the volume mark are drawn at the editor's display scale.
            if(Event.current.type==EventType.Repaint)
            {
                Handles.BeginGUI();
                Color old=Handles.color;
                Vector3 P(float x,float y)=>new Vector3(33+x,32+y);
                void Face(Color c,params Vector3[] v){Handles.color=c;Handles.DrawAAConvexPolygon(v);}
                Face(Mint,P(0,-18),P(16,-9),P(0,0),P(-16,-9));
                Face(new Color(.51f,.61f,1),P(-16,-7),P(-1,1.5f),P(-1,18),P(-16,9));
                Face(new Color(.3f,.4f,.91f),P(16,-7),P(1,1.5f),P(1,18),P(16,9));
                Handles.color=old;
                Handles.EndGUI();
            }
            GUIStyle Style(int size,Color c,TextAnchor align=TextAnchor.MiddleLeft)=>new GUIStyle(EditorStyles.label)
                {fontSize=size,fontStyle=FontStyle.Bold,normal={textColor=c},alignment=align};
            GUI.Label(new Rect(61,9,r.width-180,27),"PolySpecs",Style(20,Color.white));
            GUI.Label(new Rect(62,35,r.width-128,18),"UNITY    /    SNAP SPECS",Style(10,new Color(.68f,.74f,.95f)));
            string state=PlayToLens.MountedDevices>0?"●  SPECS":PlayToLens.DeviceCount>0?"○  Loading":
                PlayToLens.PreviewCount>0?"●  Studio":PlayToLens.Paired?"●  Paired":PlayToLens.Enabled?"○  Pairing":packageLabel;
            GUI.Label(new Rect(r.width-175,16,158,30),state,
                Style(11,PlayToLens.Enabled?Mint:new Color(.76f,.8f,.94f),TextAnchor.MiddleRight));
        }
        static void Heading(string text)
        {
            GUILayout.Space(5);
            EditorGUILayout.LabelField(text,EditorStyles.boldLabel);
            GUILayout.Space(3);
        }
        static bool ActionButton(string text,bool primary=false)
        {
            Color previous=GUI.backgroundColor;
            if(primary)GUI.backgroundColor=EditorGUIUtility.isProSkin?new Color(.35f,.83f,1.55f):new Color(.58f,.79f,1);
            bool hit=GUILayout.Button(text,GUILayout.Height(29));
            GUI.backgroundColor=previous;
            return hit;
        }
        static string FileField(string label,string path,bool folder=false,string extension="",string tooltip="")
        {
            using var row=new EditorGUILayout.HorizontalScope();
            path=EditorGUILayout.TextField(new GUIContent(label,tooltip),path);
            if(GUILayout.Button("…",GUILayout.Width(30)))
            {
                string result=folder?EditorUtility.OpenFolderPanel(label,Directory.GetCurrentDirectory(),""):
                    EditorUtility.OpenFilePanel(label,Directory.GetCurrentDirectory(),extension);
                if(!string.IsNullOrEmpty(result)){GUI.changed=true;path=result;}
            }
            return path;
        }
        static bool Section(ref bool expanded,string label,string detail)
        {
            using(new EditorGUILayout.HorizontalScope())
            {
                expanded=EditorGUILayout.Foldout(expanded,label,true,EditorStyles.foldoutHeader);
                var hint=new GUIContent(detail,detail);
                var style=EditorStyles.miniLabel;
                float width=Mathf.Min(225,EditorGUIUtility.currentViewWidth*.44f);
                if(style.CalcSize(hint).x>width)
                {
                    int left=0,right=detail.Length;
                    while(left+1<right)
                    {
                        int mid=(left+right)/2;
                        hint.text=detail.Substring(0,mid)+"…";
                        if(style.CalcSize(hint).x>width)right=mid;else left=mid;
                    }
                    hint.text=detail.Substring(0,left)+"…";
                }
                GUILayout.Label(hint,style,GUILayout.Width(width));
            }
            return expanded;
        }
        void BuildPanel()
        {
            var scene=SceneManager.GetActiveScene();
            var options=Options;
            using(new EditorGUILayout.HorizontalScope())
            {
                EditorGUILayout.LabelField(string.IsNullOrEmpty(scene.name)?"Unsaved scene":scene.name+(scene.isDirty?"  •  Unsaved changes":""),EditorStyles.boldLabel);
                if(GUILayout.Button("Scene volume",EditorStyles.miniButton,GUILayout.Width(104)))AddVolume();
            }
            if(report!=null&&report.mode!=nameof(BuildMode.Live))Summary();
            GUILayout.Space(6);
            options.mode=EditorGUILayout.Popup("Runtime",options.mode==BuildMode.GeometryOnly?1:0,Modes)==1?BuildMode.GeometryOnly:BuildMode.Standalone;
            if(options.mode==BuildMode.GeometryOnly){
                EditorGUILayout.HelpBox("Gameplay scripts are excluded. Use this to review art and placement.",MessageType.Info);
            }
            options.packageId=EditorGUILayout.TextField("Package ID",options.packageId);
            options.version=EditorGUILayout.TextField(new GUIContent("Lens version","Version of your game package, independent of the PolySpecs SDK."),options.version);
            Heading("Package budget");
            options.textureLimit=EditorGUILayout.IntPopup("Texture limit",options.textureLimit,Labels,Limits);
            options.budgetBytes=EditorGUILayout.IntSlider("Maximum size (MB)",(int)(options.budgetBytes/1000000),1,25)*1000000L;
            using(new EditorGUI.DisabledScope(options.warningsAsErrors))
                options.fitTextures=EditorGUILayout.Toggle("Retry smaller textures",options.fitTextures);
            options.includeAudio=EditorGUILayout.Toggle("Include audio clips",options.includeAudio);
            if(options.includeAudio)options.audioEncoding=(AudioEncoding)EditorGUILayout.EnumPopup("Track encoding",options.audioEncoding);
            options.native=EditorGUILayout.Toggle("Include native module",options.native);
            GUILayout.Space(8);
            if(options.mode==BuildMode.Standalone)
            {
                if(Section(ref simulation,"Runtime and physics",
                    options.physics2D.ToString()==options.physics3D.ToString()?
                    $"{options.playerProfile}   /   2D + 3D {options.physics2D}":
                    $"{options.playerProfile}   /   2D {options.physics2D}   /   3D {options.physics3D}"))
                {
                    options.playerProfile=(PlayerProfile)EditorGUILayout.EnumPopup(new GUIContent("Player profile","Mobile reports Android for touch input. Embedded reports EmbeddedLinuxArm64. This changes Application.platform only."),options.playerProfile);
                    options.physics2D=(PhysicsBackend2D)EditorGUILayout.EnumPopup(new GUIContent("2D physics","Adaptive adds Box2D for dynamic or scripted bodies and joints. Compact omits the solver and rejects joints. Accelerated adds the native Box2D module for compatible rigid bodies and keeps the script solver available."),options.physics2D);
                    options.physics3D=(PhysicsBackend3D)EditorGUILayout.EnumPopup(new GUIContent("3D physics","Adaptive adds native PhysX for moving bodies and detailed physics queries. Compact uses portable contacts."),options.physics3D);
                }
                string controls=ObjectNames.NicifyVariableName(options.screenControls.ToString());
                if(Section(ref inputs,"Screen and input",options.bluetoothGamepad?controls+" + gamepad":controls))
                {
                    options.deviceLanguage=EditorGUILayout.Toggle(new GUIContent("Device language","Standalone only. Snap treats language as user data. Only read when a script requests Application.systemLanguage."),options.deviceLanguage);
                    options.trackedMotion=EditorGUILayout.Toggle(new GUIContent("Head motion","Derive motion from tracked headset poses. Raw IMU samples are unavailable."),options.trackedMotion);
                    options.locationServices=EditorGUILayout.Toggle(new GUIContent("Location and compass","Expose precise location and north-aligned heading on SPECS. Requests precise GPS permission."),options.locationServices);
                    if(options.locationServices)
                        EditorGUILayout.HelpBox("The Lens requests precise location. Explain its use to players. Check Snap's Transparent Permission rules before combining location with connectivity.",MessageType.Info);
                    options.bluetoothGamepad=EditorGUILayout.Toggle(new GUIContent("Bluetooth gamepad","Standalone only. Requests Snap's experimental GameControllerModule for local gamepads and per-device rumble."),options.bluetoothGamepad);
                    options.cameraFrames=EditorGUILayout.Toggle(new GUIContent("Camera Frames","Let WebCamTexture or ARCameraManager request color or grayscale frames on SPECS. Review camera permissions and data handling before sharing a Lens."),options.cameraFrames);
                    options.microphoneInput=EditorGUILayout.Toggle(new GUIContent("Microphone Input","Allow Microphone.Start to capture audio into a local AudioClip. Recording stops when the Lens pauses."),options.microphoneInput);
                    options.pointCloudConfidence=EditorGUILayout.Toggle(new GUIContent("Point Cloud Confidence","Private previews only. Request experimental confidence values when AR Foundation point clouds are used."),options.pointCloudConfidence);
                    if(options.bluetoothGamepad){
                        options.bluetoothMotion=EditorGUILayout.Toggle(new GUIContent("Gamepad motion","Register a gyroscope and accelerometer per compatible gamepad in the Input System."),options.bluetoothMotion);
                        options.bluetoothTouchpad=EditorGUILayout.Toggle(new GUIContent("Gamepad touchpad","Register controller touchpads as independent virtual touchscreens. Includes UI input."),options.bluetoothTouchpad);
                    }
                    options.gameView=EditorGUILayout.Toggle(new GUIContent("Game view on screen","Use the game camera, including perspective or runtime cameras, on a spatial screen. An active PolyVolume keeps room placement."),options.gameView);
                    options.displayAspect=EditorGUILayout.FloatField(new GUIContent("Screen aspect","Width / height. 0 uses the camera or player defaults."),options.displayAspect);
                    if(options.mode==BuildMode.Standalone){
                        options.viewportWidth=EditorGUILayout.IntField(new GUIContent("Viewport width (px)","Logical Screen.width for UI and input. 0 uses the canvas, then the shared UI Toolkit screen reference width, then 1280. Height follows screen aspect."),options.viewportWidth);
                        options.viewportDpi=EditorGUILayout.FloatField(new GUIContent("Viewport DPI","Logical display density for Screen.dpi, physical UI units and touch gestures. 0 uses the display provider."),options.viewportDpi);
                    }
                    options.screenDistance=EditorGUILayout.FloatField(new GUIContent("Screen distance (m)","0 uses 1.12 m. Try 0.5 for fingertip controls."),options.screenDistance);
                    options.screenWidth=EditorGUILayout.FloatField(new GUIContent("Screen width (m)","0 uses the camera’s PolyScreen width. If both are 0, fit the distance and aspect."),options.screenWidth);
                    options.screenPoke=EditorGUILayout.Toggle(new GUIContent("Screen poke","Press and drag directly with the tracked index tip."),options.screenPoke);
                    options.transparentScreen=EditorGUILayout.Toggle(new GUIContent("Transparent screen","Keep the game surface’s alpha when showing the panel. Leave off for opaque solid-color game backgrounds."),options.transparentScreen);
                    options.screenControls=(ScreenControls)EditorGUILayout.EnumPopup(new GUIContent("Screen controls","Adaptive follows movement bindings. Driving maps a left pinch to steering and triggers. Dual Stick separates WASD and arrows on two pads below the game. Pointer Only keeps both hands for pointing."),options.screenControls);
                    if(options.screenControls!=ScreenControls.PointerOnly)
                        options.screenKeys=EditorGUILayout.TextField(new GUIContent("Screen keys","Up to six KeyCode names, for example Space E Mouse1 Escape. Leave empty to detect controls."),options.screenKeys);
                }
                ContentOptions(options);
                SourceOptions(options);
                bool preview=options.frameTestSeconds>0||options.profileFrames||options.recordFrameIntervals||options.drawGizmos||options.apiUsageFrame>0||options.includeSourceLocations;
                if(Section(ref development,"Development",preview?"Enabled":"Off"))
                {
                    options.profileFrames=EditorGUILayout.Toggle(new GUIContent("Profile frames","Measure delivered frames and bridge script time. Adds an on-screen counter and enables profiler markers."),options.profileFrames);
                    options.includeSourceLocations=EditorGUILayout.Toggle(new GUIContent("Stack frame locations","Include filenames, lines and columns for stack traces when portable symbols are available. Keep this off if filenames are private."),options.includeSourceLocations);
                    bool timing=EditorGUILayout.Toggle(new GUIContent("Sustained frame test","Display update intervals using the Lens clock. Pausing discards the current run."),options.frameTestSeconds>0);
                    if(!timing)options.frameTestSeconds=0;
                    else {
                        if(options.frameTestSeconds<=0)options.frameTestSeconds=600;
                        options.frameTestSeconds=EditorGUILayout.DelayedIntField("Test duration (seconds)",options.frameTestSeconds);
                        EditorGUILayout.HelpBox("Choose 15–3600 seconds. Use 600 on glasses for a sustained run. The overlay counts pointer presses and logs timing totals locally.",MessageType.Info);
                    }
                    options.recordFrameIntervals=EditorGUILayout.Toggle(new GUIContent("Log frame intervals","Capture elapsed frame and script times in the Lens log for Tools~/frame-times.mjs. Works with the meter off."),options.recordFrameIntervals);
                    options.drawGizmos=EditorGUILayout.Toggle(new GUIContent("Draw gizmos","Compile OnDrawGizmos, selected object callbacks and Debug lines for this export."),options.drawGizmos);
                    options.apiUsageFrame=Math.Max(0,EditorGUILayout.IntField(new GUIContent("Log API use at frame","Standalone preview only. Enter a frame number to log executed API sites and method entries for Tools~/api-usage.mjs. Zero disables recording."),options.apiUsageFrame));
                }
                if(options.apiUsageFrame>0)EditorGUILayout.HelpBox("Recording adds code and runtime overhead. Set this to zero before shipping. Decode one complete API map with the matching report.json.",MessageType.Info);
                if(options.profileFrames||options.drawGizmos||options.recordFrameIntervals)EditorGUILayout.HelpBox("Timing measures completed game updates. GPU and display times are unavailable. Turn off recordings and overlays before shipping.",MessageType.Info);
            }
            if(Section(ref advanced,"Advanced settings",options.warningsAsErrors?"Warnings as errors":""))
            {
                options.warningsAsErrors=EditorGUILayout.Toggle("Warnings as errors",options.warningsAsErrors);
                options.linearTransparency=EditorGUILayout.Toggle(new GUIContent("Linear transparency","Read the background for translucent Lit surfaces, wrist fades, default lines, unlit sprites and uGUI images in linear projects. Profile overlapping layers on device."),options.linearTransparency);
                Settings.folder=FileField("Build folder",Settings.folder,true);
                options.lensStudio=FileField("Lens Studio CLI",options.lensStudio);
                if(Application.platform==RuntimePlatform.OSXEditor){
                    Settings.separatePreviewTemp=EditorGUILayout.Toggle("Separate preview temp",Settings.separatePreviewTemp);
                    if(Settings.separatePreviewTemp)EditorGUILayout.HelpBox("Open Lens Studio starts a new instance with a separate temporary folder. Use this if preview stalls at startup. Close older test windows before opening another copy.",MessageType.Info);
                }
                options.extension=FileField("Lens extension",options.extension,false,"js");
                if(GUILayout.Button("Verify existing SPK…"))
                {
                    string path=EditorUtility.OpenFilePanel("Verify with current package ID, version and budget",Settings.folder,"spk");
                    if(path!="")Run(()=>LensBuild.Inspect(path,options),Path.GetDirectoryName(path));
                }
            }
            if(!File.Exists(options.lensStudio))
                EditorGUILayout.HelpBox("Select the Lens Studio executable in Advanced settings.",MessageType.Warning);
        }
        void ContentOptions(BuildOptions options)
        {
            bool hasWeb=!string.IsNullOrWhiteSpace(options.webOrigins);
            bool hosted=!string.IsNullOrEmpty(options.contentBaseUrl);
            string status=hosted?(hasWeb?"Hosted + web":"Hosted"):(hasWeb?"Local + web":"Local");
            if(Section(ref content,"Content and networking",status))
            {
                options.contentBaseUrl=EditorGUILayout.TextField(new GUIContent("Content URL","Optional HTTPS directory for binary media. Leave empty to package everything in the Lens."),options.contentBaseUrl);
                options.webOrigins=EditorGUILayout.TextField(new GUIContent("Web origins","Space-separated exact origins for UnityWebRequest, including optional ports. Leave empty to disable requests."), options.webOrigins);
                options.addressableKeys=EditorGUILayout.TextField(new GUIContent("Addressable keys","List computed keys or labels, separated by semicolons. An empty list includes all eligible entries when a script computes keys or enumerates the catalog. Literal keys and Inspector references are automatic."), options.addressableKeys);
                if (!string.IsNullOrWhiteSpace(options.webOrigins)||!string.IsNullOrEmpty(options.contentBaseUrl))
                {
                    options.webAdapterOrigins=EditorGUILayout.TextField(new GUIContent("HTTP adapter origins","Optional subset of Web origins with the PolySpecs endpoint installed. Enables HEAD, OPTIONS and explicit redirect limits."),options.webAdapterOrigins);
                    options.webResponseBytes=Math.Max(0,EditorGUILayout.IntField(new GUIContent("Response limit (bytes)","Zero uses the platform limit. Set a budget on memory-constrained hosts."),options.webResponseBytes));
                    options.allowInsecureWeb=EditorGUILayout.Toggle(new GUIContent("Experimental HTTP","Private previews only. HTTP traffic is unencrypted."),options.allowInsecureWeb);
                }
            }
            if(!string.IsNullOrEmpty(options.contentBaseUrl))
                EditorGUILayout.HelpBox("This Lens needs a connection at startup. Host the generated Content files at this URL. PolySpecs never uploads files. Use only assets you can distribute.",MessageType.Info);
            if (!string.IsNullOrWhiteSpace(options.webOrigins)||!string.IsNullOrEmpty(options.contentBaseUrl))
            {
                EditorGUILayout.HelpBox(options.allowInsecureWeb?"Private preview only. HTTP requests are visible on the network. Never send credentials over HTTP.":"All game scripts share these destinations for reads and writes. Never embed secrets in the Lens.",options.allowInsecureWeb?MessageType.Warning:MessageType.Info);
            }
            else {options.allowInsecureWeb=false;options.webAdapterOrigins="";}
        }
        static void FallbackFonts(BuildOptions options)
        {
            options.emojiFallback=(EmojiFallbackMode)EditorGUILayout.EnumPopup(new GUIContent("Noto Emoji",
                "Add a monochrome fallback when a saved label needs it. Choose Always for chat or player names. The full face adds about 2 MB before compression."),options.emojiFallback);
            var paths=options.fallbackFontPaths??Array.Empty<string>();
            var title=new GUIContent("Text fallback fonts","Ordered project fonts for TextCore fallback lookups. Drag a font here to include it in the Lens.");
            EditorGUILayout.LabelField(title,EditorStyles.boldLabel);
            if(paths.Length>0)EditorGUILayout.LabelField("Checked from top to bottom. Include only fonts you can distribute.",EditorStyles.wordWrappedMiniLabel);
            for(int i=0;i<paths.Length;i++){
                var font=AssetDatabase.LoadAssetAtPath<Font>(paths[i]);
                using(new EditorGUILayout.HorizontalScope()){
                    var selected=(Font)EditorGUILayout.ObjectField(font,typeof(Font),false);
                    if(selected!=font){
                        if(selected)paths[i]=AssetDatabase.GetAssetPath(selected);
                        else{options.fallbackFontPaths=paths.Where((_,j)=>j!=i).ToArray();return;}
                    }
                    using(new EditorGUI.DisabledScope(i==0)){
                        if(GUILayout.Button(new GUIContent("Up","Check this font earlier"),GUILayout.Width(36))){
                            (paths[i-1],paths[i])=(paths[i],paths[i-1]);
                            GUI.changed=true;
                        }
                    }
                    if(GUILayout.Button(new GUIContent("Remove","Leave this asset in the project"),GUILayout.Width(66))){
                        options.fallbackFontPaths=paths.Where((_,j)=>j!=i).ToArray();
                        GUI.changed=true;
                        return;
                    }
                }
                if(!font)EditorGUILayout.HelpBox("Missing project font "+paths[i],MessageType.Warning);
                else if(!SceneCompiler.FallbackFont(paths[i]))
                    EditorGUILayout.HelpBox("Select an imported TrueType or OpenType face with Include Font Data enabled.",MessageType.Warning);
            }
            var added=(Font)EditorGUILayout.ObjectField("Add font",null,typeof(Font),false);
            if(!added)return;
            string path=AssetDatabase.GetAssetPath(added);
            if(!paths.Contains(path))options.fallbackFontPaths=paths.Append(path).ToArray();
        }

        internal static BuildOptions WindowOptions(BuildOptions options)
        {
            var selected=options.Copy();
            if(selected.mode!=BuildMode.Standalone){
                selected.includeBuildScenes=false;
                selected.additionalScenes=Array.Empty<string>();
                selected.runUnityBuild=false;
            }
            return selected;
        }

        static void AdditionalScenes(BuildOptions options)
        {
            var paths=options.additionalScenes??Array.Empty<string>();
            EditorGUILayout.LabelField(new GUIContent("Additional scenes",
                "Add individual scenes without editing the project's build profile. Existing build indices are preserved."),EditorStyles.boldLabel);
            for(int i=0;i<paths.Length;i++){
                string path=paths[i];
                var scene=LensBuild.ProjectScenePath(path)?AssetDatabase.LoadAssetAtPath<SceneAsset>(path):null;
                using(new EditorGUILayout.HorizontalScope()){
                    var selected=(SceneAsset)EditorGUILayout.ObjectField(scene,typeof(SceneAsset),false);
                    if(selected!=scene){
                        if(!selected){options.additionalScenes=paths.Where((_,j)=>j!=i).ToArray();return;}
                        path=paths[i]=AssetDatabase.GetAssetPath(selected);
                    }
                    using(new EditorGUI.DisabledScope(i==0)){
                        if(GUILayout.Button(new GUIContent("Up","Bundle this scene earlier"),GUILayout.Width(36))){
                            (paths[i],paths[i-1])=(paths[i-1],paths[i]);return;
                        }
                    }
                    using(new EditorGUI.DisabledScope(i==paths.Length-1)){
                        if(GUILayout.Button(new GUIContent("Down","Bundle this scene later"),GUILayout.Width(49))){
                            (paths[i],paths[i+1])=(paths[i+1],paths[i]);return;
                        }
                    }
                    if(GUILayout.Button(new GUIContent("−","Exclude from this list"),GUILayout.Width(25))){
                        options.additionalScenes=paths.Where((_,j)=>j!=i).ToArray();return;
                    }
                    scene=selected;
                }
                if(!LensBuild.ProjectScenePath(path)||!scene)
                    EditorGUILayout.HelpBox("Choose a saved scene under Assets/ or remove this entry. Check "+path,MessageType.Warning);
                else if(Array.IndexOf(paths,path)<i)
                    EditorGUILayout.HelpBox("Already in this list. Each scene is bundled once.",MessageType.Info);
            }
            var added=(SceneAsset)EditorGUILayout.ObjectField("Add scene",null,typeof(SceneAsset),false);
            if(added){
                string path=AssetDatabase.GetAssetPath(added);
                if(!paths.Contains(path))options.additionalScenes=paths.Append(path).ToArray();
            }
        }

        void SourceOptions(BuildOptions options)
        {
            bool standalone=options.mode==BuildMode.Standalone;
            string scenes=standalone&&options.includeBuildScenes?"Build scenes":"Active scene";
            if(standalone&&options.additionalScenes?.Length>0)scenes+=" + selected";
            if(Section(ref sources,"Scenes and code",standalone&&options.runUnityBuild?scenes+" + callbacks":scenes))
            {
                if(standalone){
                    options.includeBuildScenes=EditorGUILayout.Toggle("Include build scenes",options.includeBuildScenes);
                    AdditionalScenes(options);
                }
                if(options.mode==BuildMode.Standalone)
                    options.scriptTarget=(ScriptTarget)EditorGUILayout.EnumPopup(new GUIContent("Script target",
                        "Compile the selected platform's C# branch without switching the active project. Android requires Android Build Support. The player profile controls Application.platform."),options.scriptTarget);
                if(standalone){
                    string previous=string.Join(";",options.extraScriptingDefines??Array.Empty<string>());
                    string next=EditorGUILayout.DelayedTextField(new GUIContent("Extra defines",
                        "C# feature symbols for this build only. Separate symbols with semicolons."),previous);
                    if(next!=previous)options.extraScriptingDefines=ScriptCompiler.ParseDefines(next);
                    if(ScriptCompiler.DefineError(options.extraScriptingDefines) is string defineError)
                        EditorGUILayout.HelpBox(defineError,MessageType.Error);
                }
                if(standalone&&options.scriptTarget==ScriptTarget.Android){
                    if(!BuildPipeline.IsBuildTargetSupported(BuildTargetGroup.Android,BuildTarget.Android))
                        EditorGUILayout.HelpBox("Install Android Build Support for this Unity Editor to compile Android player code.",MessageType.Warning);
                    if(options.playerProfile!=PlayerProfile.Mobile)
                        EditorGUILayout.HelpBox("The Android target enables UNITY_ANDROID. Select the Mobile player profile for matching Application.platform checks.",MessageType.Info);
                }
                if(options.native)options.nativePluginRoots=EditorGUILayout.TextField(new GUIContent("Native source folders",
                    "Leave empty to find reachable C/C++ sources under Plugins. Separate trusted project or package folders with semicolons."),options.nativePluginRoots);
                if(standalone)options.runUnityBuild=EditorGUILayout.Toggle(new GUIContent("Unity build callbacks",
                    "Rebuild desktop player data and run scene processors before capturing generated assets."),options.runUnityBuild);
                if(standalone)
                    options.assetBundleManifestPath=FileField("AssetBundle manifest",options.assetBundleManifestPath??"",
                        extension:"manifest",tooltip:"Optional top-level .manifest file produced by Unity. Keeps scripts and physics used only in bundles.");
                if(options.mode==BuildMode.Standalone){
                    FallbackFonts(options);
                    EditorGUILayout.LabelField(new GUIContent("Exclude URP features","Optional fully qualified renderer feature types, one per line. Excludes every instance on every camera. Leave empty to use the Unity renderer."));
                    string types=string.Join("\n",options.excludedRendererFeatures??Array.Empty<string>());
                    string revised=EditorGUILayout.TextArea(types,GUILayout.MinHeight(20),GUILayout.MaxHeight(96));
                    if(revised!=types)options.excludedRendererFeatures=revised.Replace("\r\n","\n").Split('\n');
                    if(!string.IsNullOrWhiteSpace(revised))EditorGUILayout.HelpBox("This standalone build omits the listed features on every camera. Your Unity renderer assets are unchanged.",MessageType.Warning);
                }
                EditorGUILayout.LabelField(new GUIContent("Additional source packages","Optional Unity package IDs, one per line. Compile their reachable player C# in standalone builds. Third-party packages are discovered automatically."));
                string sourceIds=string.Join("\n",options.managedPackages??Array.Empty<string>());
                string editedIds=EditorGUILayout.TextArea(sourceIds,GUILayout.MinHeight(36),GUILayout.MaxHeight(120));
                if(sourceIds!=editedIds)options.managedPackages=editedIds.Replace("\r\n","\n").Split('\n');
                EditorGUILayout.LabelField(new GUIContent("Launch arguments", "One public argument per line. The package ID is argument zero. Anyone with the Lens can read these values."));
                string before=string.Join("\n",options.launchArguments??Array.Empty<string>());
                string after=EditorGUILayout.TextArea(before,GUILayout.MinHeight(36),GUILayout.MaxHeight(120));
                if(after!=before)options.launchArguments=string.IsNullOrEmpty(after)?Array.Empty<string>():after.Replace("\r\n","\n").Split('\n');
                Settings.manualEffects=!EditorGUILayout.Toggle(new GUIContent("Bake missing effects",
                    "Before Export or Build, capture missing and stale Visual Effect Graph frames. Clear to use only existing bakes."),!Settings.manualEffects);
                if(!VfxBaker.Busy&&preparing==null)
                {
                    if(GUILayout.Button("Bake Visual Effect Graphs"))Try(()=>VfxBaker.Begin(WindowOptions(options)));
                    if(VfxBaker.Status!="Ready")EditorGUILayout.LabelField(VfxBaker.Status,EditorStyles.wordWrappedMiniLabel);
                }
            }
            if(VfxBaker.Busy)
            {
                EditorGUILayout.HelpBox(VfxBaker.Status,MessageType.Info);
                if(GUILayout.Button("Cancel effect bake"))VfxBaker.Cancel();
                Repaint();
            }
            if(standalone&&options.runUnityBuild)EditorGUILayout.HelpBox(
                "Build and Export start with a clean desktop player build. Unity recompiles scripts and rebuilds cached player data. Save all open scenes. Installed callbacks can change project assets or perform other build steps. PolySpecs removes the temporary player. Analyze reads the current Editor state.",
                MessageType.Warning);
            if(options.launchArguments?.Any(value=>!string.IsNullOrEmpty(value))==true)
                EditorGUILayout.HelpBox("Arguments ship in the Lens. Keep secrets out of this field.",MessageType.Info);
            if(standalone&&(options.includeBuildScenes||options.additionalScenes?.Length>0))
                EditorGUILayout.HelpBox("Starts in the active scene. All bundled scenes share one package and size budget.",MessageType.Info);
        }
        [NonSerialized] System.Threading.CancellationTokenSource preparing;
        void OnDisable()=>preparing?.Cancel();

        // Keep the scripting entry point synchronous. A window build waits
        // for an Editor update loop only when the project needs new frames.
        async void QueueBuild(bool package)
        {
            if(preparing!=null||VfxBaker.Busy)return;
            if(Settings.manualEffects){Build(package);return;}
            error=null;
            var scene=SceneManager.GetActiveScene();
            var folder=Settings.folder;
            var inputs=JsonUtility.ToJson(Options);
            var selection=WindowOptions(Options);
            var levels=LensBuild.ExportPaths(scene.path,selection);
            using var cancel=new System.Threading.CancellationTokenSource();
            preparing=cancel;
            try{
                await VfxBaker.PrepareAsync(selection,cancellationToken:cancel.Token);
                cancel.Token.ThrowIfCancellationRequested();
                if(!this)return;
                if(!scene.isLoaded||scene!=SceneManager.GetActiveScene()||EditorApplication.isCompiling||
                    EditorApplication.isPlayingOrWillChangePlaymode||folder!=Settings.folder||inputs!=JsonUtility.ToJson(Options)||
                    !levels.SequenceEqual(LensBuild.ExportPaths(scene.path,selection)))
                    throw new InvalidOperationException("The scene or options changed during capture. Build again with the current settings.");
                Build(package);
            }catch(OperationCanceledException){error="Effect capture canceled. No build was started.";}
            catch(Exception e){error=e.Message;}
            finally{preparing=null;if(this)Repaint();}
        }

        void BuildActions()
        {
            GUILayout.Space(5);
            using(new EditorGUI.DisabledScope(EditorApplication.isPlayingOrWillChangePlaymode||preparing!=null||VfxBaker.Busy))
            using(new EditorGUILayout.HorizontalScope())
            {
                if(ActionButton("Analyze"))Analyze();
                if(ActionButton("Export project"))QueueBuild(false);
                if(ActionButton("Build SPK",true))QueueBuild(true);
            }
            if(EditorApplication.isPlayingOrWillChangePlaymode)
                EditorGUILayout.HelpBox("Exit Play Mode to package a scene. Use Play to Lens for live preview.",MessageType.Info);
            GUILayout.Space(9);
        }
        void LivePanel()
        {
            bool enabled=PlayToLens.Enabled;
            Heading(PlayToLens.Status);
            if(!enabled)
            {
                transport=GUILayout.Toolbar(transport,new[]{"Simulator","Wi-Fi device","WSS relay","WSS tunnel"});
                GUILayout.Space(8);
                if(transport==1)
                {
                    EditorGUILayout.HelpBox("Choose this Mac’s address on the same network as your SPECS. Encrypted device traffic uses port 7569. Allow incoming connections for Node if macOS asks.",MessageType.Info);
                    bool refresh=GUILayout.Button("Refresh networks",EditorStyles.miniButton);
                    if(addresses==null||refresh)
                        Try(()=>{addresses=PlayToLens.LocalAddresses();network=0;});
                    if(addresses==null||addresses.Length==0){
                        EditorGUILayout.HelpBox("No private IPv4 interface found. Check Wi-Fi or choose WSS relay.",MessageType.Warning);
                        return;
                    }
                    network=EditorGUILayout.Popup("Host IPv4",network,addresses);
                    EditorGUILayout.HelpBox("Use a trusted development network. The host project contains a private pairing key. Never publish or commit it.",MessageType.Warning);
                }
                else if(transport==2)
                {
                    EditorGUILayout.HelpBox("Use a trusted TLS relay reachable from the glasses. Enter its two different random keys.",MessageType.Info);
                    endpoint=EditorGUILayout.TextField("Relay URL",endpoint);
                    lensKey=EditorGUILayout.PasswordField("Lens key",lensKey);
                    editorKey=EditorGUILayout.PasswordField("Editor key",editorKey);
                }
                else if(transport==3)
                {
                    EditorGUILayout.HelpBox("Forward a private development tunnel to 127.0.0.1:7569. Enter the public wss:// address. Keep the Editor port 7568 local. Stop the tunnel after testing.",MessageType.Info);
                    endpoint=EditorGUILayout.TextField("Device gateway",endpoint);
                }
                else EditorGUILayout.HelpBox("Start a local relay on 127.0.0.1:7568. The development Lens uses experimental networking for loopback.",MessageType.Info);
                if(ActionButton("Start session",true))Try(()=>{
                    if(transport==1)PlayToLens.StartWiFi(addresses[network]);
                    else if(transport==2)PlayToLens.Start(endpoint,lensKey,editorKey);
                    else if(transport==3)PlayToLens.StartTunnel(endpoint);
                    else PlayToLens.Start();
                    lensKey=editorKey="";
                });
                return;
            }
            EditorGUILayout.LabelField("Lens endpoint",PlayToLens.LensEndpoint);
            if(PlayToLens.WiFi)EditorGUILayout.LabelField("Transport",PlayToLens.Tunnel?"Encrypted WSS tunnel · developer only":"Encrypted Wi-Fi · developer only");
            EditorGUILayout.LabelField("Lens Studio previews",PlayToLens.PreviewCount.ToString());
            EditorGUILayout.LabelField("SPECS",PlayToLens.DeviceCount+" connected · "+PlayToLens.MountedDevices+" showing this scene");
            if(PlayToLens.WiFi&&PlayToLens.Paired&&PlayToLens.PreviewCount>0&&PlayToLens.DeviceCount==0)
                EditorGUILayout.HelpBox("Only Lens Studio is reporting a connection. Check the preview on the glasses.",MessageType.Warning);
            if(PlayToLens.Paired&&!Application.isPlaying)
                EditorGUILayout.HelpBox("Edit Mode mirrors scene changes. Enter Play Mode to run the game and apply input.",MessageType.Info);
            EditorGUILayout.LabelField("Scene snapshots",PlayToLens.Epoch.ToString());
            EditorGUILayout.LabelField("Frame updates",PlayToLens.Sequence.ToString());
            EditorGUILayout.LabelField("Input events",PlayToLens.Inputs.ToString());
            GUILayout.Space(8);
            using(new EditorGUILayout.HorizontalScope())
            {
                if(ActionButton("Resync"))PlayToLens.Resync();
                if(ActionButton("Stop"))Try(PlayToLens.Stop);
                if(ActionButton("Forget keys"))Try(PlayToLens.RotateKeys);
            }
            Heading("Development Lens");
            bool touch=EditorGUILayout.Toggle("Virtual touchscreen",PlayToLens.TouchInput);
            if(touch!=PlayToLens.TouchInput)PlayToLens.TouchInput=touch;
            if(touch)EditorGUILayout.LabelField("Touch contacts",PlayToLens.TouchCount.ToString());
            if(touch)EditorGUILayout.HelpBox("Pinches, panel pokes and screen contacts feed a Unity Input System Touchscreen in Play Mode. Use one input path per action to avoid duplicate selection.",MessageType.Info);
            bool typing=EditorGUILayout.Toggle("XR text input",PlayToLens.TextInput);
            if(typing!=PlayToLens.TextInput)PlayToLens.TextInput=typing;
            if(typing)EditorGUILayout.HelpBox("Rebuild the host to enable the SPECS keyboard. Use non-sensitive test text only. Other paired previews see scene text. Password fields are excluded.",MessageType.Warning);
            Options.extension=FileField("Lens extension",Options.extension,false,"js");
            EditorGUILayout.HelpBox("Build once per session. Open the project in Lens Studio and start Unity Play Mode. Pairing data is embedded in these files. Keep them private.",MessageType.Info);
            using(new EditorGUI.DisabledScope(preparing!=null||VfxBaker.Busy))
            using(new EditorGUILayout.HorizontalScope())
            {
                if(ActionButton("Export host project"))Build(false,true);
                if(ActionButton("Build host SPK",true))Build(true,true);
            }
        }
        void Try(Action action)
        {
            error=null;
            try{action();}
            catch(Exception ex){error=ex.Message;}
        }
        void Run(Func<BuildReport> action,string dir)
        {
            Try(()=>{
                report=null;output=dir;scroll=Vector2.zero;changed=false;
                try
                {
                    EditorUtility.DisplayProgressBar("PolySpecs","Checking scene and package…",.45f);
                    report=action();
                    reportSettings=Hash128.Compute(JsonUtility.ToJson(Options));
                }
                finally{EditorUtility.ClearProgressBar();}
            });
            Repaint();
        }
        /// <summary>Analyze the loaded scene using the current window settings.</summary>
        public void Analyze()=>Run(()=>LensBuild.Analyze(WindowOptions(Options)),null);

        /// <summary>Export with the current settings into a uniquely named build folder.</summary>
        public void Build(bool package,bool live=false)
        {
            Try(()=>{
                string name=live?"Player":SceneManager.GetActiveScene().name;
                name=System.Text.RegularExpressions.Regex.Replace(name,@"[^\w-]","_");
                string dir=Path.GetFullPath(Path.Combine(Settings.folder,name+"-"+DateTime.UtcNow.ToString("yyyyMMdd-HHmmss-fff")));
                Run(()=>live?PlayToLens.BuildHost(dir,package,Options.lensStudio,Options.native,Options.extension):LensBuild.Build(dir,WindowOptions(Options),package),dir);
            });
        }
        void Summary()
        {
            GUILayout.Space(8);
            var r=report;
            if(changed)EditorGUILayout.HelpBox("Showing the previous result. Run Analyze or build again to apply your settings.",MessageType.Info);
            using(new EditorGUILayout.VerticalScope(EditorStyles.helpBox))
            {
                Heading((r.Failed?"Needs attention":r.accepted?"Verified package":r.sourceBytes>0?"Project exported":"Analysis complete")+"    /    "+(r.scene??r.packageId));
                if(r.objects>0)
                    EditorGUILayout.LabelField($"{r.objects:N0} objects    •    {r.meshes:N0} meshes    •    {r.triangles:N0} unique triangles    •    {r.methods} methods",EditorStyles.miniLabel);
                if(r.contentFiles>0)EditorGUILayout.HelpBox("Host "+r.contentFiles+" files from Content. Download per launch "+Size(r.contentBytes)+".",MessageType.Info);
                if(r.packageBytes>0)
                {
                    EditorGUILayout.LabelField(Size(r.packageBytes)+"  /  "+Size(r.budgetBytes),
                        r.signatureVerified?"Signature verified":"Size check",EditorStyles.boldLabel);
                    Rect bar=GUILayoutUtility.GetRect(1,6,GUILayout.ExpandWidth(true));
                    EditorGUI.DrawRect(bar,new Color(.48f,.54f,.7f,.25f));
                    bar.width*=Mathf.Clamp01((float)r.packageBytes/Math.Max(1,r.budgetBytes));
                    bar.width=Mathf.Max(4,bar.width);
                    EditorGUI.DrawRect(bar,r.accepted?Mint:Gold);
                    GUILayout.Space(6);
                    if(r.accepted)EditorGUILayout.LabelField("Headroom",Size(r.budgetBytes-r.packageBytes)+(r.debug?"   •   Debug signing":""));
                }
                if(r.physX)EditorGUILayout.HelpBox("Native 3D physics · In Lens Studio, choose Run Simulator to load PhysX. The regular Preview panel cannot run the native library.",MessageType.Info);
                if(r.issues.Count>0)EditorGUILayout.HelpBox(r.issues.FirstOrDefault(i=>i.severity=="error")?.message??r.issues[0].message,r.Failed?MessageType.Error:MessageType.Warning);
                using(new EditorGUILayout.HorizontalScope())
                {
                    if(GUILayout.Button("Diagnostics ("+r.issues.Count+")")){tab=2;scroll=Vector2.zero;}
                    if(!string.IsNullOrEmpty(output)&&Directory.Exists(output))
                    {
                        if(GUILayout.Button("Reveal files"))EditorUtility.RevealInFinder(output);
                        var project=Path.Combine(output,"Project","PolySpecs.esproj");
                        if(File.Exists(project)&&GUILayout.Button("Open Lens Studio"))
                            LaunchPreview(project);
                    }
                }
            }
            if(r.assets.Count>0)
            {
                GUILayout.Space(2);
                Heading("Largest assets before compression");
                foreach(var asset in r.assets.OrderByDescending(x=>x.Value).Take(3))
                {
                    var parts=asset.Key.Split('/');
                    using(new EditorGUILayout.HorizontalScope())
                    {
                        EditorGUILayout.LabelField(parts.Length>1?parts[1]:asset.Key,EditorStyles.label);
                        GUILayout.Label(parts[0],EditorStyles.miniLabel,GUILayout.Width(70));
                        GUILayout.Label(Size(asset.Value),EditorStyles.boldLabel,GUILayout.Width(82));
                    }
                }
            }
        }
        void Diagnostics()
        {
            if(report==null)
            {
                EditorGUILayout.HelpBox("Analyze the current scene to see unsupported features and your largest assets.",MessageType.Info);
                using(new EditorGUI.DisabledScope(EditorApplication.isPlayingOrWillChangePlaymode))
                    if(ActionButton("Analyze scene",true))Analyze();
                return;
            }
            if(changed)EditorGUILayout.HelpBox("These diagnostics use the previous settings. Analyze again to refresh them.",MessageType.Info);
            filter=EditorGUILayout.TextField(filter,EditorStyles.toolbarSearchField);
            bool Match(string value)=>string.IsNullOrEmpty(filter)||value.IndexOf(filter,StringComparison.OrdinalIgnoreCase)>=0;
            if(report.rendererFeatures.Count>0){
                Heading("URP renderer features");
                foreach(var feature in report.rendererFeatures)EditorGUILayout.LabelField(feature,EditorStyles.wordWrappedLabel);
            }
            Heading(report.issues.Count==1?"1 diagnostic":report.issues.Count+" diagnostics");
            foreach(var issue in report.issues.Where(i=>Match(i.path+" "+i.message+" "+i.code)).OrderBy(i=>i.severity))
            {
                using(new EditorGUILayout.VerticalScope(EditorStyles.helpBox))
                {
                    if(GUILayout.Button(issue.code+"    "+issue.path,EditorStyles.linkLabel)){
                        var go=GameObject.Find(issue.path);
                        if(go){Selection.activeGameObject=go;EditorGUIUtility.PingObject(go);}
                    }
                    EditorGUILayout.LabelField(issue.message,EditorStyles.wordWrappedLabel);
                }
            }
            if(report.issues.Count==0)EditorGUILayout.LabelField("No known blockers. Test the Lens in Simulator.",EditorStyles.wordWrappedLabel);
            if(GUILayout.Button("Copy JSON report"))EditorGUIUtility.systemCopyBuffer=report.ToJson();
            Heading("Assets before compression");
            foreach(var entry in report.assets.OrderByDescending(x=>x.Value).Where(x=>Match(x.Key)).Take(60))
            {
                using(new EditorGUILayout.HorizontalScope())
                {
                    EditorGUILayout.LabelField(entry.Key,EditorStyles.miniLabel);
                    GUILayout.Label(Size(entry.Value),EditorStyles.miniBoldLabel,GUILayout.Width(78));
                }
            }
            if(report.managedMethods.Count>0){
                Heading("Reachable methods by assembly");
                foreach(var row in report.managedMethods.Where(a=>Match(a.Key)))
                    EditorGUILayout.LabelField(row.Key,row.Value.ToString());
            }
            if(report.callSites.Count>0){
                Heading("Calls by signature");
                EditorGUILayout.HelpBox("Managed calls use compiled C# bodies. Binding calls use the bridge. Seen calls were discovered in IL. A blocked call prevented translation. Run the exported scene to verify behavior.",MessageType.Info);
                var visible=report.callSites.Where(a=>Match(a.Key+" "+a.Value)).OrderBy(a=>a.Value=="blocked"?0:a.Value=="seen"?1:2).ToArray();
                foreach(var row in visible.Take(50))
                    EditorGUILayout.LabelField(row.Value+"   "+row.Key,EditorStyles.wordWrappedMiniLabel);
                if(visible.Length>50)EditorGUILayout.LabelField("Showing 50 of "+visible.Length+". Search above or copy the JSON report.");
            }
        }
    }
}
