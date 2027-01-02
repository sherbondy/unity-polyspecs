using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        int inFeature;
        readonly Dictionary<Material,(JObject surface,string path)> standalonePasses=
            new Dictionary<Material,(JObject surface,string path)>();
        readonly HashSet<Material> checkedBlits=new HashSet<Material>();

        // Export measured coefficients only. Try the inexpensive affine
        // path first, then test a quadratic and a fixed 3x3 neighborhood.
        void CheckBlit(Material mat,JObject surface,string path)
        {
            if(!mat||!mat.shader||drawPrograms.ContainsKey(mat.shader)||!checkedBlits.Add(mat)||surface["copyPass"]!=null)return;
            // Built-in shaders have no project source to inspect. A solid
            // fill and an unlit texture sample have exact live responses.
            string source=AssetDatabase.GetAssetPath(mat.shader);
            if((mat.shader.name=="Unlit/Color"||mat.shader.name=="Unlit/Texture")&&
                (string.IsNullOrEmpty(source)||source=="Resources/unity_builtin_extra")){
                data["unlitBlits"]??=new JObject();
                data["unlitBlits"][surface["materialId"].ToString()]=mat.shader.name;
                data["linearPasses"]=QualitySettings.activeColorSpace==ColorSpace.Linear;
                return;
            }
            if(!source.EndsWith(".shader",StringComparison.OrdinalIgnoreCase))return;
            source=FileUtil.GetPhysicalPath(source);
            if(!File.Exists(source))return;
            var file=new FileInfo(source);
            if(file.Length>1024*1024)return;
            string body=File.ReadAllText(source);
            try{
                if(RegisterAttachments(mat.shader,body)){BindParameters(mat,surface,path);return;}
            }catch(Exception ex){
                report.Error("PS194",path,"Cannot map the attachment pass "+mat.name+". "+ex.Message);
                return;
            }
            var inputSlot=SampleInput(body);
            if(inputSlot==null)return;
            try{
                if(mat.passCount>1||inputSlot=="_MainTex"&&body.Contains("_MainTex_TexelSize")){
                    BindFilter(mat,surface,path,body);
                    return;
                }
                if(mat.passCount!=1||!mat.shader.isSupported)
                    throw new NotSupportedException("The material must have one supported pass.");
                foreach(var word in new[]{"_Time","_SinTime","_CosTime","_ScreenParams","_CameraDepthTexture","_CameraOpaqueTexture","_CameraNormalsTexture","discard","clip(","_WorldSpaceCameraPos","_ScreenSize","unity_DeltaTime","_ProjectionParams","_ZBufferParams"})
                    if(body.Contains(word))throw new NotSupportedException("The shader uses "+word+".");
                for(int property=0;property<mat.shader.GetPropertyCount();property++){
                    if(mat.shader.GetPropertyType(property)!=ShaderPropertyType.Texture)continue;
                    var input=mat.shader.GetPropertyName(property);
                    if(input!=inputSlot&&mat.GetTexture(input))
                        throw new NotSupportedException("Remove the extra texture input "+input+".");
                }
                if(!SystemInfo.SupportsRenderTextureFormat(RenderTextureFormat.ARGBFloat)||
                    !SystemInfo.SupportsTextureFormat(TextureFormat.RGBAFloat))
                    throw new NotSupportedException("Run export on a graphics device with floating-point texture support.");
                if(checkedBlits.Count>64)throw new NotSupportedException("Use up to 64 renderer feature materials.");
                var transform=ProbeBlit(mat,inputSlot);
                var range=PassRange(mat,transform,inputSlot);
                int size=Math.Max(transform.Length,(range?["low"] as JArray)?.Count??0);
                if(size>20)data["colorWidth"]=Math.Max((int?)data["colorWidth"]??0,size);
                int id=(int)surface["materialId"];
                data["colorPasses"]??=new JObject();
                data["colorPasses"][id.ToString()]=new JArray(transform);
                data["linearPasses"]=QualitySettings.activeColorSpace==ColorSpace.Linear;
                if(range!=null){
                    data["colorRanges"]??=new JObject();
                    data["colorRanges"][id.ToString()]=range;
                }
                assets.panelMaterials.Add(mat);
                string change=range!=null?" Animate "+range["name"]+" within its Range. Rebuild for other changes.":" Rebuild after editing the material.";
                string kind=size==92?"a 3x3 color filter":size==60?"a quadratic color transform":"a color transform";
                report.Warn("PS193",path,"Captured "+mat.name+" as "+kind+"."+change+" Check transparency and gradients in Preview.");
            }catch(Exception ex){
                report.Error("PS194",path,"Cannot map the full-screen pass "+mat.name+". "+ex.Message);
            }
        }

        // Full Screen Pass supplies a material and a specific shader pass.
        JObject ColorFeature(ScriptableObject feature,string path)
        {
            var material=ReadMember<Material>(feature,"passMaterial",null);
            int pass=ReadMember(feature,"passIndex",0);
            if(!material||pass<0||pass>=material.passCount)return null;
            if(!material.shader||!material.shader.isSupported)
                throw new NotSupportedException("Use a supported full-screen shader.");
            int inputs=Convert.ToInt32(PropertyOrField(feature,"requirements")??0);
            if((inputs&~4)!=0)
                throw new NotSupportedException("Full Screen Pass requires camera depth, normals or motion vectors. Only camera color is available here.");
            var source=AssetDatabase.GetAssetPath(material.shader);
            string file=FileUtil.GetPhysicalPath(source);
            bool graph=source.EndsWith(".shadergraph",StringComparison.OrdinalIgnoreCase);
            if(!File.Exists(file)||new FileInfo(file).Length>2*1024*1024||
                !graph&&!source.EndsWith(".shader",StringComparison.OrdinalIgnoreCase))
                throw new NotSupportedException("Use a project shader or a URP Fullscreen Shader Graph.");
            var body=File.ReadAllText(file);
            bool fetch=ReadMember(feature,"fetchColorBuffer",true);
            if(graph&&(!body.Contains("UniversalFullscreenSubTarget")||
                Regex.IsMatch(body,@"\b(TimeNode|SceneDepthNode|SceneColorNode|CustomFunctionNode|CameraNode|SampleTexture2DNode|SubGraphNode)\b")||
                Regex.IsMatch(body,@"""m_BufferType""\s*:\s*(?!2\b)\d")))
                throw new NotSupportedException("Connect a URP Fullscreen Shader Graph to the blit source. Time, scene data and additional texture inputs need a separate pass.");
            if(!graph&&Regex.IsMatch(body,@"\b(_Time|_SinTime|_CosTime|_CameraDepthTexture|_CameraOpaqueTexture|_CameraNormalsTexture|_WorldSpaceCameraPos|_ScreenSize|_ScreenParams|unity_DeltaTime|_ZBufferParams)\b"))
                throw new NotSupportedException("The full-screen material uses additional camera, screen or time inputs.");
            if(!fetch&&(graph&&body.Contains("UniversalSampleBufferNode")||!graph&&body.Contains("_BlitTexture")))
                throw new NotSupportedException("Enable Fetch Color Buffer to use the blit source.");
            if(ReadMember(feature,"bindDepthStencilAttachment",false))
                throw new NotSupportedException("Use a color-only Full Screen Pass. A bound depth or stencil attachment cannot be measured as a color transform.");
            if(!graph&&fetch&&pass==0&&RegisterAttachments(material.shader,body)&&
                (bool?)data["attachmentPasses"][material.shader.name][0]?["blit"]==true&&
                (string)data["attachmentPasses"][material.shader.name][0]?["input"]=="_BlitTexture"){
                assets.panelMaterials.Add(material);
                var mapped=assets.Surface(material,path);
                BindParameters(material,mapped,path);
                return new JObject{
                    {"screenPass",feature.name},{"pass",pass},{"material",mapped},{"uniformPass",material.shader.name},
                    {"event",Convert.ToInt32(PropertyOrField(feature,"injectionPoint")??600)}
                };
            }
            if(!SystemInfo.SupportsRenderTextureFormat(RenderTextureFormat.ARGBFloat)||
                !SystemInfo.SupportsTextureFormat(TextureFormat.RGBAFloat))
                throw new NotSupportedException("Export with floating-point texture support.");
            string sourceSlot=fetch?"_BlitTexture":null;
            var transform=ProbeBlit(material,sourceSlot,pass);
            var range=PassRange(material,transform,sourceSlot,pass);
            int size=Math.Max(transform.Length,(range?["low"] as JArray)?.Count??0);
            if(size>20)data["colorWidth"]=Math.Max((int?)data["colorWidth"]??20,size);
            data["linearPasses"]=QualitySettings.activeColorSpace==ColorSpace.Linear;
            data["colorPasses"]??=new JObject();
            assets.panelMaterials.Add(material);
            scripts.EnableColorPass();
            var surface=assets.Surface(material,path);
            string variation=range==null?"Rebuild after changing the material.":
                "Animate "+range["name"]+" between "+range["min"]+" and "+range["max"]+".";
            report.Warn("PS193",path,"Measured Full Screen Pass "+pass+" on "+material.name+". "+variation+
                " Compare overlay order, transparency and post-processing in Preview.");
            var result=new JObject{
                {"screenPass",feature.name},{"pass",pass},{"material",surface},
                {"event",Convert.ToInt32(PropertyOrField(feature,"injectionPoint")??600)},
                {"grade",new JArray(transform)}
            };
            if(range!=null)result["range"]=range;
            return result;
        }

        // A single property can animate without another Lens shader. Test the
        // authored material, both ends and three interior values on distinct
        // input colors. Never change a property on the user's material.
        static JObject PassRange(Material original,float[] initial,string slot,int cameraPass=-1)
        {
            var shader=original.shader;
            var probe=new Material(original){hideFlags=HideFlags.HideAndDontSave};
            try{
                int attempts=0;
                for(int i=0;i<shader.GetPropertyCount()&&attempts<4;i++){
                    var kind=shader.GetPropertyType(i);
                    if(kind!=ShaderPropertyType.Range&&(cameraPass<0||kind!=ShaderPropertyType.Float))continue;
                    if(cameraPass>=0&&(shader.GetPropertyFlags(i)&ShaderPropertyFlags.HideInInspector)!=0)continue;
                    var name=shader.GetPropertyName(i);
                    if(name=="_Smoothness"||name=="_Metallic"||name=="_Glossiness"||name=="_GlossMapScale")continue;
                    var bounds=kind==ShaderPropertyType.Range?shader.GetPropertyRangeLimits(i):new Vector2(0,1);
                    float start=original.GetFloat(name);
                    if(!(bounds.x<bounds.y&&start>=bounds.x&&start<=bounds.y))continue;
                    attempts++;
                    float[] At(float t){
                        probe.SetFloat(name,Mathf.Lerp(bounds.x,bounds.y,t));
                        return ProbeBlit(probe,slot,cameraPass);
                    }
                    try{
                        var a=At(0);var b=At(1);var mid=At(.5f);
                        var first=At(.23f);var last=At(.81f);
                        int n=Math.Max(initial.Length,Math.Max(a.Length,Math.Max(b.Length,mid.Length)));
                        if(first.Length>n||last.Length>n)continue;
                        Array.Resize(ref a,n);Array.Resize(ref b,n);
                        Array.Resize(ref mid,n);
                        // A nonlinear grade can cause a scalar, linear in
                        // the shader, to vary a coefficient quadratically.
                        var curve=new float[n];
                        bool different=false;
                        for(int j=0;j<n;j++){
                            curve[j]=mid[j]-.5f*(a[j]+b[j]);
                            different|=Mathf.Abs(a[j]-b[j])>.002f||Mathf.Abs(curve[j])>.002f;
                        }
                        if(!different)continue;
                        bool curved=curve.Any(v=>Mathf.Abs(v)>.00001f);
                        bool Match(float[] actual,float t){
                            for(int j=0;j<n;j++){
                                float sample=j<actual.Length?actual[j]:0;
                                float expected=Mathf.Lerp(a[j],b[j],t)+(curved?4*t*(1-t)*curve[j]:0);
                                if(Mathf.Abs(sample-expected)>.002f)return false;
                            }
                            return true;
                        }
                        if(!Match(initial,Mathf.InverseLerp(bounds.x,bounds.y,start))||
                           !Match(first,.23f)||!Match(last,.81f))continue;
                        var result=new JObject{{"name",name},{"initial",start},{"min",bounds.x},{"max",bounds.y},
                            {"low",new JArray(a)},{"high",new JArray(b)}};
                        if(curved)result["curve"]=new JArray(curve);
                        return result;
                    }catch(NotSupportedException){ /* The authored value can still be baked. */ }
                    finally{probe.SetFloat(name,start);}
                }
                return null;
            }finally{UnityEngine.Object.DestroyImmediate(probe);}
        }

        static float[] ProbeBlit(Material material,string slot,int cameraPass=-1)
        {
            // Row-major affine rows. The fifth value in each row is its bias.
            var weights=new float[20];
            uint state=17591;
            float Channel(){
                state=unchecked(state*1664525u+1013904223u);
                return (state>>16)/65535f;
            }
            foreach(int width in new[]{16,32}){
                const int samples=256;
                int height=samples/width;
                var colors=new Color[samples];
                for(int i=0;i<samples;i++){
                    colors[i]=width==16&&i<16?new Color(i&1,(i>>1)&1,(i>>2)&1,(i>>3)&1):
                        new Color(Channel(),Channel(),Channel(),Channel());
                }
                var read=RunBlitPass(material,colors,width,height,Math.Max(0,cameraPass),slot,cameraPass>=0);
                if(width==16){
                    for(int row=0;row<4;row++){
                        weights[5*row+4]=read[0][row];
                        for(int i=0;i<4;i++)weights[5*row+i]=read[1<<i][row]-read[0][row];
                    }
                }
                for(int i=0;i<samples;i++)for(int row=0;row<4;row++){
                    float actual=read[i][row];
                    float target=weights[5*row+4];
                    for(int j=0;j<4;j++)target+=colors[i][j]*weights[5*row+j];
                    if(float.IsNaN(actual)||float.IsInfinity(actual)||actual<-.002f||actual>1.002f||
                       float.IsNaN(target)||Mathf.Abs(actual-target)>.002f)
                        return ProbeQuadratic(material,slot,cameraPass);
                }
            }
            return weights;
        }

        // Recover the color response on flat 3x3 swatches. Constant,
        // linear and pair products span a quadratic function of four inputs.
        // Keep the first 20 floats identical to the ordinary scale/bias form.
        static float[] ProbeQuadratic(Material source,string slot,int cameraPass)
        {
            const int w=16;
            var chart=new Color[w*w];
            var addresses=new List<int>();
            void Swatch(Color c){
                int cell=addresses.Count;
                int center=(cell/4*4+2)*w+cell%4*4+2;
                addresses.Add(center);
                for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)chart[center+x+y*w]=c;
            }
            Swatch(Color.clear);
            for(int a=0;a<4;a++){
                var value=Color.clear;
                value[a]=1;Swatch(value);
                value[a]=.5f;Swatch(value);
            }
            for(int a=0;a<4;a++)for(int b=a+1;b<4;b++){
                var value=Color.clear;
                value[a]=value[b]=1;
                Swatch(value);
            }
            var image=RunBlitPass(source,chart,w,w,Math.Max(0,cameraPass),slot,cameraPass>=0);
            Color Sample(int id)=>image[addresses[id]];
            var fit=new float[60];
            var black=Sample(0);
            for(int k=0;k<4;k++)fit[k*5+4]=black[k];
            int pair=9,j=20;
            for(int a=0;a<4;a++)for(int b=a;b<4;b++){
                var full=Sample(2*a+1);
                Color weight;
                if(a==b){
                    weight=2*(full+black)-4*Sample(2*a+2);
                    var linear=full-black-weight;
                    for(int k=0;k<4;k++)fit[k*5+a]=linear[k];
                }else{
                    weight=Sample(pair++)-full-Sample(2*b+1)+black;
                }
                for(int k=0;k<4;k++)fit[j++]=weight[k];
            }
            if(fit.Any(x=>!float.IsFinite(x)||Mathf.Abs(x)>16))
                throw new NotSupportedException("Color response outside the supported range.");
            if(ValidateResponse(source,fit,slot,cameraPass))return fit;
            Array.Resize(ref fit,92);
            ProbeFootprint(source,fit,slot,cameraPass);
            if(!ValidateResponse(source,fit,slot,cameraPass))
                throw new NotSupportedException("Use a bounded quadratic color transform with a fixed one-texel neighborhood. Check UVs, clipping, depth and additional texture reads.");
            return fit;
        }

        static Color EvaluateResponse(float[] fit,Color c)
        {
            var result=Color.clear;
            for(int k=0;k<4;k++){
                int row=5*k;
                result[k]=fit[row+4];
                for(int channel=0;channel<4;channel++)result[k]+=c[channel]*fit[row+channel];
            }
            int cursor=20;
            for(int a=0;a<4;a++)for(int b=a;b<4;b++)
                for(int k=0;k<4;k++)result[k]+=fit[cursor++]*c[a]*c[b];
            return result;
        }

        static Vector2Int Neighbor(int i)
        {
            if(i>=4)i++; // The center is implicit so DC color remains unchanged.
            return new Vector2Int(i%3-1,i/3-1);
        }

        static void ProbeFootprint(Material mat,float[] fit,string slot,int cameraPass)
        {
            // Vary one channel on one neighbor at a time. With a quadratic
            // response, a symmetric difference recovers its exact directional
            // derivative. Pick the strongest response across five base colors.
            const int blocksPerRow=8,blocks=5*4*8*2,w=blocksPerRow*4,h=blocks/blocksPerRow*3;
            var colors=new Color[w*h];
            var neutral=new Color(.5f,.5f,.5f,.5f);
            Color Base(int pose){
                var c=neutral;
                if(pose>0)c[pose-1]=.25f;
                return c;
            }
            const float delta=.21875f;
            int Center(int pose,int channel,int tap,bool high){
                int block=((pose*4+channel)*8+tap)*2+(high?1:0);
                return ((block/blocksPerRow)*3+1)*w+block%blocksPerRow*4+1;
            }
            for(int pose=0;pose<5;pose++)
            for(int c=0;c<4;c++)
            for(int tap=0;tap<8;tap++)
            for(int side=0;side<2;side++){
                var color=Base(pose);
                int offset=Center(pose,c,tap,side==1);
                for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)colors[offset+y*w+x]=color;
                var p=Neighbor(tap);
                color[c]+=side==1?delta:-delta;
                colors[offset+p.x+p.y*w]=color;
            }
            var result=RunBlitPass(mat,colors,w,h,Math.Max(0,cameraPass),slot,cameraPass>=0);
            for(int c=0;c<4;c++){
                float best=0;
                for(int pose=0;pose<5;pose++){
                    var plus=Base(pose);var minus=plus;
                    plus[c]+=delta;minus[c]-=delta;
                    Vector4 response=EvaluateResponse(fit,plus)-EvaluateResponse(fit,minus);
                    float magnitude=response.sqrMagnitude;
                    if(magnitude<=Mathf.Max(1e-9f,best))continue;
                    best=magnitude;
                    for(int tap=0;tap<8;tap++){
                        Vector4 observed=result[Center(pose,c,tap,true)]-result[Center(pose,c,tap,false)];
                        float weight=Vector4.Dot(response,observed)/magnitude;
                        fit[60+4*tap+c]=Mathf.Abs(weight)<.00001f?0f:weight;
                    }
                }
            }
            for(int i=60;i<92;i++)if(!float.IsFinite(fit[i])||Mathf.Abs(fit[i])>4f)
                throw new NotSupportedException("Unstable neighbor response.");
        }

        static bool ValidateResponse(Material source,float[] fit,string slot,int cameraPass)
        {
            // Separate charts from those used for fitting, including boundary
            // pixels, strong color steps, fractional alpha and non-square views.
            uint seed=283139;
            float Unit(){
                seed=unchecked(seed*1664525u+1013904223u);
                return (seed>>8)*(1f/16777216f);
            }
            foreach(int w in new[]{23,12}){
                int h=w==23?11:24;
                var colors=new Color[w*h];
                for(int i=0;i<colors.Length;i++){
                    int n=(int)(Unit()*16);
                    colors[i]=i%4==0?new Color(n&1,n>>1&1,n>>2&1,n>>3&1):new Color(Unit(),Unit(),Unit(),Unit());
                }
                var image=RunBlitPass(source,colors,w,h,Math.Max(0,cameraPass),slot,cameraPass>=0);
                for(int i=0;i<colors.Length;i++){
                    var pixel=colors[i];
                    if(fit.Length==92){
                        for(int tap=0;tap<8;tap++){
                            var p=Neighbor(tap);
                            int x=Mathf.Clamp(i%w+p.x,0,w-1),y=Mathf.Clamp(i/w+p.y,0,h-1);
                            var delta=colors[x+y*w]-colors[i];
                            for(int c=0;c<4;c++)pixel[c]+=fit[60+tap*4+c]*delta[c];
                        }
                    }
                    var expected=EvaluateResponse(fit,pixel);
                    for(int c=0;c<4;c++){
                        float v=image[i][c];
                        if(!float.IsFinite(v)||!float.IsFinite(expected[c])||v<-.002f||v>1.002f||
                            Mathf.Abs(v-expected[c])>.002f)return false;
                    }
                }
            }
            return true;
        }

        static Color[] RunBlitPass(Material material,Color[] colors,int width,int height,int pass,string input="_BlitTexture",bool overCamera=false)
        {
            var previous=RenderTexture.active;
            RenderTexture target=null;
            Texture2D texture=null;
            using(var cmd=new CommandBuffer{name="PolySpecs color check"}){
                try{
                    target=RenderTexture.GetTemporary(width,height,0,RenderTextureFormat.ARGBFloat,RenderTextureReadWrite.Linear);
                    texture=new Texture2D(width,height,TextureFormat.RGBAFloat,false,true){filterMode=FilterMode.Point,wrapMode=TextureWrapMode.Clamp};
                    texture.SetPixels(colors);texture.Apply(false,false);
                    var block=new MaterialPropertyBlock();
                    if(input!=null)block.SetTexture("_BlitTexture",texture);
                    block.SetVector("_BlitTexture_TexelSize",new Vector4(1f/width,1f/height,width,height));
                    block.SetVector("_BlitScaleBias",new Vector4(1,1,0,0));
                    block.SetFloat("_BlitMipLevel",0);
                    if(overCamera){
                        // Shader Graph's URP Sample Buffer uses integer pixel
                        // loads indexed by UV * _ScreenSize.xy. Match the chart
                        // instead of inheriting the editor camera dimensions.
                        var screen=new Vector4(width,height,1f/width,1f/height);
                        var parameters=new Vector4(width,height,1+screen.z,1+screen.w);
                        block.SetVector("_ScreenSize",screen);
                        block.SetVector("_ScreenParams",parameters);
                        block.SetVector("_ScaledScreenParams",parameters);
                    }
                    cmd.SetRenderTarget(target);
                    // URP executes an injected pass on top of camera color. Seed
                    // the destination as well, including for blend-only overlays.
                    if(overCamera)cmd.CopyTexture(texture,target);
                    else cmd.ClearRenderTarget(false,true,new Color(8,8,8,8));
                    if(input=="_MainTex"){
                        texture.filterMode=FilterMode.Bilinear;
                        cmd.Blit(texture,target,material,pass);
                    }else cmd.DrawProcedural(Matrix4x4.identity,material,pass,MeshTopology.Triangles,3,1,block);
                    Graphics.ExecuteCommandBuffer(cmd);
                    RenderTexture.active=target;
                    texture.ReadPixels(new Rect(0,0,width,height),0,0,false);
                    return texture.GetPixels();
                }finally{
                    RenderTexture.active=previous;
                    if(target)RenderTexture.ReleaseTemporary(target);
                    if(texture)UnityEngine.Object.DestroyImmediate(texture);
                }
            }
        }
    }

    public static partial class LensBuild
    {
        // The offscreen Lens camera supplies a normalized depth texture.
        // Reconstruct axial distances in game units. At discontinuities
        // use the nearer of each pair of neighbors for the local gradient.
        static void DepthOcclusion(Action<string> emit,int count)
        {
            emit("if(aoStyleInput.x>0.0){");
            emit("float zn=aoLensInput.x;");
            emit("float zf=aoLensInput.y;");
            emit("float ortho=aoLensInput.z;");
            emit("vec2 texel=aoExtentInput.xy;");
            string Sample(string uv)=>"aoDepthInput.sample(clamp("+uv+",texel*0.5,vec2(1.0)-texel*0.5)).r";
            void Depth(string id,string uv){
                emit($"float raw{id}={Sample(uv)};");
                emit($"float z{id}=mix((zn*zf)/max(zn,zf-raw{id}*(zf-zn)),zn+raw{id}*(zf-zn),ortho);");
            }
            Depth("C","originUV");
            emit("if(rawC<0.999999 && zC<aoStyleInput.z){");
            emit("vec2 span=aoExtentInput.zw*mix(zC,1.0,ortho);");
            emit("float range=aoStyleInput.y;");
            Depth("R","originUV+vec2(texel.x,0.0)");
            Depth("L","originUV-vec2(texel.x,0.0)");
            Depth("T","originUV+vec2(0.0,texel.y)");
            Depth("B","originUV-vec2(0.0,texel.y)");
            emit("vec2 slope=vec2(abs(zR-zC)<abs(zL-zC)?zR-zC:zC-zL,abs(zT-zC)<abs(zB-zC)?zT-zC:zC-zB)/(texel*span);");
            emit("vec3 viewN=normalize(vec3(slope,-1.0));");
            emit("vec2 noiseUV=originUV/texel+aoShiftInput.xy*64.0;");
            emit("float spin=6.2831853*fract(52.982*fract(dot(noiseUV,vec2(0.06711056,0.00583715))));");
            emit("float shadow=0.0;");
            for(int i=0;i<count;i++){
                // Stratify samples along a golden angle spiral, retaining
                // a consistent radius for the 4, 8 and 12 tap settings.
                if(i%4==0&&i>0)emit($"if(aoStyleInput.w>{i}.0){{");
                emit($"float theta{i}=spin+{i}.0*2.3999632;");
                emit($"vec2 off{i}=vec2(cos(theta{i}),sin(theta{i}))*sqrt(({i}.0+0.5)/aoStyleInput.w)*range;");
                Depth(i.ToString(),"originUV+off"+i+"/span");
                emit($"vec3 dir{i}=vec3(off{i},z{i}-zC);");
                emit($"float r{i}=max(length(dir{i}),0.00001);");
                emit($"shadow+=max(0.0,dot(viewN,dir{i})/r{i}-0.035)*max(0.0,1.0-r{i}/range);");
                if(i%4==3&&i>3)emit("}");
            }
            emit("float fade=1.0-smoothstep(0.75*aoStyleInput.z,aoStyleInput.z,zC);");
            emit("pixel.rgb*=1.0-min(0.92,shadow*aoStyleInput.x*aoLensInput.w*fade/aoStyleInput.w);");
            emit("}");
            emit("}");
        }
        static void PassColorSurface(string assets,string presets,int size,int ao,bool post,bool wide)
        {
            var parameters=new List<string>{"matrixR","matrixG","matrixB","matrixA","gradeBias"};
            if(size>=60)for(int i=0;i<10;i++)parameters.Add("quadratic"+i);
            if(size>=92){
                parameters.Add("stepUV");
                parameters.Add("edgeUV");
                for(int i=0;i<8;i++)parameters.Add("neighbor"+i);
            }
            if(ao>0)parameters.AddRange(new[]{"aoStyle","aoExtent","aoLens","aoShift"});
            if(post){
                for(int i=0;i<VolumeRows;i++)if(i<5||i>16)parameters.Add("pp"+i);
                parameters.Add("ppGrid");
                parameters.Add("ppWindow");
                parameters.Add("ppExtent");
            }
            PanelSurface(assets,presets,"resolveColor",9460,(texture,emit)=>{
                if(ao>0)texture("aoDepth","Camera depth");
                if(post){texture("ppLut","Grading table");texture("ppUser","Grading lookup");}
                void Linearize(string name){
                    emit($"{name}.rgb=mix({name}.rgb/12.92,pow(({name}.rgb+0.055)/1.055,vec3(2.4)),step(vec3(0.04045),{name}.rgb));");
                }
                void Decode(string name){
                    emit("if(colorInput1.x>0.5)");
                    Linearize(name);
                }
                emit("vec2 originUV=system.getSurfaceUVCoord0();");
                if(post)VolumeCoordinates(emit);
                emit("vec4 pixel=baseTexture.sample(originUV);");
                Decode("pixel");
                if(ao>0)DepthOcclusion(emit,ao);
                if(post)VolumeNeighbors(emit,Decode);
                if(size>=92){
                    emit("vec4 center=pixel;");
                    emit("if(colorInput1.z>0.5){");
                    for(int i=0;i<8;i++){
                        int n=i<4?i:i+1;
                        string name="tap"+i;
                        emit($"vec4 {name}=baseTexture.sample(clamp(originUV+stepUVInput.xy*vec2({n%3-1}.0,{n/3-1}.0),edgeUVInput.xy,edgeUVInput.zw));");
                        Decode(name);
                        emit($"pixel+=neighbor{i}Input*({name}-center);");
                    }
                    emit("}");
                }
                emit("vec4 grade=vec4(dot(matrixRInput,pixel),dot(matrixGInput,pixel),dot(matrixBInput,pixel),dot(matrixAInput,pixel))+gradeBiasInput;");
                if(size>=60){
                    const string xyzw="xyzw";
                    int k=0;
                    emit("if(colorInput1.y>0.5){");
                    for(int a=0;a<4;a++)for(int b=a;b<4;b++)
                        emit($"grade+=quadratic{k++}Input*pixel.{xyzw[a]}*pixel.{xyzw[b]};");
                    emit("}");
                }
                // User passes operate in the project's color space. URP's
                // post stack always receives linear light, including in
                // Gamma projects. Encode once when resolving to the display.
                if(post){
                    emit("if(colorInput1.x<0.5 && pp0Input.w>0.5)");
                    Linearize("grade");
                    VolumeBloom(emit,Linearize);
                    VolumeColor(emit,wide);
                }
                emit("grade=clamp(grade,vec4(0.0),vec4(1.0));");
                emit((post?"if(colorInput1.x>0.5 || pp0Input.w>0.5)":"if(colorInput1.x>0.5)")+
                    "grade.rgb=mix(12.92*grade.rgb,1.055*pow(grade.rgb,vec3(0.416666667))-0.055,step(vec3(0.0031308),grade.rgb));");
                emit("result=grade;");
            },parameters:parameters.ToArray());
        }
    }
}
