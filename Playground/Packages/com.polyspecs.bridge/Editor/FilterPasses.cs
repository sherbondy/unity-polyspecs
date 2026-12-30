using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;
using UIE=UnityEngine.UIElements;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        internal readonly List<PanelShader.FilterKernel> filterPrograms=new List<PanelShader.FilterKernel>();

#if UNITY_6000_7_OR_NEWER
        readonly Dictionary<(Shader,int),int> filterSlots=new Dictionary<(Shader,int),int>();

        // One graph per shader and pass, one set of defaults per material.
        // Parameter names stay data. Only compiler-assigned slot numbers
        // enter the generated Lens graph or script input names.
        int RegisterFilterProgram(Shader shader,int index)
        {
            if(filterSlots.TryGetValue((shader,index),out int slot))return slot;
            // Each generated Code Node graph and its material reserve five
            // consecutive IDs in the range [9550,9999].
            if(filterPrograms.Count>=90)throw new NotSupportedException("More than 90 distinct UI filter programs.");
            var file=FileUtil.GetPhysicalPath(AssetDatabase.GetAssetPath(shader));
            if(!file.EndsWith(".shader",StringComparison.OrdinalIgnoreCase)||!File.Exists(file)||
                new FileInfo(file).Length>262144)throw new NotSupportedException("Expected a UI filter .shader file up to 256 KiB.");
            var kernel=PanelShader.ReadFilter(File.ReadAllText(file),index);
            slot=filterPrograms.Count;
            filterSlots.Add((shader,index),slot);
            filterPrograms.Add(kernel);
            return slot;
        }

        static bool NeedsFilterMargin(UIE.PostProcessingMargins m)=>
            m.left!=0||m.top!=0||m.right!=0||m.bottom!=0;

        static void ValidateFilterPass(UIE.PostProcessingPass pass)
        {
            if(!pass.material||!pass.material.shader)throw new NotSupportedException("Missing UI filter material or shader.");
            if(pass.applySettingsCallback!=null||pass.computeRequiredReadMarginsCallback!=null||
                pass.computeRequiredWriteMarginsCallback!=null||pass.writeParametersCallback!=null)
                throw new NotSupportedException("UI filter delegates cannot be baked into a material.");
            const BindingFlags flags=BindingFlags.Instance|BindingFlags.NonPublic|BindingFlags.Public;
            object Field(string name)=>typeof(UIE.PostProcessingPass).GetField(name,flags)?.GetValue(pass);
            if(NeedsFilterMargin(pass.writeMargins)||Field("m_ReadMargins") is UIE.PostProcessingMargins read&&NeedsFilterMargin(read))
                throw new NotSupportedException("Custom UI filter passes with nonzero read or write margins require an expanded surface.");
            if(Field("m_OutputTextureName") is string output&&output.Length!=0||
                Field("m_RequiredInputTextureName") is string input&&input.Length!=0)
                throw new NotSupportedException("Custom UI filter passes must read the preceding pass and write to the next.");
        }

        void CaptureFilterPrograms(UIE.FilterFunctionDefinition definition,string path)
        {
            var parameters=definition.parameters??Array.Empty<UIE.FilterParameterDeclaration>();
            if(parameters.Length>4)throw new NotSupportedException("UI filter has more than four parameters.");
            foreach(var pass in definition.passes??Array.Empty<UIE.PostProcessingPass>()){
                ValidateFilterPass(pass);
                Material m=pass.material;
                int index=pass.passIndex;
                int slot=RegisterFilterProgram(m.shader,index);
                var inputs=filterPrograms[slot].inputs;
                var bound=new HashSet<string>(StringComparer.Ordinal);
                // FilterHelper.WriteDefaultParameters uses the binding's
                // position, even when its serialized index differs. A
                // mismatched property kind leaves a material default intact.
                var bindings=pass.parameterBindings??Array.Empty<UIE.ParameterBinding>();
                for(int i=0;i<Math.Min(bindings.Length,parameters.Length);i++){
                    var binding=bindings[i];
                    if(string.IsNullOrEmpty(binding.name))throw new NotSupportedException("Missing UI filter property name.");
                    var field=inputs.Find(v=>v.name==binding.name);
                    if(field.name==null)throw new NotSupportedException("UI filter has no input "+binding.name+".");
                    bool color=parameters[i].interpolationDefaultValue.type==UIE.FilterParameterType.Color;
                    if(color?field.width==4:field.width==1)bound.Add(binding.name);
                }
                assets.panelMaterials.Add(m);
                int id=(int)assets.Surface(m,path)["materialId"];
                var table=(JObject)(data["panelKernels"]??(data["panelKernels"]=new JObject()));
                var passes=(JObject)(table[id.ToString()]??(table[id.ToString()]=new JObject()));
                var fields=new JArray();
                foreach(var (name,width) in inputs){
                    var fallback=new JArray(0f,0f,0f,0f);
                    if(m.HasProperty(name)){
                        int property=m.shader.FindPropertyIndex(name);
                        var type=m.shader.GetPropertyType(property);
                        if(type==UnityEngine.Rendering.ShaderPropertyType.Vector){
                            var v=m.GetVector(name);
                            fallback=new JArray(v.x,v.y,v.z,v.w);
                        }else if(type==UnityEngine.Rendering.ShaderPropertyType.Color)fallback=V(m.GetColor(name));
                        else if(type==UnityEngine.Rendering.ShaderPropertyType.Float||
                            type==UnityEngine.Rendering.ShaderPropertyType.Range)fallback[0]=m.GetFloat(name);
                        else throw new NotSupportedException("Unsupported UI filter property "+name+".");
                    }else if(!bound.Contains(name))throw new NotSupportedException("No value or binding for UI filter input "+name+".");
                    foreach(float value in fallback)if(!float.IsFinite(value))throw new NotSupportedException("Non-finite UI filter input "+name+".");
                    fields.Add(new JArray(name,width,fallback));
                }
                passes[index.ToString()]=new JArray(slot,fields);
            }
        }
#endif
    }
}
