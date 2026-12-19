using UnityEditor;
using UnityEngine;
using PolySpecs.Editor;
using Object=UnityEngine.Object;

namespace PolySpecs.XR.Editor
{
    /// <summary>Point, pinch and pose two independent tracked hands in Unity Play Mode.</summary>
    public sealed class HandsSimulatorWindow : EditorWindow
    {
        [SerializeField] HandSimulation left=new HandSimulation{side=SpatialSource.Left,viewport=new Vector2(.37f,.5f)};
        [SerializeField] HandSimulation right=new HandSimulation{side=SpatialSource.Right,viewport=new Vector2(.63f,.5f)};
        [SerializeField] int hand=1;
        [SerializeField] bool advanced;
        [SerializeField] bool surface;
        [SerializeField] Vector3 floor=new Vector3(0,-.28f,0);
        PlayInput pump;
        PolyVolume volume;
        RenderTexture output;
        Camera view;
        double lastCapture;
        Vector2 scroll;
        bool dragging;
        static readonly Color Mint=new Color(.32f,.92f,.75f),Blue=new Color(.52f,.69f,1);
        static readonly string[] presets={"Open","Point","V sign","Fist"};
        static readonly Fingers[] shapes={0,Fingers.Middle|Fingers.Ring|Fingers.Little,Fingers.Ring|Fingers.Little,Fingers.All};
        /// <summary>Current editable settings for the left hand.</summary>
        public HandSimulation Left=>left;
        /// <summary>Current editable settings for the right hand.</summary>
        public HandSimulation Right=>right;

        /// <summary>Open the simulator. Both hands start with tracking disabled.</summary>
        [MenuItem("Tools/PolySpecs/XR/Hands Simulator",false,20)]
        public static void Open()
        {
            var window=GetWindow<HandsSimulatorWindow>();
            window.titleContent=new GUIContent("SPECS Hands");
            window.minSize=new Vector2(342,476);
            window.Show();
        }

        void OnEnable()
        {
            EditorApplication.playModeStateChanged+=Transition;
            EditorApplication.update+=Pump;
        }
        void OnDisable()
        {
            EditorApplication.playModeStateChanged-=Transition;
            EditorApplication.update-=Pump;
            Clear();
        }
        void Transition(PlayModeStateChange state)
        {
            if(state==PlayModeStateChange.ExitingPlayMode||state==PlayModeStateChange.ExitingEditMode)Clear();
        }
        void Clear()
        {
            left.Release();right.Release();
            if(surface)SpecsSurface.Clear();
            if(pump)Object.DestroyImmediate(pump.gameObject);
            if(output){output.Release();Object.DestroyImmediate(output);}
            pump=null;view=null;output=null;
            dragging=false;
            if(!PlayToLens.Paired&&Application.isPlaying)SpecsInput.Disconnect();
        }
        void Pump()
        {
            if(!Application.isPlaying||!EditorApplication.isPlayingOrWillChangePlaymode)return;
            if(!pump)
            {
                var root=new GameObject("SPECS hand preview"){hideFlags=HideFlags.HideAndDontSave};
                Object.DontDestroyOnLoad(root);
                pump=root.AddComponent<PlayInput>();
                pump.ResetOnDisable=false;
                pump.BeforeUpdate=Tick;
            }
            if(!view||!view.isActiveAndEnabled)view=Camera.main;
            if(!volume||volume.gameObject.scene!=UnityEngine.SceneManagement.SceneManager.GetActiveScene())
                volume=PolySpecs.Editor.SceneObjects.Active<PolyVolume>();
            if(EditorApplication.timeSinceStartup-lastCapture>1.0/15)Repaint();
        }
        void Tick()
        {
            float units=volume?100f/Mathf.Max(volume.centimetersPerUnit,.01f):1;
            left.Submit(view,units);right.Submit(view,units);
            if(surface)SpecsSurface.Submit(floor,Vector3.up);
        }
        void Viewport(HandSimulation active)
        {
            float aspect=view?Mathf.Clamp(view.aspect,.5f,3):1.6f;
            float width=Mathf.Max(298,position.width-43),height=Mathf.Clamp(width/aspect,128,330);
            Rect area=GUILayoutUtility.GetRect(64,height,GUILayout.ExpandWidth(true));
            EditorGUI.DrawRect(area,new Color(.038f,.069f,.145f));
            if(area.width/height>aspect){
                area.x+=(area.width-height*aspect)*.5f;area.width=height*aspect;
            }else{
                area.y+=(height-area.width/aspect)*.5f;area.height=area.width/aspect;
            }
            var ev=Event.current;
            if(Application.isPlaying&&view&&ev.type==EventType.Repaint)
            {
                double now=EditorApplication.timeSinceStartup;
                int h=Mathf.RoundToInt(640/aspect);
                if(!output||output.height!=h)
                {
                    if(output){output.Release();Object.DestroyImmediate(output);}
                    output=new RenderTexture(640,h,24){hideFlags=HideFlags.HideAndDontSave};
                    lastCapture=-1;
                }
                if(now-lastCapture>=1.0/15)
                {
                    lastCapture=now;
                    var old=view.targetTexture;
                    var previous=RenderTexture.active;
                    try{view.targetTexture=output;view.Render();}
                    finally{view.targetTexture=old;RenderTexture.active=previous;}
                }
                GUI.DrawTexture(area,output,ScaleMode.StretchToFill,false);
            }
            else if(!view)
                GUI.Label(area,Application.isPlaying?"Tag a camera MainCamera":"Enter Play Mode to see your camera",EditorStyles.centeredGreyMiniLabel);
            int id=GUIUtility.GetControlID(FocusType.Passive);
            if(area.Contains(ev.mousePosition)&&ev.type==EventType.MouseDown&&ev.button==0)
            {
                GUIUtility.hotControl=id;dragging=true;
            }
            if(dragging&&GUIUtility.hotControl==id&&(ev.type==EventType.MouseDrag||ev.type==EventType.MouseDown))
            {
                active.viewport=new Vector2(Mathf.InverseLerp(area.xMin,area.xMax,ev.mousePosition.x),
                    Mathf.InverseLerp(area.yMax,area.yMin,ev.mousePosition.y));
                active.tracked=true;
                ev.Use();Repaint();
            }
            if(GUIUtility.hotControl==id&&ev.type==EventType.MouseUp)
            {
                GUIUtility.hotControl=0;dragging=false;ev.Use();
            }
            if(ev.type!=EventType.Repaint)return;
            foreach(var item in new[]{left,right})
            {
                if(!item.tracked)continue;
                var pos=new Vector3(area.x+item.viewport.x*area.width,area.yMax-item.viewport.y*area.height);
                Handles.BeginGUI();
                var old=Handles.color;
                Handles.color=item==left?Blue:Mint;
                if(item.pinch>.55f)Handles.DrawSolidDisc(pos,Vector3.forward,5);
                Handles.DrawWireDisc(pos,Vector3.forward,item==active?10:7,2);
                Handles.color=old;
                Handles.EndGUI();
                GUI.Label(new Rect(pos.x+11,pos.y-9,20,20),item==left?"L":"R",EditorStyles.whiteBoldLabel);
            }
        }

        void OnGUI()
        {
            EditorGUILayout.Space(9);
            using(new EditorGUILayout.HorizontalScope()){
                GUILayout.Space(10);
                GUILayout.Label("Hand tracking",EditorStyles.boldLabel);
                GUILayout.FlexibleSpace();
                if(GUILayout.Button("Release both",EditorStyles.miniButton)){
                    left.tracked=right.tracked=false;left.pinch=right.pinch=0;
                    left.Release();right.Release();
                    if(!PlayToLens.Paired&&Application.isPlaying)SpecsInput.Disconnect();
                }
                GUILayout.Space(10);
            }
            scroll=EditorGUILayout.BeginScrollView(scroll);
            using(new EditorGUILayout.VerticalScope(EditorStyles.inspectorDefaultMargins))
            {
                hand=GUILayout.Toolbar(hand,new[]{left.tracked?"Left   •":"Left",right.tracked?"Right   •":"Right"});
                var active=hand==0?left:right;
                EditorGUILayout.Space(6);
                Viewport(active);
                EditorGUILayout.LabelField("Drag to aim. Switch hands to keep the first pose.",EditorStyles.miniLabel);
                EditorGUILayout.Space(6);
                active.tracked=EditorGUILayout.Toggle("Tracked",active.tracked);
                active.direct=GUILayout.Toolbar(active.direct?0:1,new[]{"Fingertip","Ray"})==0;
                using(new EditorGUILayout.HorizontalScope()){
                    using(new EditorGUI.DisabledScope(!active.direct))
                        active.depth=Mathf.Max(.01f,EditorGUILayout.FloatField("Depth",active.depth));
                    using(new EditorGUI.DisabledScope(!view||!Selection.activeTransform))
                        if(GUILayout.Button("Aim at selection",EditorStyles.miniButton)){
                            active.AimAt(view,Selection.activeTransform.position);active.tracked=true;
                        }
                }
                using(new EditorGUILayout.HorizontalScope()){
                    active.pinch=EditorGUILayout.Slider("Pinch",active.pinch,0,1);
                    if(GUILayout.Button(active.pinch>.55f?"Let go":"Hold",GUILayout.Width(65))){
                        active.pinch=active.pinch>.55f?0:1;
                        active.tracked=true;
                    }
                }
                EditorGUILayout.Space(5);
                EditorGUILayout.LabelField("Hand shape",EditorStyles.boldLabel);
                int choice=System.Array.IndexOf(shapes,active.curled);
                int selected=GUILayout.Toolbar(choice,presets);
                if(selected>=0&&selected!=choice){active.curled=shapes[selected];active.tracked=true;}
                active.curled=(Fingers)EditorGUILayout.EnumFlagsField("Curled fingers",active.curled);
                advanced=EditorGUILayout.Foldout(advanced,"Rotation and surface",true);
                if(advanced)
                {
                    active.euler=EditorGUILayout.Vector3Field("Hand rotation",active.euler);
                    bool next=EditorGUILayout.Toggle("Simulate a surface",surface);
                    if(surface&&!next)SpecsSurface.Clear();
                    surface=next;
                    if(surface)floor=EditorGUILayout.Vector3Field("Hit point",floor);
                }
                if(PlayToLens.Paired)
                    EditorGUILayout.HelpBox("A Lens is paired. Each simulated hand supplies input to the same slot as its device counterpart.",MessageType.Info);
                if(!Application.isPlaying)
                {
                    EditorGUILayout.Space(6);
                    if(GUILayout.Button("Enter Play Mode",GUILayout.Height(27)))EditorApplication.EnterPlaymode();
                }
                EditorGUILayout.Space(8);
            }
            EditorGUILayout.EndScrollView();
        }
    }
}
