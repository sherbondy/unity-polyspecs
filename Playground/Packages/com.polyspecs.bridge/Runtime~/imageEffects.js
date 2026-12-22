// Authored effects on Built-in Render Pipeline cameras. Resolve the
// installed package's parameter defaults and layer mask before compiling
// a color pass. A shared profile never stores the last camera's weights.
function polyImageEffects(M,S,settings,sorted,localWeight,compose){
    const {clamp}=M;
    const {profiles,defaults}=settings;
    function layer(n,remap){
        const row=n.raw.imageLayer;
        const c=n.imageLayer=S.attach(n,'Rendering.PostProcessing.PostProcessLayer');
        c.$enabled=row.enabled!==false;c.mask=row.mask|0;
        c.trigger=remap?.[row.trigger]||row.trigger||0;
    }
    const off=Object.freeze({});
    const channelNames=['red','green','blue'];
    function interpolate(a,b,t){
        if(t>=1||a==null)return b;
        if(Array.isArray(a))return a.map((v,i)=>v+(b[i]-v)*t);
        if(typeof a==='number')return a+(b-a)*t;
        return b;
    }
    function blend(out,name,values,t){
        const item=out[name]||(out[name]={...defaults[name]});
        for(const k of Object.keys(values)){
            const v=values[k];
            if(k==='mode'||k==='gradingMode'||k==='tonemapper'||typeof v==='boolean'||typeof v==='string'){
                item[k]=v;
            }else if(k.endsWith('Curve')){
                const base=item[k]||v.map((_,i)=>k.includes('Vs')?.5:i/128);
                item[k]=interpolate(base,v,t);
            }else item[k]=interpolate(item[k],v,t);
        }
    }
    function compile(n,state){
        const active=k=>state[k]?.enabled?state[k]:off;
        const bloom=active('Bloom'),grain=active('Grain'),lens=active('LensDistortion');
        const vignette=active('Vignette'),chromatic=active('ChromaticAberration');
        const grade=active('ColorGrading');
        const vig=vignette.mode===1?off:vignette,grading=grade.gradingMode===2?off:grade;
        const ldr=grading.gradingMode===0,hdr=grading.gradingMode===1;
        const tone=hdr&&grading.tonemapper<=2?grading.tonemapper:0;
        const lut=ldr&&grading.ldrLut;
        const mix={};
        for(const one of channelNames)for(const two of ['Red','Green','Blue']){
            const key=one+'Out'+two+'In';
            const k='mixer'+key[0].toUpperCase()+key.slice(1);
            mix[key]=grading[k]??(one===two.toLowerCase()?100:0);
        }
        const curves={};
        for(const lane of ['master','red','green','blue','hueVsHue','hueVsSat','satVsSat','lumVsSat']){
            const data=grading[lane+'Curve'];
            curves[lane]={value:data?{table:data}:null};
        }
        const white=M.q(1,1,1,0),gray=M.color(.5,.5,.5,1);
        const rgba=a=>a?M.color(...a):M.color(1,1,1,1);
        const vector=a=>a?M.q(...a):white;
        const lensAmount=(lens.intensity||0)*.01,fx=lens.intensityX??1,fy=lens.intensityY??1;
        const intensity=bloom.intensity>0?Math.pow(2,bloom.intensity*.1)-1:0;
        const level=grain.intensity||0;
        if(!intensity&&!level&&!lensAmount&&!vig.intensity&&!chromatic.intensity&&grading===off)return null;
        return compose(n,{
            classic:true,grade:grading!==off,filter:rgba(grading.colorFilter),tone,mix,curves,
            exposure:ldr?Math.max(0,1+(grading.brightness||0)*.01):Math.pow(2,grading.postExposure||0),
            contrast:grading.contrast||0,saturation:grading.saturation||0,hue:grading.hueShift||0,
            temperature:grading.temperature||0,tint:grading.tint||0,
            center:vig.center?M.v2(...vig.center):M.v2(.5,.5),edge:vig.color?rgba(vig.color):M.color(0,0,0,1),
            vignette:vig.intensity||0,smoothness:vig.smoothness??.2,rounded:!!vig.rounded,roundness:vig.roundness??1,
            shadows:white,midtones:white,highlights:white,ranges:[0,.3,.55,1],
            lift:vector(grading.lift),gamma:vector(grading.gamma),gain:vector(grading.gain),
            dark:gray,bright:gray,split:0,splitOn:false,
            offsetX:lens.centerX||0,offsetY:lens.centerY||0,fx,fy,amount:lensAmount,scale:lens.scale||1,
            lensOn:lensAmount!==0&&(fx>0||fy>0),chromatic:chromatic.intensity||0,
            grain:level,response:grain.lumContrib??.8,threshold:bloom.threshold??1,bloom:intensity,
            scatter:clamp(((bloom.diffusion??7)-1)*.125),limit:Math.pow(bloom.clamp??65472,2.2),
            glow:rgba(bloom.color),knee:bloom.softKnee??.5,panini:0,crop:0,
            lookup:lut||null,contribution:lut?(grading.ldrLutContribution??1):0
        });
    }
    function camera(n){
        const layer=n.imageLayer;
        if(!layer?.$enabled||layer.$dead||!layer.mask)return null;
        const trigger=S.map[layer.trigger];
        const point=trigger&&!trigger.dead?S.world(trigger).p:null;
        const last=layer.last,values=[];
        for(const item of sorted(layer.mask)){
            if(!(item.effects>=0)||item.weight<=0||!item.isGlobal&&!point)continue;
            // Built-in stack measures half the world displacement before
            // squaring. SRP volume distance is in world units.
            const weight=clamp(item.weight)*(item.isGlobal?1:localWeight(item,point,.25));
            if(weight>0)values.push(item.effects,weight);
        }
        if(last&&last.length===values.length&&values.every((x,i)=>x===last[i])){
            const p=layer.params;
            if(p&&p[77]&&p[79]!==S.time.frameCount%256){
                const next=Object.assign(p.slice(),{curves:p.curves,lookup:p.lookup,amount:p.amount});
                next[79]=S.time.frameCount%256;
                return layer.params=next;
            }
            return p;
        }
        const state=Object.create(null);
        for(let i=0;i<values.length;i+=2){
            const profile=profiles[values[i]];
            for(const key of Object.keys(profile))blend(state,key,profile[key],values[i+1]);
        }
        layer.last=values;
        return layer.params=compile(n,state);
    }
    return {camera,layer};
}
