// Filter objects follow Unity component order. Each active queue owns its
// own history, including simultaneous PlayOneShot calls on one source.
function polyAudioFilters(M,S,specs,space){
    const {clamp,len,sub}=M,f=Math.fround;
    const rate=48000,zone='AudioReverbZone',reverb='AudioReverbFilter';
    const zones=new Set(),rooms=new Map();
    const supports=t=>Object.prototype.hasOwnProperty.call(specs,t);
    const limits={
        room:[-10000,0],roomHF:[-10000,0],roomLF:[-10000,0],decayTime:[.1,20],decayHFRatio:[.1,2],
        reflections:[-10000,1000],reflectionsDelay:[0,.3],reverb:[-10000,2000],reverbDelay:[0,.1],
        HFReference:[1000,20000],LFReference:[20,1000],diffusion:[0,100],density:[0,100]
    };
    function attach(n,t,raw){
        // The built-in effects disallow a second copy of the same type.
        if(t!==zone&&(n.components[t]||!n.components.AudioListener&&!n.components.AudioSource))return null;
        const list=n.audioFilters||(n.audioFilters=[]),first=n.components[t],c=S.attach(n,t);
        if(first)n.components[t]=first;
        c.$enabled=raw?.enabled!==false;
        const a=c.$filter={...specs[t].values,...raw?.values};
        if(a.customCutoffCurve){
            const value=a.customCutoffCurve;
            a.customCutoffCurve=value.$curve?S.curves.decode(value):space.curve(value.keys);
        }
        list.push(c);
        if(t===zone)zones.add(c);
        return c;
    }
    function detach(c){
        const t=c.$type,n=c.$node,list=n.audioFilters,i=list.indexOf(c);
        if(i<0)return;
        list.splice(i,1);c.$dead=true;
        if(n.components[t]===c){
            const next=list.find(x=>x.$type===t);
            if(next)n.components[t]=next;else delete n.components[t];
        }
        if(t===zone){zones.delete(c);rooms.delete(c)}
    }
    function dispose(n){for(const c of n.audioFilters.slice())detach(c)}
    const snapshot=n=>n.audioFilters.map(c=>({kind:c.$type,enabled:c.$enabled,values:{...c.$filter}}));
    function call(c,name,args){
        const t=c.$type,a=c.$filter,key=name.slice(4),v=args[0],s=specs[t];
        if(name.startsWith('get_')){
            if(key==='customCutoffCurve')return space.curve(a[key]?.keys||[space.key(0,(a.cutoffFrequency-10)/21990)]);
            return a[key];
        }
        if(key==='customCutoffCurve'){
            if(!v)throw S.exception("Value cannot be null.",'System.ArgumentNullException');
            const valid=v.keys.filter(k=>Number.isFinite(k.time)&&Number.isFinite(k.value));
            if(!valid.length)return;
            const k=a[key]=space.curve(valid);
            a.cutoffFrequency=f(10+21990*clamp(k.keys[0].value));
        }else if(key==='reverbPreset'){
            if(v===s.custom)a.reverbPreset=v;
            else if(s.presets[v]){
                // In Unity the filter keeps the current dry level and
                // reflection delay when leaving User. The zone instead
                // applies the preset delay and keeps its own radii.
                const p=s.presets[v];
                for(const k of Object.keys(p)){
                    if(t===zone?(k==='minDistance'||k==='maxDistance'):
                        (k==='dryLevel'||k==='reflectionsDelay'))continue;
                    a[k]=p[k];
                }
            }
        }else if(t===zone){
            if(key==='minDistance'){a.minDistance=f(Math.max(0,v));a.maxDistance=Math.max(a.minDistance,a.maxDistance)}
            else if(key==='maxDistance')a.maxDistance=f(Math.max(a.minDistance,v));
            else a[key]=f(clamp(v,...limits[key]));
        }else if(t===reverb&&a.reverbPreset!==s.custom){
            // The standalone player keeps preset-controlled fields locked.
            return;
        }else if(key==='cutoffFrequency'&&t==='AudioLowPassFilter'){
            a.customCutoffCurve=null;
            a.cutoffFrequency=f(10+f(21990*f((clamp(v,10,22000)-10)/21990)));
        }else if(t==='AudioEchoFilter'&&key==='delay')a.delay=Math.trunc(Math.max(0,v));
        else a[key]=f(v);
    }
    const callback=c=>Number.isInteger(S.doc.types?.[c.$type]?.OnAudioFilterRead);
    function generator(c){
        const n=c.$node;
        return S.doc.voices.audioCallbacks&&!S.adapter.layoutOnly&&n.scripts?.some(x=>!x.$dead&&x.$enabled&&callback(x));
    }
    let empty,listener;
    function silence(){
        // A looping zero buffer lets a MonoBehaviour generate audio on
        // a source without assigning an AudioClip or exposing a fake clip.
        if(!empty)empty={$asset:true,$runtime:true,$silence:true,$type:'AudioClip',frequency:rate,channels:2,
            length:1/rate,samples:1,loadState:2,samplesData:new Float32Array(2)};
        return empty;
    }
    function listen(n,p){
        listener=n?.components.AudioListener?.$enabled?n:null;
        rooms.clear();
        if(!listener)return;
        for(const c of zones){
            const a=c.$filter;
            if(!c.$enabled||!a.reverbPreset||!S.active(c.$node))continue;
            const d=len(sub(S.world(c.$node).p,p));
            if(d>=a.maxDistance)continue;
            rooms.set(c,d<=a.minDistance?1:(a.maxDistance-d)/(a.maxDistance-a.minDistance));
        }
    }
    function renderCustom(c,data,size){
        if(!c.$running)return;
        const a=S.array(size,0);
        if(S.boxes)S.boxes.tag(a,'System.Single[]');
        for(let i=0;i<size;i++)a[i]=data[i];
        S.invoke(c,'OnAudioFilterRead',[a,2]);
        for(let i=0;i<size;i++)data[i]=Number.isFinite(a[i])?a[i]:0;
    }
    // Preserve each channel's delay state across variable queue sizes.
    // Transposed direct form II, with a shared set of coefficients.
    function pass(z,a,data,n,high,position){
        const curve=a.customCutoffCurve;
        const hz=curve?10+21990*S.curves.evaluate(curve,position):a.cutoffFrequency;
        const w=2*Math.PI*clamp(hz,10,22000)/rate;
        const q=clamp(high?a.highpassResonanceQ:a.lowpassResonanceQ,.1,10);
        const alpha=Math.sin(w)/(2*q),r=1/(1+alpha),c=Math.cos(w);
        const b0=.5*(1+(high?c:-c))*r,b1=(high?-2:2)*b0,a1=-2*c*r,a2=(1-alpha)*r;
        const m=z.poles||(z.poles=new Float64Array(4));
        for(let ch=0;ch<2;ch++){
            let p=m[ch],s=m[ch+2];
            for(let i=ch;i<2*n;i+=2){
                const x=data[i],y=b0*x+p;
                p=b1*x-a1*y+s;s=b0*x-a2*y;data[i]=y;
            }
            m[ch]=Number.isFinite(p)?p:0;m[ch+2]=Number.isFinite(s)?s:0;
        }
    }
    function distort(a,data,n){
        const k=clamp(a.distortionLevel)*.99;
        if(!k)return;
        const tension=2*k/(1-k);
        for(let i=0;i<2*n;i++){
            const x=data[i];
            data[i]=(1+tension)*x/(1+tension*Math.abs(x));
        }
    }
    function echo(z,a,data,n){
        const delay=2*Math.max(1,Math.round(rate*clamp(a.delay,0,5000)/1000));
        const decay=clamp(a.decayRatio),wet=clamp(a.wetMix),dry=clamp(a.dryMix);
        let memory=z.ring,head=z.head||0;
        if(memory?.length!==delay){
            const next=new Float32Array(delay);
            if(memory){
                const count=Math.min(delay,memory.length);
                for(let i=count;i>0;i--)next[delay-i]=memory[(head+memory.length-i)%memory.length];
            }
            memory=z.ring=next;head=0;
        }
        for(let i=0;i<2*n;i++){
            const y=memory[head],x=data[i];
            memory[head]=x+decay*y;
            data[i]=x*dry+y*wet;
            if(++head===delay)head=0;
        }
        z.head=head;
    }
    function chorus(z,a,data,n){
        // Three fractional stereo delay taps, one third of a cycle apart.
        const b=z.ring||(z.ring=new Float32Array(2*8192));
        const wet=[clamp(a.wetMix1),clamp(a.wetMix2),clamp(a.wetMix3)],dry=clamp(a.dryMix);
        const center=clamp(a.delay,.1,100)*rate/1000,swing=clamp(a.depth)*Math.min(center-1,rate*.02);
        let t=z.phase||0,head=z.head||0;
        const step=2*Math.PI*clamp(a.rate,0,20)/rate;
        for(let i=0;i<2*n;i+=2){
            const left=b[head*2]=data[i],right=b[head*2+1]=data[i+1];
            let l=dry*left,r=dry*right;
            for(let j=0;j<3;j++){
                if(!wet[j])continue;
                const pos=head+8192-center-swing*Math.sin(t+j*2*Math.PI/3);
                const base=Math.floor(pos),blend=pos-base,first=2*(base&8191),second=2*((base+1)&8191);
                l+=wet[j]*(b[first]+blend*(b[second]-b[first]));
                r+=wet[j]*(b[first+1]+blend*(b[second+1]-b[first+1]));
            }
            data[i]=l;data[i+1]=r;
            head=(head+1)&8191;t+=step;
        }
        z.phase=t%(2*Math.PI);z.head=head;
    }
    // Early stereo reflections feed a four-line feedback delay network.
    // Each lane decays by 60 dB in decayTime seconds. A frequency split
    // allows the high bands to decay separately. These are Lens filters,
    // with an impulse response specific to the bridge.
    const db=x=>x<=-10000?0:Math.pow(10,clamp(x,-10000,2000)/2000);
    const coeff=hz=>1-Math.exp(-2*Math.PI*hz/rate);
    function room(z,a,data,n,send,external){
        if(!a.reverbPreset)return;
        const dry=external?1:db(a.dryLevel),gain=db(a.room)*send;
        const early=gain*db(a.reflectionsLevel??a.reflections),late=gain*db(a.reverbLevel??a.reverb);
        const predelay=Math.round(rate*clamp(a.reflectionsDelay,0,.3));
        const onset=predelay+Math.round(rate*clamp(a.reverbDelay,0,.1));
        const density=.25+.75*clamp(a.density*.01),mix=clamp(a.diffusion*.01)*.5;
        const lowCut=coeff(clamp(a.lfReference??a.LFReference,20,1000)),lf=db(a.roomLF);
        const hiCut=coeff(clamp(a.hfReference??a.HFReference,1000,20000)),hf=db(a.roomHF);
        const decay=clamp(a.decayTime,.1,20)*rate,hfDecay=decay*clamp(a.decayHFRatio,.1,2);
        if(!z.network){
            z.network=new Float32Array(32768*2+4096*4);
            z.band=new Float64Array(8);z.head=0;
            z.lane=new Float64Array(4);z.offset=new Int32Array(4);
            z.feedback=new Float64Array(4);z.bright=new Float64Array(4);
        }
        const ring=z.network,m=z.band,y=z.lane,d=z.offset,g=z.feedback,h=z.bright;
        for(let i=0;i<4;i++){
            d[i]=Math.round([1103,1427,1877,2311][i]*density)|1;
            g[i]=Math.pow(.001,d[i]/decay);h[i]=Math.pow(.001,d[i]/hfDecay);
        }
        let t=z.head;
        for(let i=0;i<2*n;i+=2){
            const at=(t&32767)*2,pre=((t-predelay)&32767)*2,feed=((t-onset)&32767)*2;
            for(let j=0;j<2;j++){
                const x=data[i+j];
                const lo=m[j]+=lowCut*(x-m[j]),hi=m[j+2]+=hiCut*(x-m[j+2]);
                ring[at+j]=hi+lo*(lf-1)+(x-hi)*hf;
            }
            let sum=0;
            for(let j=0;j<4;j++){
                const v=ring[65536+4096*j+((t-d[j])&4095)];
                const damp=m[4+j]+=hiCut*(v-m[4+j]);
                sum+=y[j]=damp*g[j]+(v-damp)*h[j];
            }
            // Interpolate between the identity and an energy-preserving
            // Householder reflection. Different input signs decorrelate
            // the left and right responses even for a mono source.
            const left=ring[feed],right=ring[feed+1],shift=sum*mix;
            const base=65536+(t&4095);
            ring[base]=left+y[0]-shift;
            ring[base+4096]=right+y[1]-shift;
            ring[base+8192]=-right+y[2]-shift;
            ring[base+12288]=left+y[3]-shift;
            data[i]=data[i]*dry+ring[pre]*early+late*(left+.5*(y[0]+y[2]));
            data[i+1]=data[i+1]*dry+ring[pre+1]*early+late*(right+.5*(y[1]+y[3]));
            t=(t+1)&32767;
        }
        z.head=t;
    }
    function process(slot,data,n,seek=false){
        const source=slot.source,sound=source.sound,node=source.$node;
        if(!n||!node||node.dead)return;
        const states=slot.filterState||(slot.filterState=new Map());
        if(seek)states.clear();
        const token=slot.filterFrame=(slot.filterFrame||0)+1;
        function state(c){
            let z=states.get(c);
            if(!z)states.set(c,z={});
            z.frame=token;
            return z;
        }
        function chain(owner){
            if(!owner.audioFilters&&!S.doc.voices.audioCallbacks)return;
            const order=S.candidates(owner,'Component',true);
            if(!order)return;
            const fraction=sound.maxDistance>0?clamp((sound.output?.distance||0)/sound.maxDistance):1;
            for(const c of order){
                if(!c.$enabled||c.$dead)continue;
                const a=c.$filter;
                if(!a){
                    if(callback(c))renderCustom(c,data,n*2);
                    continue;
                }
                switch(c.$type){
                    case 'AudioLowPassFilter':pass(state(c),a,data,n,false,fraction);break;
                    case 'AudioHighPassFilter':pass(state(c),a,data,n,true,fraction);break;
                    case 'AudioChorusFilter':chorus(state(c),a,data,n);break;
                    case 'AudioDistortionFilter':distort(a,data,n);break;
                    case 'AudioEchoFilter':echo(state(c),a,data,n);break;
                    case 'AudioReverbFilter':room(state(c),a,data,n,1,false);break;
                }
            }
        }
        if(!sound.bypassEffects)chain(node);
        const send=sound.output?.reverb??sound.reverbZoneMix;
        if(rooms.size&&send>0&&!sound.bypassReverbZones){
            // Each zone receives the unchanged source, including in overlaps.
            if(!slot.dry||slot.dry.length<data.length){
                slot.dry=new Float32Array(data.length);
                slot.wet=new Float32Array(data.length);
            }
            const {dry,wet}=slot;
            dry.set(data);
            for(const [c,gain] of rooms){
                if(c.$dead||!c.$enabled)continue;
                wet.set(dry);
                room(state(c),c.$filter,wet,n,send*gain,true);
                for(let i=0;i<n*2;i++)data[i]+=wet[i]-dry[i];
            }
        }
        if(listener&&listener!==node&&!sound.bypassListenerEffects)chain(listener);
        for(const [c,z] of states)if(z.frame!==token||c.$dead)states.delete(c);
        // A bad custom sample must not poison the host output or a later
        // analysis window. Intermediate effects retain headroom until here.
        for(let i=0;i<n*2;i++){
            const v=data[i];
            if(!Number.isFinite(v))data[i]=0;
            else if(v>1||v< -1)data[i]=v>0?1:-1;
        }
    }
    return {supports,attach,detach,dispose,snapshot,call,listen,process,generator,silence};
}
