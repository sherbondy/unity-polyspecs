using System;
using System.Collections.Generic;
using System.IO;
using System.Text.RegularExpressions;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

namespace PolySpecs.Editor
{
    internal sealed partial class AssetCompiler
    {
        readonly Dictionary<Shader,bool> forwardSurfaces=new Dictionary<Shader,bool>();
        readonly HashSet<Shader> reportedSurfaces=new HashSet<Shader>();

        // Match material data flow, not a product, package or shader name.
        // No shader source, include path or user expression reaches the Lens.
        // Other passes (shadow caster, depth, etc.) use the scene renderer.
        internal bool ForwardSurface(Shader shader)
        {
            if(!shader)return false;
            if(forwardSurfaces.TryGetValue(shader,out bool result))return result;
            forwardSurfaces[shader]=false;
            string path=AssetDatabase.GetAssetPath(shader);
            if(!path.EndsWith(".shader",StringComparison.OrdinalIgnoreCase))return false;
            int Slot(string name)=>shader.FindPropertyIndex(name);
            string texture=Slot("_BaseMap")>=0?"_BaseMap":"_MainTex";
            string color=Slot("_BaseColor")>=0?"_BaseColor":"_Color";
            string gloss=Slot("_Smoothness")>=0?"_Smoothness":"_Glossiness";
            bool Kind(string name,ShaderPropertyType type)=>Slot(name)>=0&&shader.GetPropertyType(Slot(name))==type;
            bool Scalar(string name)=>Kind(name,ShaderPropertyType.Float)||Kind(name,ShaderPropertyType.Range);
            if(!Kind(color,ShaderPropertyType.Color)||!Kind(texture,ShaderPropertyType.Texture)||
                shader.GetPropertyTextureDimension(Slot(texture))!=TextureDimension.Tex2D||
                !Scalar("_Metallic")||!Scalar(gloss))return false;
            try{
                path=FileUtil.GetPhysicalPath(path);
                if(!File.Exists(path)||new FileInfo(path).Length>512*1024)return false;
                result=UniversalSurface.Read(File.ReadAllText(path),texture,color,gloss);
                if(result)forwardSurfaces[shader]=true;
                return result;
            }catch(Exception e) when(e is IOException or UnauthorizedAccessException or RegexMatchTimeoutException){
                return false;
            }
        }

        internal void ForwardNames(JObject doc)
        {
            var names=new JObject();
            foreach(var pair in forwardSurfaces)if(pair.Value)names[pair.Key.name]=true;
            if(names.HasValues)doc["forwardShaders"]=names;
        }
    }

    // Straight-line vertex and fragment programs with conventional URP
    // SurfaceData inputs. Reject control flow, alternate outputs, texture
    // layers, displacement, clipping, macros and unsupported render states.
    internal static class UniversalSurface
    {
        static readonly TimeSpan Timeout=TimeSpan.FromMilliseconds(75);
        const string Word=@"[A-Za-z_][A-Za-z0-9_]*";
        static Match Match(string text,string pattern)=>Regex.Match(text,pattern,RegexOptions.CultureInvariant,Timeout);
        static bool Has(string text,string pattern)=>Match(text,pattern).Success;
        static string Compact(string text)=>Regex.Replace(text,@"\s+","",RegexOptions.CultureInvariant,Timeout);

        internal static bool Read(string source,string map,string tint,string smooth)
        {
            if(string.IsNullOrWhiteSpace(source)||source.Length>512*1024)return false;
            // Consume comments before inspecting tags, declarations or keywords.
            var clean=new System.Text.StringBuilder(source.Length);
            for(int i=0;i<source.Length;i++){
                char c=source[i];
                if(c=='/'&&i+1<source.Length){
                    if(source[i+1]=='/'){
                        while(i+1<source.Length&&source[i+1]!='\n')i++;
                        continue;
                    }
                    if(source[i+1]=='*'){
                        int end=source.IndexOf("*/",i+2,StringComparison.Ordinal);
                        if(end<0)return false;
                        i=end+1;
                        clean.Append(' ');
                        continue;
                    }
                }
                clean.Append(c);
            }
            string text=clean.ToString();
            if(!Has(text,@"""RenderPipeline""\s*=\s*""UniversalPipeline""")||
                Has(text,@"\b(HLSLINCLUDE|CGINCLUDE|GrabPass|UsePass|Stencil)\b")||
                Has(text,@"""RenderType""\s*=\s*""(?:Transparent|TransparentCutout)"""))return false;
            var light=Regex.Matches(text,@"""LightMode""\s*=\s*""UniversalForward(?:Only)?""",RegexOptions.CultureInvariant,Timeout);
            if(light.Count!=1)return false;
            int start=text.IndexOf("HLSLPROGRAM",light[0].Index,StringComparison.Ordinal);
            if(start<0)return false;
            string state=text.Substring(0,start);
            if(Has(state,@"\b(?:Blend|ColorMask|Offset|AlphaToMask|ZTest)\b|\bCull\s+(?:Front|Off)|\bZWrite\s+Off"))return false;
            int stop=text.IndexOf("ENDHLSL",start,StringComparison.Ordinal);
            if(stop<=start||stop-start>65536)return false;
            string program=text.Substring(start,stop-start);
            if(Has(program,@"#\s*pragma\s+(?:geometry|hull|domain|surface)\b|#\s*(?!pragma\b|include\b)\w|\b(?:discard|if|switch|while|for|goto)\b|\bclip\s*\("))return false;
            foreach(Match include in Regex.Matches(program,@"#\s*include\s*([^\r\n]+)",RegexOptions.CultureInvariant,Timeout)){
                if(!Has(include.Groups[1].Value.Trim(),@"^""Packages/com\.unity\.render-pipelines\.universal/ShaderLibrary/(?:Core|Lighting|SurfaceData|Input|Shadows)\.hlsl""$"))
                    return false;
            }
            bool Entry(string stage,out string arg,out string[] lines){
                arg=null;lines=null;
                var entry=Match(program,@"#\s*pragma\s+"+stage+@"\s+("+Word+@")\b");
                if(!entry.Success)return false;
                var method=Match(program,@"\b"+entry.Groups[1].Value+@"\s*\(\s*(?:in\s+)?"+Word+@"\s+("+Word+@")\s*\)\s*(?::\s*SV_Target0?\s*)?\{([^{}]*)\}");
                if(!method.Success)return false;
                arg=method.Groups[1].Value;
                lines=method.Groups[2].Value.Split(new[]{';'},StringSplitOptions.RemoveEmptyEntries);
                return lines.Length<=64;
            }
            if(!Entry("vertex",out string input,out var vertex)||!Entry("fragment",out string varying,out var fragment))return false;

            // Only object-space positions, normals and the first UV set are
            // consumed by the standard forward path.
            string Field(string semantic){
                var field=Match(program,@"\b(?:half|float)[234]\s+("+Word+@")\s*:\s*"+semantic+@"\b");
                return field.Success?input+"."+field.Groups[1].Value:null;
            }
            string position=Field("POSITION"),normal=Field("NORMAL"),uv=Field("TEXCOORD0");
            if(position==null||normal==null||uv==null)return false;
            var vertexResult=Match(string.Join(";",vertex),@"\breturn\s+("+Word+@")\s*;?\s*$");
            if(!vertexResult.Success)return false;
            string output=vertexResult.Groups[1].Value;
            string clip=null,world=null,norm=null,texcoord=null,fog=null,positions=null;
            var assigned=new HashSet<string>();
            foreach(string line in vertex){
                string statement=line.Trim();
                if(statement.Length==0||Has(statement,@"^return\s+"+output+"$"))continue;
                if(Has(statement,"^"+Word+@"\s+"+output+@"(?:\s*=\s*\("+Word+@"\)\s*0)?$"))continue;
                string[] parts=statement.Split('=');
                if(parts.Length!=2)return false;
                string left=parts[0].Trim(),right=Compact(parts[1]);
                if(!assigned.Add(left))return false;
                var inputs=Match(left,@"^VertexPositionInputs\s+("+Word+@")$");
                bool Takes(string name)=>right==name+"("+position+")"||right==name+"("+position+".xyz)";
                if(inputs.Success&&Takes("GetVertexPositionInputs")){positions=inputs.Groups[1].Value;continue;}
                if(!left.StartsWith(output+".",StringComparison.Ordinal))return false;
                string dest=left.Substring(output.Length+1);
                if(!Has(dest,"^"+Word+"$"))return false;
                if(Takes("TransformObjectToHClip")||positions!=null&&right==positions+".positionCS")clip=dest;
                else if(Takes("TransformObjectToWorld")||positions!=null&&right==positions+".positionWS")world=dest;
                else if(right=="TransformObjectToWorldNormal("+normal+")")norm=dest;
                else if(right=="TRANSFORM_TEX("+uv+","+map+")"||right==uv+"*"+map+"_ST.xy+"+map+"_ST.zw")texcoord=dest;
                else if((clip!=null&&right=="ComputeFogFactor("+output+"."+clip+".z)")||
                    (positions!=null&&right=="ComputeFogFactor("+positions+".positionCS.z)"))fog=dest;
                else return false;
            }
            if(clip==null||world==null||norm==null||texcoord==null)return false;
            string sourceUV=varying+"."+texcoord;
            string sample="SAMPLE_TEXTURE2D("+map+",sampler"+map+","+sourceUV+")";
            string baseColor=null,surface=null,lighting=null,result=null;
            bool albedo=false,metal=false,gloss=false,occlusion=false,lit=false,returned=false;
            bool normalWS=false,positionWS=false,view=false;
            assigned.Clear();
            foreach(string raw in fragment){
                string line=raw.Trim();
                if(line.Length==0)continue;
                if(returned)return false;
                string pbr="UniversalFragmentPBR("+lighting+","+surface+")";
                if(Has(line,@"^return\s+")){
                    string value=Compact(line.Substring(6));
                    if(lit&&value==result||!lit&&surface!=null&&lighting!=null&&value==pbr)lit=returned=true;
                    else return false;
                    continue;
                }
                var data=Match(line,@"^(SurfaceData|InputData)\s+("+Word+@")(?:\s*=\s*\(\1\)\s*0)?$");
                if(data.Success){
                    if(data.Groups[1].Value=="SurfaceData"){
                        if(surface!=null)return false;
                        surface=data.Groups[2].Value;
                    }else{
                        if(lighting!=null)return false;
                        lighting=data.Groups[2].Value;
                    }
                    continue;
                }
                string[] parts=line.Split('=');
                if(parts.Length!=2)return false;
                string left=parts[0].Trim(),right=Compact(parts[1]);
                if(!assigned.Add(left))return false;
                var color=Match(left,@"^(?:half|float)4\s+("+Word+@")$");
                if(color.Success){
                    if(right==sample+"*"+tint||right==tint+"*"+sample)baseColor=color.Groups[1].Value;
                    else if(surface!=null&&lighting!=null&&right==pbr&&!lit){lit=true;result=color.Groups[1].Value;}
                    else return false;
                    continue;
                }
                if(lit){
                    if(fog!=null&&left==result+".rgb"&&right=="MixFog("+result+".rgb,"+varying+"."+fog+")")continue;
                    return false;
                }
                if(lighting!=null&&left.StartsWith(lighting+".",StringComparison.Ordinal)){
                    string ws=varying+"."+world,ns=varying+"."+norm;
                    if(left==lighting+".positionWS"&&right==ws)positionWS=true;
                    else if(left==lighting+".normalWS"&&(right=="normalize("+ns+")"||right=="NormalizeNormalPerPixel("+ns+")"))normalWS=true;
                    else if(left==lighting+".viewDirectionWS"&&right=="GetWorldSpaceNormalizeViewDir("+ws+")")view=true;
                    else if(left==lighting+".shadowCoord"&&right=="TransformWorldToShadowCoord("+ws+")")continue;
                    else if(fog!=null&&left==lighting+".fogCoord"&&right==varying+"."+fog)continue;
                    else return false;
                    continue;
                }
                if(surface==null||!left.StartsWith(surface+".",StringComparison.Ordinal))return false;
                if(left==surface+".albedo"&&(baseColor!=null&&right==baseColor+".rgb"||
                    right==sample+".rgb*"+tint+".rgb"||right==tint+".rgb*"+sample+".rgb"))albedo=true;
                else if(left==surface+".metallic"&&right=="_Metallic")metal=true;
                else if(left==surface+".smoothness"&&right==smooth)gloss=true;
                else if(left==surface+".occlusion"&&Has(right,@"^1(?:\.0*)?[hf]?$"))occlusion=true;
                else if(left==surface+".alpha"&&(baseColor!=null&&right==baseColor+".a"||Has(right,@"^1(?:\.0*)?[hf]?$")))continue;
                else if((left==surface+".emission"||left==surface+".specular")&&Has(right,@"^0(?:\.0*)?[hf]?$"))continue;
                else return false;
            }
            return albedo&&metal&&gloss&&occlusion&&normalWS&&positionWS&&view&&lit&&returned;
        }
    }
}
