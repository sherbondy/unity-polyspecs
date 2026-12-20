#if UNITY_STANDALONE_OSX && !UNITY_EDITOR && POLYSPECS_TEST_PLAYER
using System;
using System.IO;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.SceneManagement;
using UnityEngine.Rendering;

namespace PolySpecs.Measurements.Characters
{
    [DefaultExecutionOrder(-31000)]
    public sealed class ActionReplay : MonoBehaviour
    {
        Keyboard keyboard;
        public int frame;
        void Awake(){
            keyboard=InputSystem.AddDevice<Keyboard>();
            InputSystem.AddDevice<Mouse>();
            InputSystem.settings.updateMode=InputSettings.UpdateMode.ProcessEventsManually;
        }
        void Update(){
            frame++;
            var key=frame>=9&&frame<29?Key.D:frame==30?Key.E:frame==90||frame==120?Key.P:Key.None;
            InputSystem.QueueStateEvent(keyboard,key==Key.None?new KeyboardState():new KeyboardState(key));
            InputSystem.Update();
        }
    }
    [DefaultExecutionOrder(31000)]
    public sealed class CharacterCapture : MonoBehaviour
    {
        [Serializable] public sealed class Snapshot{
            public int frame,state,destination,vertices,draws,cameras;
            public bool visible;
            public string main;
            public float scale,speed,progress;
            public float[] player,hand,renderer,tool;
            public string map,playerNumber,deviceName;
            public float[] badge,tint;
        }
        [Serializable] public sealed class Report{
            public string scene,unity;
            public int publicBones,children;
            public bool optimized;
            public double[] clock;
            public List<Snapshot> rows=new List<Snapshot>();
        }
        ActionReplay driver;
        PlayerInput input;
        Animator controller;
        SkinnedMeshRenderer skin;
        Transform hand,tool;
        TMPro.TMP_Text playerNumber,deviceName;
        UnityEngine.UI.Image badge;
        static float[] Channels(Color c)=>new[]{c.r,c.g,c.b,c.a};
        BinaryWriter output;
        string directory;
        Mesh mesh;
        Report report=new Report();
        static float[] Pose(Transform t){
            var p=t.position;
            var q=t.rotation;
            return new[]{p.x,p.y,p.z,q.x,q.y,q.z,q.w};
        }
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.BeforeSceneLoad)]
        static void Install(){
            if(!Environment.GetCommandLineArgs().Contains("-polyMeasureCharacter"))return;
            Application.runInBackground=true;
            Time.captureFramerate=30;
            var root=new GameObject("Measure");
            DontDestroyOnLoad(root);
            var observer=root.AddComponent<CharacterCapture>();
            observer.driver=root.AddComponent<ActionReplay>();
        }
        int draws;
        RenderTexture target;
        void RenderGame(int frame){
            var camera=Camera.main;
            if(!camera)throw new InvalidOperationException("Game camera is disabled");
            if(!target)target=new RenderTexture(800,450,24,RenderTextureFormat.ARGB32);
            var request=new RenderPipeline.StandardRequest{destination=target};
            if(!RenderPipeline.SupportsRenderRequest(camera,request))throw new InvalidOperationException("Unsupported camera request");
            RenderPipeline.SubmitRenderRequest(camera,request);
            if(frame!=16&&frame!=36&&frame!=94&&frame!=132)return;
            var previous=RenderTexture.active;
            var image=new Texture2D(target.width,target.height,TextureFormat.RGB24,false);
            try{
                RenderTexture.active=target;
                image.ReadPixels(new Rect(0,0,target.width,target.height),0,0);
                image.Apply(false);
                File.WriteAllBytes(Path.Combine(directory,"Frame"+frame+".png"),image.EncodeToPNG());
            }finally{
                RenderTexture.active=previous;
                Destroy(image);
            }
        }
        void EndCamera(ScriptableRenderContext _,Camera camera)=>draws++;
        void Start(){
            RenderPipelineManager.endCameraRendering+=EndCamera;
            var args=Environment.GetCommandLineArgs();
            directory=Path.GetFullPath(args[Array.IndexOf(args,"-polyMeasureCharacter")+1]);
            output=new BinaryWriter(new FileStream(Path.Combine(directory,"pose.bin"),FileMode.CreateNew,FileAccess.Write));
            report.scene=SceneManager.GetActiveScene().name;
            report.unity=Application.unityVersion;
            report.clock=new[]{Time.timeAsDouble,Time.unscaledTimeAsDouble,Time.fixedTimeAsDouble,
                Time.fixedUnscaledTimeAsDouble,Time.deltaTime,Time.unscaledDeltaTime,Time.frameCount};
            input=FindObjectsByType<PlayerInput>(FindObjectsInactive.Exclude).Single();
            controller=input.GetComponentsInChildren<Animator>().Single(a=>a.runtimeAnimatorController);
            skin=controller.GetComponentsInChildren<SkinnedMeshRenderer>().Single(s=>s.enabled);
            hand=controller.transform.Find("RightHand");
            tool=hand.GetChild(0);
            var panel=input.transform.Find("Anchor_Canvas/UI_Canvas_World_PlayerDisplay");
            badge=panel.Find("Icon_Index_Circle").GetComponent<UnityEngine.UI.Image>();
            playerNumber=badge.transform.Find("Text_PlayerID").GetComponent<TMPro.TMP_Text>();
            deviceName=panel.Find("Text_DeviceName").GetComponent<TMPro.TMP_Text>();
            mesh=new Mesh();
            report.optimized=!controller.hasTransformHierarchy;
            report.publicBones=skin.bones.Length;
            report.children=controller.transform.childCount;
            if(args.Contains("-polyAlwaysAnimate"))controller.cullingMode=AnimatorCullingMode.AlwaysAnimate;
            if(!Application.isBatchMode)StartCoroutine(Pictures());
        }
        System.Collections.IEnumerator Pictures(){
            while(driver.frame<144){
                yield return new WaitForEndOfFrame();
                int t=driver.frame;
                if(t!=16&&t!=36&&t!=94&&t!=132)continue;
                var shot=ScreenCapture.CaptureScreenshotAsTexture();
                File.WriteAllBytes(Path.Combine(directory,"Frame"+t+".png"),shot.EncodeToPNG());
                Destroy(shot);
            }
        }
        void LateUpdate(){
            try{
                int frame=driver.frame;
                if(Application.isBatchMode)RenderGame(frame);
                var current=controller.GetCurrentAnimatorStateInfo(0);
                var row=new Snapshot{frame=frame,draws=draws,cameras=Camera.allCamerasCount,visible=skin.isVisible,main=Camera.main?Camera.main.name:"",state=current.shortNameHash,progress=current.normalizedTime,
                    destination=controller.GetNextAnimatorStateInfo(0).shortNameHash,
                    scale=Time.timeScale,speed=controller.GetFloat("Movement"),player=Pose(input.transform),
                    playerNumber=playerNumber.text,deviceName=deviceName.text,badge=Channels(badge.color),
                    tint=Channels(skin.sharedMaterial.GetColor("_Clothing_Tint")),
                    renderer=Pose(skin.transform),hand=Pose(hand),tool=Pose(tool),map=input.currentActionMap.name};
                if(frame==1||frame%6==0){
                    skin.BakeMesh(mesh,false);
                    row.vertices=mesh.vertexCount;
                    output.Write(row.vertices);
                    foreach(var v in mesh.vertices){
                        var p=skin.transform.TransformPoint(v);
                        output.Write(p.x);output.Write(p.y);output.Write(p.z);
                    }
                }
                report.rows.Add(row);
                if(frame==144){
                    output.Close();output=null;
                    File.WriteAllText(Path.Combine(directory,"reference.json"),JsonUtility.ToJson(report));
                    Debug.Log("Character comparison complete");
                    enabled=false;
                    Application.Quit(0);
                }
            }catch(Exception e){
                output?.Close();output=null;
                Debug.LogException(e);enabled=false;Application.Quit(3);
            }
        }
    }
}
#endif
