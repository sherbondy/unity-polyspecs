using System;
using UnityEngine;
#if UNITY_EDITOR
using UnityEditor;
#endif

// Built-in pipeline camera. Read the actual target, never a modeled color.
public sealed class AfterglowTrial : HallTrial
{
    public Camera sensor;
    public GameObject evening,underwater;
    public Transform probe;
    RenderTexture output;
    Texture2D image;
    int frames;

#if UNITY_EDITOR
    // The package only needs to be installed for this scene.
    static Type Post(string name)=>Type.GetType("UnityEngine.Rendering.PostProcessing."+name+", Unity.Postprocessing.Runtime",true);
    static void Assign(object obj,string field,object value){
        obj.GetType().GetField(field).SetValue(obj,value);
    }
    static void Apply(object effect,string key,object value){
        var slot=effect.GetType().GetField(key).GetValue(effect);
        Assign(slot,"overrideState",true);
        Assign(slot,"value",value);
    }
    static GameObject LightZone(string path,string label,Color tone,bool global,int layer){
        var go=new GameObject(label);
        go.layer=layer;
        if(!global){
            var box=go.AddComponent<BoxCollider>();
            box.isTrigger=true;
            box.size=new Vector3(2,4,6);
        }
        var profile=ScriptableObject.CreateInstance(Post("PostProcessProfile"));
        AssetDatabase.CreateAsset(profile,path+"/"+label+".asset");
        var veil=(ScriptableObject)profile.GetType().GetMethod("AddSettings",new[]{typeof(Type)})
            .Invoke(profile,new object[]{Post("Vignette")});
        Apply(veil,"enabled",true);
        Apply(veil,"color",tone);
        Apply(veil,"intensity",1f);
        Apply(veil,"smoothness",.5f);
        Apply(veil,"roundness",1f);
        Apply(veil,"rounded",true);
        AssetDatabase.AddObjectToAsset(veil,profile);
        EditorUtility.SetDirty(profile);
        EditorUtility.SetDirty(veil);
        var zone=go.AddComponent(Post("PostProcessVolume"));
        Assign(zone,"isGlobal",global);
        Assign(zone,"priority",global?1f:2f);
        Assign(zone,"blendDistance",.5f);
        Assign(zone,"sharedProfile",profile);
        return go;
    }
    public override void Prepare(string assets,Camera camera){
        sensor=new GameObject("Receiver").AddComponent<Camera>();
        sensor.enabled=false;
        sensor.clearFlags=CameraClearFlags.SolidColor;
        sensor.backgroundColor=Color.white;
        sensor.cullingMask=0;
        sensor.allowMSAA=false;
        sensor.allowHDR=false;
        sensor.gameObject.SetActive(false);
        probe=new GameObject("Probe").transform;
        probe.position=new Vector3(4,0,0);
        var layer=sensor.gameObject.AddComponent(Post("PostProcessLayer"));
        var resources=AssetDatabase.LoadAssetAtPath<UnityEngine.Object>("Packages/com.unity.postprocessing/PostProcessing/PostProcessResources.asset");
        if(!resources)throw new InvalidOperationException("Install the Unity post-processing package.");
        layer.GetType().GetMethod("Init",new[]{Post("PostProcessResources")}).Invoke(layer,new object[]{resources});
        Assign(layer,"volumeLayer",(LayerMask)(1<<10));
        Assign(layer,"volumeTrigger",probe);
        sensor.gameObject.SetActive(true);
        evening=LightZone(assets,"Sunset",Color.red,true,10);
        underwater=LightZone(assets,"Lake",Color.blue,false,10);
        LightZone(assets,"Excluded",Color.green,false,11);
        AssetDatabase.SaveAssets();
    }
#endif
    void Start(){
        try{
            output=new RenderTexture(128,128,24,RenderTextureFormat.ARGB32);
            output.Create();
            sensor.targetTexture=output;
            image=new Texture2D(128,128,TextureFormat.RGBA32,false,true);
        }catch(Exception ex){Fail(ex);}
    }
    void Pixel(int x,int y,Color expected){
        var c=image.GetPixel(x,y);
        Add(c);
        Check(Mathf.Abs(expected.r-c.r)<.03f);
        Check(Mathf.Abs(expected.g-c.g)<.03f);
        Check(Mathf.Abs(expected.b-c.b)<.03f);
        Check(c.a>.98f);
    }
    void Update(){
        if(complete||failure!=null||++frames<9)return;
        try{
            frames=0;
            var last=RenderTexture.active;
            sensor.Render();
            RenderTexture.active=output;
            image.ReadPixels(new Rect(0,0,128,128),0,0,false);
            RenderTexture.active=last;
            Color edge=phase==0||phase==3||phase==5?Color.red:phase==2||phase==4?Color.blue:Color.white;
            Pixel(64,64,Color.white);
            Pixel(2,2,edge);Pixel(125,2,edge);Pixel(2,125,edge);Pixel(125,125,edge);
            Pixel(64,7,edge);Pixel(64,120,edge);Pixel(7,64,edge);Pixel(120,64,edge);
            if(phase==0)evening.SetActive(false);
            else if(phase==1)probe.position=Vector3.zero;
            else if(phase==2){evening.SetActive(true);underwater.SetActive(false);}
            else if(phase==3)underwater.SetActive(true);
            else if(phase==4)probe.position=new Vector3(0,0,6);
            else{Finish();return;}
            Mark();
        }catch(Exception ex){Fail(ex);}
    }
}
