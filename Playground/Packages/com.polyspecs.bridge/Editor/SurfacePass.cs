using System;
using System.Collections.Generic;
using System.Text;

namespace PolySpecs.Editor
{
    public static partial class LensBuild
    {
        // Only the opt-in layer pass depends on the active render target.
        // Sample inside the graph and keep the color on the GPU.
        static void Composite(Action<string,string> texture,Action<string> emit,string rgb,string alpha)
        {
            texture("layerTex","Previous layer");
            emit("vec4 behind=layerTexInput.sample(system.getScreenUVCoord());");
            emit("vec3 bg=mix(behind.rgb/12.92,pow(max((behind.rgb+0.055)/1.055,vec3(0.0)),vec3(2.4)),step(vec3(0.04045),behind.rgb));");
            emit(rgb+"+=bg*(1.0-"+alpha+");");
            emit(alpha+"+=behind.a*(1.0-"+alpha+");");
        }

        // Source-over for UI Toolkit. Alpha blends with One in Unity,
        // even on an otherwise empty target. Fold texture, element and
        // vertex opacity into RGB here before the hardware blend.
        static void ToolkitSurface(string assets,string presets)
        {
            PanelSurface(assets,presets,"toolkitInk",9500,(texture,emit)=>{
                emit("vec4 ink=baseTexture.sample(system.getSurfaceUVCoord0())*colorInput1;");
                emit("if(useVertexInput.x>0.5)ink*=system.getSurfaceColor();");
                emit("result=vec4(ink.rgb*ink.a,ink.a);");
            },parameters:new[]{"useVertex"});
        }

        // Distance and softness use atlas units. Derivatives adapt the edge
        // to the current eye, so moving a world panel requires no reraster.
        static void PanelGlyphSurface(string assets,string presets)
        {
            PanelSurface(assets,presets,"toolkitGlyph",9510,(texture,emit)=>{
                emit("vec4 ink=system.getSurfaceColor()*colorInput1;");
                emit("vec2 style=system.getSurfaceUVCoord1();");
                emit("float d=baseTexture.sample(system.getSurfaceUVCoord0()).a-0.5;");
                emit("float span=max(0.0001,length(vec2(dFdx(d),dFdy(d))));");
                emit("float alpha=ink.a*clamp((d+style.x)/(span+style.y)+0.5,0.0,1.0);");
                emit("result=vec4(ink.rgb*alpha,alpha);");
            });
        }

        // Signed distance in the alpha channel, normalized around 0.5.
        // Screen derivatives keep the transition width stable through
        // scaling, perspective and the different resolutions of both eyes.
        static void DistanceSurface(string assets,string presets)
        {
            PanelSurface(assets,presets,"distanceField",9450,(Texture,Emit)=>{
                Emit("vec2 uv = system.getSurfaceUVCoord0();");
                Emit("vec4 vertex = system.getSurfaceColor();");
                Emit("float field = baseTexture.sample(uv).a;");
                Emit("vec2 dx = dFdx(uv)*fieldInfoInput.xy;");
                Emit("vec2 dy = dFdy(uv)*fieldInfoInput.xy;");
                Emit("float span = max(0.0001,sqrt(dot(dx,dx)+dot(dy,dy)));");
                Emit("float scale = max(0.0001,2.0*fieldInfoInput.z*(1.0+fieldInfoInput.w)/span);");
                Emit("float bold = 1.0-step(0.0,system.getSurfaceUVCoord1().y);");
                Emit("float weight = mix(fieldStyleInput.x,fieldStyleInput.y,bold);");
                Emit("float sd = field - 0.5 + weight;");
                Emit("float edge = fieldStyleInput.z;");
                Emit("float k = scale/(1.0+fieldStyleInput.w*scale);");
                Emit("float a = clamp((sd+edge)*k+0.5,0.0,1.0);");
                Emit("float b = clamp((sd-edge)*k+0.5,0.0,1.0);");
                Emit("vec4 face = vertex*colorInput1*fieldFaceInput;");
                Emit("vec4 stroke = vec4(fieldOutlineInput.rgb,fieldOutlineInput.a*vertex.a*colorInput1.a);");
                Emit("float alpha = b*face.a + (a-b)*stroke.a;");
                Emit("vec3 rgb = b*face.a*face.rgb + (a-b)*stroke.a*stroke.rgb;");
                Emit("if(fieldShadeInput.a>0.0){");
                Emit("float behind = baseTexture.sample(uv+fieldOffsetInput.xy).a-0.5+fieldOffsetInput.z;");
                Emit("float softness = scale/(1.0+scale*fieldOffsetInput.w);");
                Emit("float shadow = clamp(behind*softness+0.5,0.0,1.0)*fieldShadeInput.a*vertex.a*(1.0-alpha);");
                Emit("rgb+=fieldShadeInput.rgb*shadow;alpha+=shadow;");
                Emit("}");
                Emit("result=vec4(rgb/max(0.00001,alpha),alpha);");
            },parameters:new[]{"fieldInfo","fieldStyle","fieldFace","fieldOutline","fieldShade","fieldOffset"});
        }

        // uGUI stores a gamma-space vertex tint and a separate alpha.
        // Apply the tint to the sampled sprite in the linear framebuffer.
        static void GraphicSurface(string assets,string presets,bool layer,bool colors,bool linear)
        {
            PanelSurface(assets,presets,layer?"graphicLayer":"spriteColor",layer?9430:9520,(Texture,Emit)=>{
                if(linear)SampleSprite(Emit);
                else Emit("vec4 ink=baseTexture.sample(system.getSurfaceUVCoord0());");
                // Sprite vertex colors modulate the already decoded texels.
                // uGUI and SpriteRenderer.color use the separate draw tint.
                if(colors)Emit("if(texelInfoInput.w>0.5)ink*=system.getSurfaceColor();");
                Emit("vec3 tint=clamp(colorInput1.rgb,vec3(0.0),vec3(1.0));");
                if(linear)Emit("tint=mix(tint/12.92,pow((tint+0.055)/1.055,vec3(2.4)),step(vec3(0.04045),tint));");
                Emit("float alpha=clamp(ink.a*colorInput1.a,0.0,1.0);");
                Emit("vec3 rgb=ink.rgb*tint;");
                if(layer){
                    Emit("rgb*=alpha;");
                    Composite(Texture,Emit,"rgb","alpha");
                }
                if(linear)Emit("rgb=mix(12.92*rgb,1.055*pow(max(rgb,vec3(0.0)),vec3(0.416666667))-0.055,step(vec3(0.0031308),rgb));");
                Emit("result=vec4(rgb,alpha);");
            },parameters:new[]{"texelInfo"});
        }

        // Unity's built-in Default-Line uses premultiplied textures. Its
        // gradient alpha scales all four output channels, including alpha.
        // Vertex colors are already in the requested gradient space.
        static void LegacyLineSurface(string assets,string presets,bool layer)
        {
            PanelSurface(assets,presets,layer?"ribbonLayer":"ribbon",layer?9350:9340,(Texture,Emit)=>{
                Emit("vec4 vertex=system.getSurfaceColor();");
                Emit("vec4 stamp=baseTexture.sample(system.getSurfaceUVCoord0());");
                Emit("bool linearSpace=colorInput1.x>0.5;");
                Emit("if(linearSpace)stamp.rgb=mix(stamp.rgb/12.92,pow((stamp.rgb+0.055)/1.055,vec3(2.4)),step(vec3(0.04045),stamp.rgb));");
                Emit("vec4 ink=(vertex*vertex.a)*stamp;");
                if(layer)Composite(Texture,Emit,"ink.rgb","ink.a");
                Emit("if(linearSpace)ink.rgb=mix(12.92*ink.rgb,1.055*pow(max(ink.rgb,vec3(0.0)),vec3(0.416666667))-0.055,step(vec3(0.0031308),ink.rgb));");
                Emit("result=ink;");
            });
        }

        // A hand authored with a wrist falloff measures the skinned vertex
        // relative to the model, independently of stage placement. The
        // fingertip mask remains visible over a fading palm. Bind a small
        // dedicated pass so ordinary rim materials do no noise work.
        static void FingerSurface(string assets,string presets,bool layer=false)
        {
            var keys=new[]{"edgeInk","edgeOptions","digit0","digit1","digit2","digit3","digit4",
                "fadeOrigin","fadeAxis","grain"};
            PanelSurface(assets,presets,"fingers",layer?9360:9330,(Texture,Emit)=>{
                Emit("vec3 N=normalize(system.getSurfaceNormalWorldSpace());");
                Emit("vec3 V=normalize(system.getViewVector());");
                Emit("float fresnel=pow(clamp(1.0-dot(N,V),0.0,1.0),max(edgeOptionsInput.x,0.001));");
                Emit("vec2 coord=system.getSurfaceUVCoord0();");
                Emit("vec2 mask=baseTexture.sample(coord).rg;");
                Emit("float bits=floor(mask.r*255.0+0.5);");
                Emit("vec3 at=system.getSurfacePositionObjectSpace()*vec3(1.0,1.0,-1.0);");
                Emit("vec3 size=max(abs(fadeAxisInput.xyz),vec3(0.000001))*mix(vec3(-1.0),vec3(1.0),step(vec3(0.0),fadeAxisInput.xyz));");
                Emit("float distanceToPalm=length(at/size-fadeOriginInput.xyz);");
                Emit("float ramp=(distanceToPalm-fadeOriginInput.w)/max(fadeAxisInput.w,0.000001);");
                // Interpolate four lattice corners at each of three octaves.
                // Keep the high-frequency work inside the transition band.
                Emit("if(fadeAxisInput.w>0.0 && grainInput.y!=0.0 && ramp>=-abs(grainInput.y) && ramp<=1.0+abs(grainInput.y)){");
                Emit("    vec2 grid=coord*grainInput.x;");
                Emit("    float field=0.0;");
                foreach(string weight in new[]{"0.125","0.25","0.5"}){
                    Emit("    {");
                    Emit("        vec2 cell=floor(grid);");
                    Emit("        vec2 blend=smoothstep(vec2(0.0),vec2(1.0),fract(grid));");
                    Emit("        uvec4 row=uvec4(ivec4(cell.y))+uvec4(0u,0u,1u,1u);");
                    Emit("        uvec4 col=uvec4(ivec4(cell.x))+uvec4(0u,1u,0u,1u);");
                    Emit("        uvec4 seed=row^uvec4(1103515245u);");
                    Emit("        uvec4 n=(col+seed)*seed;");
                    Emit("        uvec4 scrambled=(n^(n>>5u))*uvec4(668265261u);");
                    Emit("        vec4 lattice=vec4(scrambled>>8u)/16777215.0;");
                    Emit("        vec2 strip=mix(lattice.xz,lattice.yw,blend.x);");
                    Emit("        field+="+weight+"*mix(strip.x,strip.y,blend.y);");
                    Emit("        grid*=0.5;");
                    Emit("    }");
                }
                Emit("    ramp+=grainInput.y*(2.0*field-1.0);");
                Emit("}");
                Emit("float palm=fadeAxisInput.w<=0.0?1.0:1.0-smoothstep(0.0,1.0,ramp);");
                Emit("vec4 body=colorInput1;");
                Emit("vec4 edge=edgeInkInput;");
                Emit("vec4 ink=vec4(0.0);");
                void ToLinear(string name){
                    Emit("if(edgeOptionsInput.z>0.5 && edgeOptionsInput.w<0.5) "+name+".rgb=mix("+name+
                        ".rgb/12.92,pow(max(("+name+".rgb+0.055)/1.055,vec3(0.0)),vec3(2.4)),step(vec3(0.04045),"+name+".rgb));");
                }
                ToLinear("body");ToLinear("edge");
                for(int i=0;i<5;i++){
                    string k="channel"+i;
                    Emit("vec4 "+k+"=digit"+i+"Input;");
                    ToLinear(k);
                    Emit("ink+="+k+"*mod(floor(bits/"+(1<<i)+".0),2.0);");
                }
                Emit("float weight=clamp(ink.a*mask.g,0.0,1.0);");
                Emit("vec4 baseInk=mix(body,edge,fresnel);");
                Emit("float opacity=clamp(max(baseInk.a*palm,weight),0.0,1.0);");
                Emit("vec3 shade=mix(baseInk.rgb,ink.rgb*mask.g,weight)*opacity;");
                // The zero-width PolySpecs material applies the rim last so
                // the five channels are visible through a translucent palm.
                Emit("if(fadeAxisInput.w<=0.0){");
                Emit("    vec4 tint=vec4(mix(body.rgb,ink.rgb,weight),max(body.a,weight));");
                Emit("    float rim=pow(clamp(1.0-abs(dot(N,V)),0.0,1.0),max(edgeOptionsInput.x,0.001));");
                Emit("    vec4 resultInk=mix(tint,edge,rim);");
                Emit("    opacity=resultInk.a;shade=resultInk.rgb*opacity;");
                Emit("}");
                if(layer)Composite(Texture,Emit,"shade","opacity");
                Emit("if(edgeOptionsInput.z>0.5) shade=mix(12.92*shade,1.055*pow(max(shade,vec3(0.0)),vec3(0.416666667))-0.055,step(vec3(0.0031308),shade));");
                Emit("result=vec4(shade,opacity);");
            },parameters:keys);
        }

        // A separate native material per attribute layout. Simple surfaces
        // do not fetch four blank maps, tangent data or vertex colors.
        internal static void ProbeLighting(Action<string> Emit,string name,string axis)
        {
            Emit("vec4 "+name+"A = vec4("+axis+",1.0);");
            Emit("vec4 "+name+"B = vec4("+axis+".x * "+axis+".y, "+axis+".x * "+axis+".z, "+
                axis+".y * "+axis+".z, "+axis+".x * "+axis+".x - "+axis+".y * "+axis+".y);");
            Emit("vec3 "+name+" = max(vec3(0.0),vec3(dot(sky0Input,"+name+"A),dot(sky1Input,"+name+
                "A),dot(sky2Input,"+name+"A)) + vec3(dot(sky3Input,"+name+"B),dot(sky4Input,"+name+
                "B),dot(sky5Input,"+name+"B)) + sky6Input.rgb * ("+axis+".z * "+axis+".z));");
        }

        // World-to-light rows include the light transform, projected
        // cookie size and UV bias. The final row remains unbiased so
        // perspective divides use the signed distance from the apex.
        static void ShadeCookie(int index,Action<string,string> texture,Action<string> emit)
        {
            string key="cookie"+index,info=key+"InfoInput";
            texture(key+"Map","Light mask "+(index+1));
            emit("    vec3 transmission = vec3(1.0);");
            emit("    if ("+info+".x > 0.5) {");
            emit("        vec4 scenePoint = vec4(P,1.0);");
            emit("        vec3 dir = vec3(dot("+key+"XInput,scenePoint),dot("+key+"YInput,scenePoint),dot("+key+"ZInput,scenePoint));");
            emit("        vec2 st = dir.xy + 0.5;");
            emit("        if ("+info+".x > 2.5) {");
            CubeFace(emit);
            emit("            float rowId = floor(faceNo/3.0);");
            emit("            float pad = abs("+info+".z);");
            emit("            vec2 tile = vec2(faceNo-rowId*3.0,rowId)+clamp(faceUV,vec2(pad),vec2(1.0-pad));");
            emit("            st=tile*vec2(0.25,0.5);");
            emit("        } else if ("+info+".x > 1.5) {");
            emit("            st=clamp(dir.xy/max(0.00001,dir.z)+0.5,vec2(0.0),vec2(1.0));");
            emit("        }");
            emit("        vec4 tap = "+key+"MapInput.sample(st);");
            emit("        transmission = tap.rgb;");
            emit("        if ("+info+".z > 0.0) transmission*=tap.a*32.0;");
            emit("        if ("+info+".w > 0.5) transmission=mix(transmission/12.92,pow(max((transmission+0.055)/1.055,vec3(0.0)),vec3(2.4)),step(vec3(0.04045),transmission));");
            emit("        if ("+info+".y > 1.5) transmission=vec3(transmission.r);");
            emit("        else if ("+info+".y > 0.5) transmission=vec3(tap.a);");
            emit("    }");
        }

        internal static List<string> ForwardKeys(int count,bool fog,bool reflections,int cookies=0,bool fixedExposure=false)
        {
            var keys=new List<string>{"finish","response","glow","blendInfo","axisX","axisY","axisZ","viewAxis"};
            if(reflections)for(int i=0;i<2;i++){
                keys.Add("probeOrigin"+i);keys.Add("probeData"+i);
                keys.Add("probeMin"+i);keys.Add("probeMax"+i);
            }
            if(fixedExposure)keys.Add("sceneExposure");
            if(fog)keys.AddRange(new[]{"hazeColor","hazePlane","hazeTerms"});
            for(int i=0;i<7;i++)keys.Add("sky"+i);
            for(int i=0;i<count;i++){
                keys.Add("lamp"+i);keys.Add("power"+i);keys.Add("cone"+i);
                if(i<cookies){
                    string slot="cookie"+i;
                    keys.Add(slot+"Info");keys.Add(slot+"X");keys.Add(slot+"Y");keys.Add(slot+"Z");
                }
            }
            return keys;
        }

        // Both ordinary Lit materials and Shader Graph fragments provide
        // the same surface inputs in Unity working space. Keep BRDF, scene
        // lighting, reflections, fog and output encoding in one place.
        internal static void ShadeForward(int count,bool layer,bool fog,bool reflections,
            Action<string,string> Texture,Action<string> Emit,Action<string> ToLinear,bool specular=false,bool baked=false,int cookies=0,bool fixedExposure=false)
        {
            void Axis(string name,string source,bool point=false){
                string field=point?"":".xyz";
                string row="vec3(dot(axisXInput"+field+", "+source+"), dot(axisYInput"+field+", "+source+
                    "), dot(axisZInput"+field+", "+source+"))";
                Emit("vec3 "+name+" = "+(point?row:"normalize("+row+")")+";");
            }
            Axis("N","basisN");
            Axis("V","system.getViewVector()");
            // Orthographic rays are parallel in Unity, even when the Lens
            // displays this camera on an angled surface in the world.
            Emit("if(viewAxisInput.w>0.5) V=viewAxisInput.xyz;");
            if(count>0||fog||reflections){
                Emit("vec4 point = vec4(system.getSurfacePositionWorldSpace(),1.0);");
                Axis("P","point",true);
            }
            ProbeLighting(Emit,"indirect","N");
            if(baked)ReadIrradiance(Emit,"indirect","N","system.getSurfaceUVCoord1()",true);
            Emit("vec3 reflected = reflect(-V,N);");
            ProbeLighting(Emit,"environment","reflected");
            if(reflections){
                Emit("environment *= sky6Input.w * max(0.0,1.0-probeData0Input.x-probeData1Input.x);");
                ProbeLight(Texture,Emit,0);
                ProbeLight(Texture,Emit,1);
            }else Emit("environment *= sky6Input.w;");
            Emit("float width = max(0.0078125,rough*rough);");
            Emit("float a2 = width*width;");
            Emit(specular?"vec3 f0 = specColor;":"vec3 f0 = mix(vec3(0.04),albedo,metal);");
            Emit(specular?"vec3 dye = albedo * (1.0-reflectivity);":"vec3 dye = albedo * (0.96*(1.0-metal));");
            Emit("float fv = 1.0-clamp(dot(N,V),0.0,1.0);");
            Emit(specular?"vec3 edge = vec3(clamp(1.0 + reflectivity - rough,0.0,1.0));":
                "vec3 edge = vec3(clamp(1.04 + 0.96*metal - rough,0.0,1.0));");
            Emit("vec3 bounce = mix(f0,edge,fv*fv*fv*fv) * (responseInput.w / (1.0+a2));");
            // Unity shades the source in linear light before blending.
            // Supply a premultiplied source and an independent coverage
            // to the Lens framebuffer. Leave opaque cutouts fully solid.
            Emit("float alpha = mix(1.0,clamp(coverage,0.0,1.0),blendInfoInput.x);");
            Emit("float specAlpha = mix(alpha,1.0,blendInfoInput.y);");
            Emit("dye *= alpha;");
            Emit("f0 *= specAlpha;");
            Emit("vec3 rgb = (indirect*dye + environment*bounce*specAlpha)*ao + emissive*specAlpha;");
            Emit("if (blendInfoInput.w>0.5) rgb+=vec3(1.0-alpha);");
            // Mobile GGX with a combined visibility and Fresnel term.
            // Both positions and distances here use the Unity scene space.
            for(int i=0;i<count;i++){
                string lamp="lamp"+i+"Input",power="power"+i+"Input",cone="cone"+i+"Input";
                Emit("if ("+lamp+".w > 0.0) {");
                Emit("    vec3 L = "+lamp+".xyz;");
                Emit("    float amount = 1.0;");
                Emit("    if ("+power+".w > 0.0) {");
                Emit("        vec3 delta = L - P;");
                Emit("        float radius2 = max(dot(delta,delta),0.000061);");
                Emit("        L = delta * inversesqrt(radius2);");
                Emit("        float edgeFade = radius2*"+power+".w;");
                Emit("        float beam = clamp(dot("+cone+",vec4(L,1.0)),0.0,1.0);");
                Emit("        float fade = max(0.0,1.0-edgeFade*edgeFade)*beam;");
                Emit("        amount = fade*fade/radius2;");
                Emit("    }");
                Emit("    vec3 hsum = L + V;");
                Emit("    vec3 halfway = hsum * inversesqrt(max(dot(hsum,hsum),0.000001));");
                Emit("    float nh = clamp(dot(N,halfway),0.0,1.0);");
                Emit("    float lh = clamp(dot(L,halfway),0.0,1.0);");
                Emit("    float q = (a2-1.0)*nh*nh + 1.00001;");
                Emit("    float lobe = min(1000.0,a2/(q*q*max(0.1,lh*lh)*(4.0*width+2.0)));");
                if(i<cookies)ShadeCookie(i,Texture,Emit);
                string tint=i<cookies?"transmission*":"";
                // Half strength in the slot tag denotes diffuse-only lighting.
                Emit("    rgb += (dye+f0*(lobe*responseInput.z*step(0.75,"+lamp+".w)))*("+tint+power+".rgb * (amount*max(dot(N,L),0.0)));");
                Emit("}");
            }
            if(fog){
                Emit("if (hazeTermsInput.w > 0.5) {");
                Emit("    float dist = max(0.0, dot(vec4(P,1.0),hazePlaneInput));");
                Emit("    float optical = dist * hazeTermsInput.z;");
                Emit("    float transmission = hazeTermsInput.w < 1.5 ? clamp((hazeTermsInput.y-dist)/max(0.00001,hazeTermsInput.y-hazeTermsInput.x),0.0,1.0) : exp(hazeTermsInput.w < 2.5 ? -optical : -(optical*optical));");
                Emit("    rgb = mix(hazeColorInput.rgb, rgb, transmission);");
                Emit("}");
            }
            if(fixedExposure)Emit("rgb *= sceneExposureInput.x;");
            Emit("rgb=max(rgb,vec3(0.0));");
            if(layer){
                Texture("layerTex","Previous layer");
                Emit("vec4 behind=layerTexInput.sample(system.getScreenUVCoord());");
                Emit("vec3 backdrop=behind.rgb;");
                ToLinear("backdrop");
                Emit("float weight=alpha*(1.0-blendInfoInput.z);");
                Emit("rgb=blendInfoInput.w>0.5?rgb*backdrop:rgb+backdrop*(1.0-weight);");
                Emit("alpha=weight+behind.a*(1.0-weight);");
            }
            Emit("if (glowInput.w>0.5) rgb=mix(12.92*rgb,1.055*pow(rgb,vec3(0.416666667))-0.055,step(vec3(0.0031308),rgb));");
            Emit(layer?"result=vec4(rgb,alpha);":"result=vec4(rgb,alpha*(1.0-blendInfoInput.z));");
        }

        static void ForwardSurface(string assets,string presets,StringBuilder inputs,int count,int layout,bool layer=false,bool fog=false,bool reflections=false,bool baked=false,int cookies=0,bool fixedExposure=false)
        {
            var keys=ForwardKeys(count,fog,reflections,cookies,fixedExposure);
            if(baked){keys.Add("bakeInfo");keys.Add("bakeST");}
            string slot=layout==2?"mappedNormal":layout==1?"mapped":"painted";
            if(layer)slot+="Layer";
            inputs.AppendLine("// @input Asset.Material "+slot);
            PanelSurface(assets,presets,slot,(layer?9390:9290)+layout*10,(Texture,Emit)=>{
                void ToLinear(string value)
                {
                    // sRGB color textures and base tints enter separately.
                    // Do not gamma correct normal, occlusion or gloss maps.
                    Emit("if (glowInput.w > 0.5) "+value+" = mix("+value+" / 12.92, pow(max(("+value+
                        " + 0.055) / 1.055,vec3(0.0)),vec3(2.4)),step(vec3(0.04045),"+value+"));");
                }
                Emit("vec2 uv = system.getSurfaceUVCoord0();");
                Emit("vec4 texel = baseTexture.sample(uv);");
                Emit("vec3 tint = colorInput1.rgb;");
                Emit("vec3 paint = texel.rgb;");
                Emit("float coverage = colorInput1.a * mix(texel.a,1.0,finishInput.w);");
                if(layout!=0)Emit("if (coverage < responseInput.y) discard;");
                ToLinear("tint");ToLinear("paint");
                Emit("vec3 albedo = paint * tint;");
                Emit("float metal = finishInput.x;");
                Emit("float rough = finishInput.y;");
                Emit("float ao = 1.0;");
                Emit("vec3 emissive = glowInput.rgb;");
                if(layout!=0){
                    Texture("materialParamsTex","Metallic and gloss");
                    Texture("occlusionTex","Occlusion");
                    Texture("emissiveTex","Emission");
                    Emit("vec4 packedMap = materialParamsTexInput.sample(uv);");
                    Emit("metal *= packedMap.r;");
                    Emit("rough = 1.0 - (1.0 - rough) * mix(packedMap.a, texel.a, finishInput.w);");
                    Emit("ao = mix(1.0,occlusionTexInput.sample(uv).g,finishInput.z);");
                    Emit("vec3 emissionMap = emissiveTexInput.sample(uv).rgb;");
                    ToLinear("emissionMap");
                    Emit("emissive *= emissionMap;");
                }
                Emit("vec3 basisN = normalize(system.getSurfaceNormalWorldSpace());");
                if(layout==2){
                    Texture("normalTex","Tangent normal");
                    // RG and DXT5nm (AG) share the same code. Scale XY
                    // after Z reconstruction to preserve Unity's bump scale.
                    Emit("vec4 bump = normalTexInput.sample(uv);");
                    Emit("vec2 xy = vec2(bump.r*bump.a,bump.g)*2.0-1.0;");
                    Emit("float nz = sqrt(max(1.0-dot(xy,xy),0.000001));");
                    Emit("basisN = basisN*nz + responseInput.x*(normalize(system.getSurfaceTangentWorldSpace())*xy.x + normalize(system.getSurfaceBitangentWorldSpace())*xy.y);");
                }
                if(baked){
                    Texture("bakeTex","Baked light");
                    Texture("bakeDir","Directionality");
                }
                ShadeForward(count,layer,fog,reflections,Texture,Emit,ToLinear,baked:baked,cookies:cookies,fixedExposure:fixedExposure);
            },parameters:keys.ToArray());
        }
    }
}
