using System;

namespace PolySpecs.Editor
{
    public static partial class LensBuild
    {
        // Names and order match the per-camera buffer in postProcessing.js.
        const int VolumeRows = 23;

        // Compose the inverse lens and Panini maps at each color tap.
        // Panini compresses the horizontal ray by
        // (1+d)/(1+d*sqrt(1+x*x)). Invert its quadratic for the source UV.
        static void WarpUV(Action<string> emit,string output,string input)
        {
            emit($"vec2 {output}={input};");
            emit("if(pp0Input.w>0.5 && pp18Input.w!=0.0){");
            emit($"{output}=({output}-0.5)*pp18Input.z+0.5;");
            emit($"vec2 delta=pp17Input.zw*({output}-0.5-pp17Input.xy);");
            emit("float distanceFromCenter=max(0.0001,length(delta));");
            emit("float amount=distanceFromCenter*pp18Input.y;");
            emit("float angle=distanceFromCenter*pp18Input.x;");
            emit("float factor=pp18Input.w>0.0?tan(angle)/amount:atan(amount)/angle;");
            emit($"{output}=clamp({output}+delta*(factor-1.0),vec2(0.0),vec2(1.0));");
            emit("}");
            emit("if(pp0Input.w>0.5 && pp22Input.x>0.0){");
            emit($"vec2 ray=({output}*2.0-1.0)*pp22Input.z;");
            emit("float d=pp22Input.x;");
            emit("float k=1.0+d;");
            emit("float w=ray.x*pp22Input.y;");
            emit("float stretch=(k+d*sqrt(k*k+(1.0-d*d)*w*w))/max(k*k-d*d*w*w,0.000001);");
            emit($"{output}=clamp(0.5+0.5*ray*stretch,vec2(0.0),vec2(1.0));");
            emit("}");
            emit($"{output}=ppWindowInput.xy+({output}-0.5)*ppWindowInput.zw;");
        }

        static void VolumeCoordinates(Action<string> emit)
        {
            emit("vec2 puv=(originUV-ppWindowInput.xy)/ppWindowInput.zw+0.5;");
            WarpUV(emit,"viewportUV","puv");
            emit("originUV=viewportUV;");
        }

        static void VolumeNeighbors(Action<string> emit,Action<string> decode)
        {
            emit("if(pp0Input.w>0.5 && pp19Input.x>0.0){");
            emit("vec2 dC=2.0*puv-1.0;");
            emit("vec2 shift=dC*dot(dC,dC)*(pp19Input.x/3.0);");
            WarpUV(emit,"tapG","puv-shift");
            WarpUV(emit,"tapB","puv-2.0*shift");
            emit("vec4 chromaticG=baseTexture.sample(clamp(tapG,vec2(0.0),vec2(1.0)));");
            emit("vec4 chromaticB=baseTexture.sample(clamp(tapB,vec2(0.0),vec2(1.0)));");
            decode("chromaticG");
            decode("chromaticB");
            emit("pixel.gb=vec2(chromaticG.g,chromaticB.b);");
            emit("}");
        }

        static void VolumeBloom(Action<string> emit,Action<string> linearize)
        {
            // Single-pass soft bloom on the resolved scene texture. This
            // does not allocate the URP mip pyramid on mobile hardware.
            emit("if(pp0Input.w>0.5 && pp20Input.y>0.0){");
            emit("vec2 haloStep=ppExtentInput.xy*(1.0+3.0*pp20Input.z);");
            emit("vec3 halo=vec3(0.0);");
            emit("float softness=max(0.0,0.5*(pp21Input.w+1.0)*pp20Input.x);");
            for(int i=0;i<9;i++)
            {
                string tap="glow"+i;
                emit($"vec4 {tap}=baseTexture.sample(clamp(originUV+vec2({i%3-1}.0,{i/3-1}.0)*haloStep,vec2(0.0),vec2(1.0)));");
                linearize(tap);
                emit($"{tap}.rgb=min({tap}.rgb,vec3(pp20Input.w));");
                emit($"float p{i}=max({tap}.r,max({tap}.g,{tap}.b));");
                emit($"float knee{i}=clamp(p{i}-pp20Input.x+softness,0.0,2.0*softness);");
                emit($"float brightness{i}=max(p{i}-pp20Input.x,knee{i}*knee{i}/(4.0*softness+0.0001));");
                int w=(i%3==1?2:1)*(i/3==1?2:1);
                emit($"halo+={tap}.rgb*(brightness{i}/max(p{i},0.0001))*{w}.0;");
            }
            emit("grade.rgb+=halo*pp21Input.xyz*(pp20Input.y*0.0625);");
            emit("}");
        }

        // The grading table stores the blue slices in tiles. All Unity
        // table sizes (16–65) fit a single small target per active view.
        static void GradeSurface(string assets,string presets,bool wide)
        {
            var parameters=new System.Collections.Generic.List<string>();
            for(int i=0;i<=16;i++)if(i!=3&&i!=4)parameters.Add("pp"+i);
            PanelSurface(assets,presets,"gradeTable",9470,(texture,emit)=>{
                emit("vec2 pix=system.getSurfaceUVCoord0()*colorInput1.xy;");
                emit("vec2 tiles=floor(pix);");
                emit("vec2 rg=floor(fract(pix)*colorInput1.z);");
                emit("float b=min(colorInput1.z-1.0,tiles.x+tiles.y*colorInput1.x);");
                emit("vec3 rgb=vec3(rg,b)/(colorInput1.z-1.0);");
                emit("vec3 lumW=vec3(0.2126729,0.7151522,0.0721750);");
                if(wide)emit("rgb=(exp2((rgb-0.386036)/0.0734997)-0.047996)/5.555556;");
                // Chromatic adaptation in LMS followed by contrast in LogC.
                emit("vec3 lms=pp2Input.xyz*vec3(dot(rgb,vec3(0.390405,0.549941,0.00892632)),dot(rgb,vec3(0.0708416,0.963172,0.00135775)),dot(rgb,vec3(0.0231082,0.128021,0.936245)));");
                emit("rgb=vec3(dot(lms,vec3(2.85847,-1.62879,-0.024891)),dot(lms,vec3(-0.210182,1.15820,0.000324281)),dot(lms,vec3(-0.041812,-0.118169,1.06867)));");
                if(wide)
                {
                    emit("if(pp2Input.w>1.5){");
                    emit("vec3 ac=max("+ToAP0+",vec3(0.0));");
                    // Invert the log segment at 2^-15 using the linear
                    // toe. A zero input stays finite at maximum contrast.
                    emit("vec3 logValue=log2(max(ac,0.5*ac+0.000015258789));");
                    emit("ac=exp2((logValue+2.4739)*pp0Input.y-2.4739);");
                    emit("ac=min(2.0*ac-0.000030517578,ac);");
                    emit("rgb="+ToAP1+";");
                    emit("lumW=vec3(0.27222872,0.67408177,0.05368952);");
                    emit("}else");
                }
                emit("if(pp0Input.y!=1.0){");
                emit("vec3 lg=log2(max(5.555556*rgb+0.047996,vec3(0.000001)))*0.0734997+0.386036;");
                emit("rgb=(exp2(((lg-0.4135884)*pp0Input.y+0.0275524)/0.0734997)-0.047996)/5.555556;");
                emit("}");
                emit("rgb=max(rgb*pp1Input.xyz,vec3(0.0));");
                emit("if(pp16Input.w>0.5){");
                emit("vec3 perceptual=pow(rgb,vec3(0.45454545));");
                emit("float tintWeight=clamp(dot(min(perceptual,vec3(1.0)),lumW)+pp15Input.w,0.0,1.0);");
                for(int i=0;i<2;i++)
                {
                    string y="tone"+i;
                    string tint=i==0?"(1.0-tintWeight)":"tintWeight";
                    emit($"vec3 {y}=mix(vec3(0.5),pp{15+i}Input.xyz,{tint});");
                    emit($"perceptual=mix(perceptual-(1.0-2.0*{y})*perceptual*(1.0-perceptual),perceptual+(2.0*{y}-1.0)*(sqrt(max(perceptual,vec3(0.0)))-perceptual),step(vec3(0.5),{y}));");
                }
                emit("rgb=pow(max(perceptual,vec3(0.0)),vec3(2.2));");
                emit("}");
                emit("rgb=vec3(dot(rgb,pp5Input.xyz),dot(rgb,pp6Input.xyz),dot(rgb,pp7Input.xyz));");
                emit("float brightness=dot(rgb,lumW);");
                emit("float darks=1.0-smoothstep(pp11Input.x,max(pp11Input.x+0.00001,pp11Input.y),brightness);");
                emit("float lights=smoothstep(pp11Input.z,max(pp11Input.z+0.00001,pp11Input.w),brightness);");
                emit("rgb*=darks*pp8Input.xyz+(1.0-lights-darks)*pp9Input.xyz+lights*pp10Input.xyz;");
                emit("rgb=rgb*pp14Input.xyz+pp12Input.xyz;");
                emit("rgb=sign(rgb)*pow(abs(rgb),pp13Input.xyz);");
                // Reconstruct both bytes of the four YRGB and four HSV
                // curves from the same 128-sample texture at texel centers.
                void Curve(string name,string pos,int lane)
                {
                    string high=lane<4?"0.125":"0.375";
                    string low=lane<4?"0.625":"0.875";
                    char channel="rgba"[lane%4];
                    emit($"float {name}T=clamp({pos},0.00390625,0.99609375);");
                    emit($"float {name}H=baseTexture.sample(vec2({name}T,{high})).{channel};");
                    emit($"float {name}L=baseTexture.sample(vec2({name}T,{low})).{channel};");
                    emit($"float {name}=clamp((256.0*{name}H+{name}L)*(4.0/257.0)-1.0,0.0,1.0);");
                }
                emit("float hi=max(rgb.r,max(rgb.g,rgb.b));");
                emit("float lo=min(rgb.r,min(rgb.g,rgb.b));");
                emit("float spread=max(hi-lo,0.000001);");
                emit("float channelHue=hi==rgb.r?(rgb.g-rgb.b)/spread:(hi==rgb.g?2.0+(rgb.b-rgb.r)/spread:4.0+(rgb.r-rgb.g)/spread);");
                emit("float hue=fract(channelHue/6.0);");
                Curve("byHue","hue",5);
                Curve("bySat","(hi-lo)/max(hi,0.000001)",6);
                Curve("byLum","dot(rgb,lumW)",7);
                Curve("turn","hue+pp1Input.w",4);
                emit("vec3 wheel=abs(fract(hue+pp1Input.w+turn-0.5+vec3(0.0,0.66666667,0.33333333))*6.0-3.0)-1.0;");
                emit("rgb=vec3(lo)+(hi-lo)*clamp(wheel,vec3(0.0),vec3(1.0));");
                emit("float grey=dot(rgb,lumW);");
                emit("rgb=vec3(grey)+(rgb-grey)*(pp0Input.z*8.0*byHue*bySat*byLum);");
                if(wide)emit("rgb/=1.0+max(rgb.r,max(rgb.g,rgb.b));");
                for(int i=0;i<3;i++)
                {
                    string channel="rgb"[i].ToString();
                    Curve("master"+i,"rgb."+channel+"+0.00390625",0);
                    Curve("individual"+i,"master"+i+"+0.00390625",i+1);
                    emit($"rgb.{channel}=individual{i};");
                }
                if(wide)
                {
                    emit("rgb=max(rgb/max(0.0001,1.0-max(rgb.r,max(rgb.g,rgb.b))),vec3(0.0));");
                    ToneCurve(emit,true);
                }
                emit("result=vec4(rgb,1.0);");
            },parameters:parameters.ToArray());
        }

        // The camera resolve gets display RGB. HDR grading works in a
        // logarithmic cube. Its tone and look transforms straddle the cube
        // in the opposite order from LDR grading.
        static void ToneCurve(Action<string> emit,bool ap1)
        {
            emit("if(pp2Input.w>0.5 && pp2Input.w<1.5){");
            emit("vec3 xFilm=min(rgb,vec3(435.0))*1.3133861;");
            emit("rgb=1.3133861*((xFilm*(0.2*xFilm+0.0696)+0.00544)/(xFilm*(0.2*xFilm+0.29)+0.0816)-0.06666667);");
            emit("}");
            emit("if(pp2Input.w>1.5){");
            // AP0 for the glow and red rolloff. Collapse chromatic
            // adaptation and the Rec.709 output transform into one matrix.
            if(ap1)emit("vec3 ac=vec3(dot(rgb,vec3(0.69545224,0.14067870,0.16386906)),dot(rgb,vec3(0.04479456,0.85967112,0.09553432)),dot(rgb,vec3(-0.00552588,0.00402521,1.00150067)));");
            else emit("vec3 ac="+ToAP0+";");
            emit("float acHigh=max(0.0001,max(ac.r,max(ac.g,ac.b)));");
            emit("float acSat=1.0-max(0.0001,min(ac.r,min(ac.g,ac.b)))/acHigh;");
            emit("vec3 deltaC=ac-ac.gbr;");
            emit("float yc=(ac.r+ac.g+ac.b+1.75*sqrt(0.5*dot(deltaC,deltaC)))/3.0;");
            emit("float gate=max(0.0,1.0-2.5*abs(acSat-0.4));");
            emit("float glow=0.025*(1.0+sign(acSat-0.4)*(1.0-gate*gate));");
            emit("ac*=1.0+glow*clamp(0.08/max(0.0001,yc)-0.5,0.0,1.0);");
            emit("float redAngle=abs(atan(1.7320508*(ac.g-ac.b),2.0*ac.r-ac.b-ac.g+0.0000001));");
            emit("float redShape=smoothstep(0.0,1.0,1.0-redAngle*0.84882636);");
            emit("ac.r=mix(ac.r,0.03,0.18*acSat*redShape*redShape);");
            emit("vec3 sceneColor=max("+ToAP1+",vec3(0.0));");
            emit("vec3 primaryY=vec3(0.27222872,0.67408177,0.05368952);");
            emit("vec3 cFilm=mix(vec3(dot(primaryY,sceneColor)),sceneColor,0.96);");
            emit("cFilm=(cFilm*(cFilm+0.0245786)-0.000090537)/(cFilm*(cFilm*0.983729+0.432951)+0.238081);");
            emit("cFilm*=pow(max(dot(primaryY,cFilm),0.000001),-0.0189);");
            emit("cFilm=mix(vec3(dot(primaryY,cFilm)),cFilm,0.93);");
            emit("rgb=vec3(dot(cFilm,vec3(1.70505,-0.62179,-0.08326)),dot(cFilm,vec3(-0.13026,1.14080,-0.01055)),dot(cFilm,vec3(-0.02400,-0.12897,1.15297)));");
            emit("}");
        }

        const string ToAP0="vec3(dot(rgb,vec3(0.4397010,0.3829780,0.1773350)),dot(rgb,vec3(0.0897923,0.8134230,0.0967616)),dot(rgb,vec3(0.0175440,0.1115440,0.8707040)))";
        const string ToAP1="vec3(dot(ac,vec3(1.45143932,-0.23651075,-0.21492857)),dot(ac,vec3(-0.07655377,1.17622970,-0.09967593)),dot(ac,vec3(0.00831615,-0.00603245,0.99771630)))";

        static void Look(Action<string> emit)
        {
            emit("rgb=clamp(rgb,vec3(0.0),vec3(1.0));");
            emit("if(ppGridInput.w>0.0){");
            emit("vec3 displaySpace=mix(12.92*rgb,1.055*pow(rgb,vec3(0.416666667))-0.055,step(vec3(0.0031308),rgb));");
            emit("vec3 coords=displaySpace*(ppGridInput.z-1.0);");
            emit("vec2 dims=vec2(ppGridInput.z*ppGridInput.z,ppGridInput.z);");
            emit("vec2 fromCell=coords.rg+0.5+vec2(floor(coords.b)*ppGridInput.z,0.0);");
            emit("vec2 toCell=coords.rg+0.5+vec2(ceil(coords.b)*ppGridInput.z,0.0);");
            emit("vec3 lookup=mix(ppUserInput.sample(fromCell/dims).rgb,ppUserInput.sample(toCell/dims).rgb,fract(coords.b));");
            emit("displaySpace=mix(displaySpace,lookup,ppGridInput.w);");
            emit("rgb=mix(displaySpace/12.92,pow((displaySpace+0.055)/1.055,vec3(2.4)),step(vec3(0.04045),displaySpace));");
            emit("}");
        }

        static void VolumeColor(Action<string> emit,bool wide)
        {
            emit("if(pp0Input.w>0.5){");
            emit("vec3 rgb=max(grade.rgb,vec3(0.0));");
            emit("vec3 lumW=vec3(0.2126729,0.7151522,0.0721750);");
            emit("vec2 offsetV=(viewportUV-pp3Input.xy)*pp3Input.z;");
            emit("offsetV.x*=mix(1.0,ppExtentInput.z,pp4Input.w);");
            emit("if(pp22Input.w>0.0) offsetV=pow(clamp(abs(offsetV),vec2(0.0),vec2(1.0)),vec2(pp22Input.w));");
            emit("float falloffV=pow(clamp(1.0-dot(offsetV,offsetV),0.0,1.0),max(0.0001,pp3Input.w));");
            emit("rgb*=mix(pp4Input.xyz,vec3(1.0),falloffV)*pp0Input.x;");
            emit("if(pp22Input.w>0.0) grade.a=mix(1.0,grade.a,falloffV);");
            emit("if(pp0Input.w<1.5){");
            if(wide)
                emit("rgb=clamp(0.0734997*log2(max(rgb*5.555556+0.047996,vec3(0.000001)))+0.386036,vec3(0.0),vec3(1.0));");
            else
            {
                ToneCurve(emit,false);
                Look(emit);
            }
            emit("vec3 lattice=rgb*(ppGridInput.z-1.0);");
            emit("float nearBlue=floor(lattice.b);");
            emit("float farBlue=min(nearBlue+1.0,ppGridInput.z-1.0);");
            emit("vec2 cell=(lattice.rg+0.5)/ppGridInput.z;");
            emit("vec2 origin0=vec2(mod(nearBlue,ppGridInput.x),floor(nearBlue/ppGridInput.x));");
            emit("vec2 origin1=vec2(mod(farBlue,ppGridInput.x),floor(farBlue/ppGridInput.x));");
            emit("vec3 first=ppLutInput.sample((origin0+cell)/ppGridInput.xy).rgb;");
            emit("vec3 second=ppLutInput.sample((origin1+cell)/ppGridInput.xy).rgb;");
            emit("rgb=mix(first,second,lattice.b-nearBlue);");
            if(wide)Look(emit);
            emit("}");
            emit("float grey=dot(rgb,lumW);");
            emit("if(pp19Input.y>0.0){");
            emit("vec3 h=fract(vec3(puv.xyx+pp19Input.w)*vec3(0.1031,0.11369,0.13787)*517.0);");
            emit("h+=dot(h,h.yzx+19.19);");
            emit("float noise=fract((h.x+h.y)*h.z)-0.5;");
            emit("rgb+=noise*pp19Input.y*min(rgb,vec3(1.0))*mix(1.0,1.0-clamp(grey,0.0,1.0),pp19Input.z);");
            emit("}");
            emit("grade.rgb=rgb;");
            emit("}");
        }
    }
}
