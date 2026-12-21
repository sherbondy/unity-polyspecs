// Each mixer owns a dense bank of controls. Snapshot automation and
// script overrides advance independently, including while a source is idle.
function polyAcoustics(M,S,mixers,groups){
    const {clamp,len,v,sub,inv,rotate}=M;
    const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
    const invalid=message=>{throw S.exception(message,'System.ArgumentException')};
    const pending=new Set(),fading=new Set(),listeners=new Set();
    function apply(m){
        for(const name of m.exposed){
            const k=m.parameters[name];
            if(!m.locked[k])m.values[name]=m.control[k];
        }
        for(const g of m.groups){
            const blocked=g.mute||g.isolated;
            g.gain=blocked?0:Math.pow(10,m.control[g.volume]*.05);
            g.rate=m.control[g.pitch];
        }
    }
    for(let i=0;i<mixers.length;i++){
        const m=mixers[i],doc=S.doc.mixers[i];
        if(!doc.controls)continue;
        const params=doc.parameters;
        m.parameters=params;
        m.exposed=Object.keys(params);
        m.updateMode=doc.updateMode;
        m.outputAudioMixerGroup=doc.output?groups[doc.output.$group]:null;
        m.locked=new Uint8Array(doc.controls.length);
        m.snapshots=doc.snapshots.map((p,id)=>{
            const data=Float32Array.from(doc.controls);
            for(let j=0;j<p.changes.length;j+=2)data[p.changes[j]]=p.changes[j+1];
            return {$type:'Audio.AudioMixerSnapshot',$asset:true,audioMixer:m,id,name:p.name,data,easing:p.easing};
        });
        m.baseline=m.snapshots[doc.start].data.slice();
        m.control=m.baseline.slice();
        const solo=m.groups.filter(g=>g.solo);
        for(const g of m.groups){
            g.up=groups[g.parent]||null;
            g.isolated=solo.length>0;
        }
        // Solo keeps both the output path and the descendants of a group.
        for(const picked of solo){
            for(let g=picked;g;g=g.up)g.isolated=false;
            for(const g of m.groups)for(let p=g.up;p;p=p.up)if(p===picked)g.isolated=false;
        }
        apply(m);
    }
    function fade(m,states,weights,duration){
        if(!states||!weights||states.length!==weights.length)invalid("Number of snapshots and weights must match.");
        if(!states.length)return;
        let sum=0,largest=-1,selected;
        for(let i=0;i<states.length;i++){
            if(!states[i]||states[i].audioMixer!==m)invalid("Every snapshot must belong to this mixer.");
            if(!Number.isFinite(weights[i]))invalid("Non-finite weight.");
            if(weights[i]>largest){largest=weights[i];selected=states[i]}
            sum+=Math.max(0,weights[i]);
        }
        const n=m.control.length,goal=new Float32Array(n),mode=new Uint8Array(n);
        if(sum>0)for(let i=0;i<states.length;i++){
            const k=Math.max(0,weights[i])/sum,d=states[i].data;
            for(let j=0;j<n;j++)goal[j]+=d[j]*k;
        }
        const easing=selected?.easing||[];
        for(let i=0;i<easing.length;i+=2)mode[easing[i]]=easing[i+1];
        m.fade={from:m.baseline.slice(),goal,mode,duration:Math.max(0,duration),elapsed:0};
        fading.add(m);
    }
    function shape(mode,t){
        if(mode===1)return t*t*(3-2*t);
        if(mode===2)return t*t;
        if(mode===3)return Math.sqrt(t);
        if(mode===4)return 1;
        if(mode===5)return +(t>=1);
        return t;
    }
    function advance(dt){
        for(const m of fading){
            const f=m.fade;
            f.elapsed+=m.updateMode?dt:S.time.deltaTime;
            const t=f.duration?clamp(f.elapsed/f.duration):1;
            for(let j=0;j<f.goal.length;j++){
                const k=shape(f.mode[j],t);
                if(f.mode[j]===6&&t<1){
                    const a=Math.pow(10,.05*f.from[j]),b=Math.pow(10,.05*f.goal[j]);
                    m.baseline[j]=20*Math.log10(a+(b-a)*k);
                }else m.baseline[j]=k===1?f.goal[j]:f.from[j]+(f.goal[j]-f.from[j])*k;
            }
            if(t===1){fading.delete(m);m.fade=null}
            pending.add(m);
        }
        for(const m of pending){
            for(let j=0;j<m.control.length;j++)if(!m.locked[j])m.control[j]=m.baseline[j];
            apply(m);
        }
        pending.clear();
    }
    function mixer(name,x,args){
        const [a,b,c]=args;
        switch(name){
            case 'get_audioMixer':return x.audioMixer;
            case 'get_updateMode':return x.updateMode;
            case 'set_updateMode':x.updateMode=a;return;
            case 'get_outputAudioMixerGroup':return x.outputAudioMixerGroup;
            case 'set_outputAudioMixerGroup':{
                for(let p=a;p;p=p.audioMixer.outputAudioMixerGroup)
                    if(p.audioMixer===x)invalid("Audio mixers cannot feed their own output.");
                x.outputAudioMixerGroup=a;return;
            }
            case 'FindSnapshot':return x.snapshots.find(s=>s.name===a)||null;
            case 'FindMatchingGroups':return x.groups.filter(g=>g.path.includes(a));
            case 'TransitionTo':return fade(x.audioMixer,[x],[1],a);
            case 'TransitionToSnapshots':return fade(x,a,b,c);
            case 'GetFloat':case 'SetFloat':case 'ClearFloat':{
                const found=own(x.parameters,a);
                if(name==='GetFloat')S.write(b,found?x.values[a]:0);
                else if(found){
                    const k=x.parameters[a];
                    if(name==='SetFloat'){
                        x.locked[k]=1;
                        x.values[a]=x.control[k]=Math.fround(b);
                        apply(x);
                    }else{
                        // ClearFloat hands control back to the current blend
                        // at the next mixer update. GetFloat can still read
                        // the previous value in this frame.
                        x.locked[k]=0;pending.add(x);
                    }
                }
                return +found;
            }
        }
        throw S.exception('Unsupported AudioMixer call '+name);
    }
    function route(g,rate=false){
        let value=1;
        for(;g;g=g.up||g.audioMixer.outputAudioMixerGroup)value*=rate?g.rate:g.gain;
        return value;
    }
    const fields=[null,'spatialBlend','reverbZoneMix','spread'];
    const key=(t,y)=>({$type:'Keyframe',time:t,value:Math.fround(y),inTangent:0,outTangent:0,
        inWeight:Math.fround(1/3),outWeight:Math.fround(1/3),weightedMode:0});
    function curve(keys){
        // A returned curve is an independent copy. Unity normalizes times
        // only when the last key extends past one, scaling slopes as well.
        const end=Math.max(1,keys[keys.length-1].time);
        return {$type:'AnimationCurve',preWrapMode:8,postWrapMode:8,keys:keys.map(k=>({...k,
            time:Math.fround(k.time/end),inTangent:Math.fround(k.inTangent*end),outTangent:Math.fround(k.outTangent*end)}))};
    }
    function custom(z,i){
        if(!(i>=0&&i<4))return null;
        const c=z.distanceCurves?.[i];
        if(c)return curve(c.keys);
        return curve(i?[key(0,z[fields[i]]/(i===3?360:1))]:[key(0,1),key(1,0)]);
    }
    function assign(z,i,value){
        if(!value)throw S.exception('Value cannot be null.','System.ArgumentNullException');
        if(!(i>=0&&i<4)||!value.keys.length)return;
        const curves=z.distanceCurves||(z.distanceCurves=[]),c=curves[i]=curve(value.keys);
        if(i)z[fields[i]]=Math.fround(c.keys[0].value*(i===3?360:1));
    }
    function reset(z,k,value){
        const i=fields.indexOf(k);
        if(i>0&&z.distanceCurves)z.distanceCurves[i]=null;
        z[k]=clamp(value,0,i===3?360:i===2?Math.fround(1.1):1);
    }
    function capture(raw,z){
        if(z.distanceCurves)raw.distanceCurves=z.distanceCurves.map(c=>c?curve(c.keys):null);
    }
    function load(z,raw){
        if(raw.distanceCurves)for(let i=0;i<4;i++){
            const c=raw.distanceCurves[i];
            if(c)assign(z,i,c.$curve?S.curves.decode(c):c);
        }
    }
    function listener(n,raw={}){
        if(n.components.AudioListener)throw S.exception('An AudioListener is already attached');
        const c=S.attach(n,'AudioListener');
        c.$enabled=raw.enabled!==false;c.velocityUpdateMode=raw.velocityUpdateMode||0;
        listeners.add(c);
        return c;
    }
    function remove(c){
        if(!listeners.delete(c))return;
        c.$dead=true;delete c.$node.components.AudioListener;
    }
    let origin,rotation,ear;
    function step(dt){
        advance(dt);
        ear=null;
        for(const item of listeners){
            if(item.$dead||item.$node.dead){listeners.delete(item);continue}
            if(!ear&&item.$enabled&&S.active(item.$node))ear=item.$node;
        }
        if(!ear)ear=S.map[S.doc.camera];
        const transform=ear&&S.world(ear);
        origin=transform?.p||v();rotation=transform?.q;
        S.sounds.filters?.listen(ear,origin);
    }
    const point=(z,kind,t,fallback)=>z.distanceCurves?.[kind]?S.curves.evaluate(z.distanceCurves[kind],t):fallback;
    function sample(c,dt,voice=null){
        const z=c.sound,owner=voice||z;
        const out=owner.output||(owner.output={});
        out.pitch=z.pitch*(z.outputAudioMixerGroup?route(z.outputAudioMixerGroup,true):1);
        out.panStereo=clamp(z.panStereo+(voice?.pan||0),-1,1);
        const blend=voice?.blend||0;
        out.gain=1;out.azimuth=0;out.spatialBlend=0;out.positioned=false;
        if(blend||z.spatialBlend||z.distanceCurves?.[1]){
            const pos=S.world(c.$node).p,diff=sub(pos,origin),distance=len(diff),
                t=z.maxDistance>0?clamp(distance/z.maxDistance):1,
                b=clamp(point(z,1,t,z.spatialBlend)+blend),spread=clamp(point(z,3,t,z.spread/360));
            let gain=1;
            if(z.rolloffMode===2)gain=point(z,0,t,1-t*t*(3-2*t));
            else if(distance>z.minDistance){
                if(z.rolloffMode===1)gain=1-clamp((distance-z.minDistance)/Math.max(1e-6,z.maxDistance-z.minDistance));
                else gain=Math.max(.0001,z.minDistance)/Math.max(.0001,Math.min(distance,z.maxDistance));
            }
            out.gain=1+(clamp(gain)-1)*b;
            out.reverb=z.bypassReverbZones?0:clamp(point(z,2,t,z.reverbZoneMix),0,1.1);
            // A point emitter at full blend uses Lens spatial positioning.
            // Interior blends use the authored listener in Unity space.
            out.positioned=b===1&&spread===0&&(!ear||ear.id===S.doc.camera);
            out.spatialBlend=b*(1-spread);
            if(!out.positioned&&distance>1e-5){
                const relative=rotation?rotate(inv(rotation),diff):diff;
                out.azimuth=clamp(relative.x/distance*b*(1-2*spread),-1,1);
            }
            // Use radial velocities, so parallel translation of the listener
            // and source cannot change pitch. Rebase when listeners switch.
            if(z.dopplerLevel&&dt>0&&distance>1e-5&&out.position&&out.ear===ear&&out.listener){
                const projection=(a,last)=>((a.x-last.x)*diff.x+(a.y-last.y)*diff.y+(a.z-last.z)*diff.z)/(dt*distance);
                const speed=z.dopplerLevel/343;
                const shift=(1+clamp(projection(origin,out.listener)*speed,-.95,.95))/
                    (1+clamp(projection(pos,out.position)*speed,-.95,.95));
                out.pitch*=1+b*(clamp(shift,.25,4)-1);
            }
            out.position={x:pos.x,y:pos.y,z:pos.z};
            out.listener={x:origin.x,y:origin.y,z:origin.z};out.ear=ear;
        }else{out.position=null;out.listener=null;out.ear=null;out.reverb=z.bypassReverbZones?0:z.reverbZoneMix}
        if(S.sounds.filters)out.distance=out.position?len(sub(out.position,origin)):len(sub(S.world(c.$node).p,origin));
        out.pitch=clamp(out.pitch*(voice?.rate??1),-3,3);
        return out;
    }
    return {mixer,route,step,sample,listener,remove,custom,assign,reset,capture,load,curve,key};
}
