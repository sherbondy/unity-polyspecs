using System;
using UnityEngine;
#if UNITY_EDITOR
using UnityEditor;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
#endif

// The same behaviours run in a normal macOS player and as standalone
// Lenses. Neither target receives the other target's observations.
public abstract class HallTrial : MonoBehaviour
{
    public int phase,count,checks;
    public int[] phaseChecks=new int[96],phaseValues=new int[96];
    public float[] samples=new float[8192];
    public bool complete;
    [NonSerialized] public string failure;

    protected void Check(bool success){
        if(!success)throw new InvalidOperationException("Check "+checks+" at phase "+phase);
        checks++;
    }
    protected void Add(float value){
        if(float.IsNaN(value)||float.IsInfinity(value))throw new ArithmeticException("Nonfinite measurement "+count);
        samples[count++]=value;
    }
    protected void Add(bool value)=>Add(value?1:0);
    protected void Add(Vector2 value){Add(value.x);Add(value.y);}
    protected void Add(Vector3 value){Add(value.x);Add(value.y);Add(value.z);}
    protected void Add(Vector4 value){Add(value.x);Add(value.y);Add(value.z);Add(value.w);}
    protected void Add(Quaternion value){Add(value.x);Add(value.y);Add(value.z);Add(value.w);}
    protected void Add(Color value){Add(value.r);Add(value.g);Add(value.b);Add(value.a);}
    protected void Mark(){
        phaseValues[phase]=count;phaseChecks[phase++]=checks;
    }
    protected void Finish(){Mark();complete=true;}
    protected void Fail(Exception ex){failure=ex.ToString();Debug.LogError(failure);}
#if UNITY_EDITOR
    static RenderPipelineAsset original;
    static UniversalRenderPipelineAsset temporary;
    public static void RestoreRenderer(){
        if(temporary&&GraphicsSettings.defaultRenderPipeline==temporary)
            GraphicsSettings.defaultRenderPipeline=original;
        temporary=null;
        original=null;
    }

    protected static Material Paint(string path,Color color){
        var paint=new Material(Shader.Find("Universal Render Pipeline/Unlit"));
        paint.SetColor("_BaseColor",color);
        AssetDatabase.CreateAsset(paint,path+".mat");
        return paint;
    }
    protected static Renderer Patch(Transform parent,string label,int layer,Vector3 position,Vector3 size,Material paint){
        var go=GameObject.CreatePrimitive(PrimitiveType.Quad);
        go.transform.SetParent(parent,false);
        go.name=label;go.layer=layer;
        go.transform.localPosition=position;
        go.transform.localScale=size;
        DestroyImmediate(go.GetComponent<Collider>());
        var surface=go.GetComponent<MeshRenderer>();
        surface.shadowCastingMode=ShadowCastingMode.Off;
        surface.receiveShadows=false;
        surface.sharedMaterial=paint;
        return surface;
    }
    protected static UniversalRendererData CreateRenderer(string assets){
        if(!temporary)original=GraphicsSettings.defaultRenderPipeline;
        if(!original||QualitySettings.renderPipeline||!(original is UniversalRenderPipelineAsset))
            throw new InvalidOperationException("Use the dedicated Hall URP profile.");
        var data=ScriptableObject.CreateInstance<UniversalRendererData>();
        AssetDatabase.CreateAsset(data,assets+"/ObjectPass.asset");
        return data;
    }
    protected static void InstallRenderer(string assets,Camera camera,UniversalRendererData data){
        EditorUtility.SetDirty(data);
        if(!temporary){
            temporary=Instantiate((UniversalRenderPipelineAsset)original);
            AssetDatabase.CreateAsset(temporary,assets+"/TemporaryProfile.asset");
        }
        int index;
        using(var obj=new SerializedObject(temporary)){
            var list=obj.FindProperty("m_RendererDataList");
            index=list.arraySize++;
            list.GetArrayElementAtIndex(index).objectReferenceValue=data;
            obj.ApplyModifiedPropertiesWithoutUndo();
        }
        AssetDatabase.SaveAssets();
        GraphicsSettings.defaultRenderPipeline=temporary;
        camera.GetUniversalAdditionalCameraData().SetRenderer(index);
    }
    public virtual void Prepare(string assets,Camera camera){}
#endif
}
