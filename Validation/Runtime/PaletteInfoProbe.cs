using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace PolySpecs.Measurements
{
    public sealed class PaletteInfoProbe : MonoBehaviour
    {
        public List<float> results;
        public int phase;
        void Add(float x)=>results.Add(x);
        void Add(bool flag)=>Add(flag?1:0);
        void Add(Vector4 x){Add(x.x);Add(x.y);Add(x.z);Add(x.w);}
        public void Start()=>Measure();
        public void Measure()
        {
            results=new List<float>();
            var shader=Shader.Find("Universal Render Pipeline/Unlit");
            var mat=new Material(shader);
            Add(mat.enableInstancing);Add(mat.doubleSidedGI);Add((int)mat.globalIlluminationFlags);
            Add(shader.renderQueue);Add(mat.passCount);Add(shader.passCount);
            for(int i=0;i<mat.passCount;i++){
                var name=mat.GetPassName(i);
                Add(name.Length);Add(mat.FindPass(name));Add(mat.GetShaderPassEnabled(name));
            }
            Add(mat.FindPass("unlit"));Add(mat.FindPass("missing"));
            Add(mat.GetTag("RenderPipeline",true)=="UniversalPipeline");
            Add(mat.GetTag("RenderType",false)=="Opaque");
            Add(mat.GetTag("Empty",false,"fallback")=="fallback");
            mat.SetOverrideTag("RenderType","Portrait");
            mat.doubleSidedGI=true;mat.enableInstancing=true;
            mat.SetShaderPassEnabled("ShadowCaster",false);
            mat.globalIlluminationFlags=MaterialGlobalIlluminationFlags.RealtimeEmissive;
            var tex=mat.GetTexturePropertyNames();
            var ids=new List<int>{11};
            mat.GetTexturePropertyNameIDs(ids);
            Add(ids.Count);Add(tex.Length);
            for(int i=0;i<tex.Length;i++)Add(Shader.PropertyToID(tex[i])==ids[i]);
            var n=shader.GetPropertyCount();
            Add(n);
            for(int i=0;i<n;i++){
                string key=shader.GetPropertyName(i);
                Add(key.Length);Add(shader.FindPropertyIndex(key));
                Add(shader.GetPropertyNameId(i)==Shader.PropertyToID(key));
                Add(shader.GetPropertyDescription(i).Length);
                Add((int)shader.GetPropertyFlags(i));
                var kind=shader.GetPropertyType(i);
                Add((int)kind);
                if(kind==ShaderPropertyType.Color||kind==ShaderPropertyType.Vector)
                    Add(shader.GetPropertyDefaultVectorValue(i));
                if(kind==ShaderPropertyType.Range||kind==ShaderPropertyType.Float)
                    Add(shader.GetPropertyDefaultFloatValue(i));
                if(kind==ShaderPropertyType.Range)Add(shader.GetPropertyRangeLimits(i));
                if(kind==ShaderPropertyType.Texture){
                    Add((int)shader.GetPropertyTextureDimension(i));Add(shader.GetPropertyTextureDefaultName(i).Length);
                }
            }
            mat.SetVectorArray("_TestArray",new List<Vector4>{new Vector4(1,2,3,4),Vector4.one});
            mat.SetFloat("_TestExtra",17);
            mat.SetMatrix("_TestMatrix",Matrix4x4.Scale(new Vector3(3,4,5)));
            var copy=new Material(mat);
            var all=new Material(shader);
            all.CopyPropertiesFromMaterial(mat);
            var vars=new List<Vector4>();
            mat.SetVectorArray("_TestArray",new[]{Vector4.zero,Vector4.zero});
            copy.GetVectorArray("_TestArray",vars);
            Add(vars.Count);
            for(int i=0;i<vars.Count;i++)Add(vars[i]);
            Add(copy.GetFloat("_TestExtra"));Add(copy.GetMatrix("_TestMatrix").m11);
            Add(all.GetFloat("_TestExtra"));Add(all.GetMatrix("_TestMatrix").m11);
            all.GetVectorArray("_TestArray",vars);
            Add(vars.Count);
            for(int i=0;i<vars.Count;i++)Add(vars[i]);
            Add(copy.GetTag("RenderType",false)=="Portrait");
            Add(copy.GetShaderPassEnabled("shadowcaster"));
            Add(copy.enableInstancing);Add(copy.doubleSidedGI);Add((int)copy.globalIlluminationFlags);
            copy.SetOverrideTag("RenderType","");
            Add(copy.GetTag("RenderType",false)=="Opaque");
            Add(mat.GetTag("RenderType",false)=="Portrait");
            if(Application.isPlaying){Destroy(all);Destroy(copy);Destroy(mat);}
            else{DestroyImmediate(all);DestroyImmediate(copy);DestroyImmediate(mat);}
            phase=1;
        }
    }
}
