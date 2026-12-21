// One queue per playing voice. Decode the immutable track once and share
// it between instances. Native cursors, seek history and buffers are private.
function polySoundStream(module,outputs){
    const free=outputs.slice(),rate=48000;
    function decode(track){
        if(track.decoded)return track.decoded;
        const data=track.bytes||Base64.decode(JSON.parse(track.encoded.getString()).song);
        const source=data.byteOffset||data.byteLength!==data.buffer.byteLength?new Uint8Array(data):data;
        if(module.prepare)return track.decoded=module.prepare(source);
        const info=new Uint32Array(3);
        const spawn=module.openTrack(source.buffer,info.buffer);
        if(typeof spawn!=='function'||!info[0]||!info[2])throw Error('Invalid audio data ('+spawn+')');
        return track.decoded={spawn,frames:info[0],channels:info[1],frequency:info[2]};
    }
    // Keep at most two recently used one-shot outputs warm. A decoder,
    // cursor and sample history still belong to exactly one playing voice.
    // Reuse only on the same Lens object, keeping spatial audio attached.
    const warm=new Map();
    function valid(o){return !!o&&(typeof isNull!=='function'||!isNull(o))}
    function discard(output){
        const slot=warm.get(output);
        warm.delete(output);
        if(slot&&valid(slot.audio)){
            try{slot.audio.stop(false)}finally{slot.audio.destroy()}
        }
    }
    function clear(){for(const output of warm.keys())discard(output)}
    function requested(control){
        const n=control.getPreferredFrameSize();
        if(!Number.isInteger(n)||n<0||n>control.maxFrameSize)throw Error('Audio queue requested '+n+' frames');
        return n;
    }
    // Feed silence while an output is idle. Never retain a source, clip,
    // decoder or old channel settings just to reuse the playback device.
    function quiet(dt){
        for(const [output,slot] of warm){
            const a=slot.audio;
            if(!valid(slot.obj)||!valid(a)||slot.obj.enabled===false){discard(output);continue}
            if(slot.asleep){
                if(!a.isPaused())discard(output);
                continue;
            }
            slot.life-=Math.max(0,dt);
            if(typeof a.isPlaying==='function'&&!a.isPlaying()){discard(output);continue}
            if(slot.life<=0){
                // Keep a single paused output for a designated effects source.
                // It consumes no silence packets or voice budget while paused.
                // Lens Studio can return false from pause/resume even when
                // the component has already changed state. Read the state.
                if(slot.hold&&slot.filled>=rate/30&&typeof a.isPaused==='function'){
                    a.pause();
                    slot.asleep=a.isPaused();
                }
                if(!slot.asleep)discard(output);
                continue;
            }
            const n=requested(output.control);
            if(n){
                slot.shape.x=n;
                output.control.enqueueAudioFrame(slot.samples,slot.shape);
                slot.filled+=n;
            }
        }
    }
    function park(stream,obj,audio,hold=false){
        if(!valid(audio)||!valid(obj)||obj.enabled===false||!stream.output||warm.size>=2)return false;
        audio.volume=0;
        stream.samples.fill(0);
        if(hold)for(const slot of warm.values())if(slot.hold)hold=false;
        warm.set(stream.output,{obj,audio,samples:stream.samples,shape:stream.shape,life:2,filled:0,hold});
        return true;
    }
    // A single empty source can be started silently during scene setup,
    // before the first turn. Its output stays available for other voices.
    function prime(obj,create){
        if(!valid(obj)||obj.enabled===false||warm.size||!free.length||free.length!==outputs.length)return;
        const output=free[0],control=output.control;
        control.sampleRate=rate;
        const size=control.maxFrameSize;
        if(!Number.isInteger(size)||size<=0||size>16384)throw Error('Invalid audio queue size '+size);
        const samples=new Float32Array(2*size),shape=new vec3(0,2,1);
        const audio=create(obj,true);
        try{
            audio.volume=0;
            audio.audioTrack=output;
            audio.play(-1);
            warm.set(output,{obj,audio,samples,shape,life:2,filled:0,hold:true});
        }catch(error){
            if(valid(audio))audio.destroy();
            throw error;
        }
    }
    function queue(obj){
        if(obj)for(const [output,slot] of warm){
            // The prior voice may have been truncated at a tick boundary.
            // Require a fresh slice of silence before restoring the volume.
            if(slot.obj!==obj||slot.filled<rate/30||!valid(slot.audio))continue;
            if(slot.asleep){
                if(!slot.audio.isPaused()){discard(output);continue}
                slot.audio.resume();
                if(slot.audio.isPaused()||!slot.audio.isPlaying()){discard(output);continue}
                slot.asleep=false;
                slot.life=2;
            }else if(typeof slot.audio.isPlaying==='function'&&!slot.audio.isPlaying())continue;
            warm.delete(output);
            free.splice(free.indexOf(output),1);
            return [output,slot];
        }
        const index=free.findIndex(o=>!warm.has(o));
        if(index>=0)return [free.splice(index,1)[0],null];
        // Even at the voice limit, parked speakers must never reduce the
        // number of available queues. Evict an idle component if necessary.
        const output=free[0];
        discard(output);
        free.shift();
        return [output,null];
    }
    function acquire(track,obj=null){
        const source=track.memory?track:decode(track);
        if(source.pending)return null;
        if(source.error)throw Error('Preview audio decoder: '+source.error);
        if(!free.length)throw Error('All audio queues in use');
        const [output,cached]=queue(obj),control=output.control;
        try{
            if(!cached)control.sampleRate=rate;
            const size=control.maxFrameSize;
            if(!Number.isInteger(size)||size<=0||size>16384)throw Error('Invalid audio queue size '+size);
            return {source,render:source.memory?module.renderPCM:source.spawn(),control,output,
                settings:new Float64Array(source.memory?12:9),
                samples:cached?.samples.length===2*size?cached.samples:new Float32Array(2*size),
                shape:cached?.shape||new vec3(0,2,1),speaker:cached?.audio,queued:0,position:0};
        }catch(error){
            free.push(output);
            if(cached)warm.set(output,cached);
            throw error;
        }
    }
    function release(stream){
        if(!stream.output)return;
        if(stream.source.clip?.owner===stream)stream.source.clip.owner=null;
        free.push(stream.output);
        stream.output=null;
    }
    function pump(stream,slot,voice,sound,loop,paused,filters){
        const {source,control,output,settings:p,samples,shape}=stream,a=slot.audio;
        const fresh=slot.paused===undefined;
        if(fresh){
            a.audioTrack=output;
            a.play(-1);
            slot.paused=false;
        }
        if(slot.paused!==paused){
            if(paused)a.pause();else a.resume();
            slot.paused=paused;
        }
        if(paused)return;
        const n=requested(control);
        if(!n)return;
        // Keep sub-sample precision even after a rate change. Start from a
        // new offset only at initial play and when the script seeks.
        const seek=voice.revision!==slot.revision;
        p[0]=n;p[1]=2;p[2]=rate;
        p[3]=seek?Math.min(voice.position*source.frequency/voice.clip.frequency,source.frames-1):-1;
        p[4]=Math.max(-3,Math.min(3,sound.pitch));
        p[5]=+loop;p[6]=sound.panStereo;p[7]=sound.spatialBlend;
        let count;
        if(source.memory){
            if(!seek)p[3]=stream.position;
            p[9]=source.frames;p[10]=source.channels;p[11]=source.frequency;
            const origin=p[3];
            const pcm=source.buffer(stream,p,seek);
            if(!pcm){
                samples.fill(0,0,2*n);
                p[8]=origin;count=0;
            }else{
                const offset=origin-p[3];
                count=stream.render(p.buffer,pcm.buffer,samples.buffer);
                p[8]+=offset;
            }
        }else count=stream.render(p.buffer,samples.buffer);
        if(count<0||count>n)throw Error('Audio decoder error '+count);
        if(!stream.output)return;
        if(sound.azimuth){
            const channel=sound.azimuth>0?0:1,gain=1-Math.abs(sound.azimuth);
            for(let i=channel;i<2*count;i+=2)samples[i]*=gain;
        }
        if(filters){
            filters.process(slot,samples,n,seek);
            if(!stream.output)return;
        }
        slot.revision=voice.revision;
        stream.queued+=count;
        stream.position=p[8];
        // Includes zero fill on pause by zero pitch and at the end of a
        // nonlooping voice. The native output must never see stale samples.
        shape.x=n;
        control.enqueueAudioFrame(samples,shape);
        return n;
    }
    return {acquire,release,pump,park,quiet,clear,prime};
}

// The regular Lens Studio Preview panel leaves native library assets
// empty. Use the same output queues, voice state and sample clock there.
// Snap decodes Vorbis to its provider format (usually mono at 44.1 kHz).
// SPECS and Run Simulator both require the native stereo decoder.
function polyPreviewSound(){
    const clamp=x=>Math.min(1,Math.max(-1,x));
    function render(p,out,len,channels,hz,read,start){
        const loop=p[5],delta=p[4]*hz/p[2],blend=p[7],frames=p[0];
        const left=1-Math.max(0,p[6]),right=1+Math.min(0,p[6]);
        let pos=start,i=0,a=0,b=0,w=0;
        const sample=c=>w?(1-w)*read(a,c)+w*read(b,c):read(a,c);
        out.fill(0,0,frames*2);
        if(delta)for(;i<frames;i++){
            if(pos<0||pos>=len){
                if(!loop)break;
                pos-=Math.floor(pos/len)*len;
            }
            a=Math.floor(pos);b=a+1<len?a+1:loop?0:a;w=pos-a;
            let x=sample(0),y=channels===1?x:sample(1);
            if(channels>2){
                const side=channels===4?2:channels>=6?4:3;
                if(channels!==4){const m=.70710678*sample(2);x+=m;y+=m}
                if(side+1<channels){x+=.70710678*sample(side);y+=.70710678*sample(side+1)}
                if(channels===7){const m=.5*sample(6);x+=m;y+=m}
                if(channels===8){x+=.70710678*sample(6);y+=.70710678*sample(7)}
            }
            const mid=(x+y)*.5*blend;
            out[2*i]=clamp(x*left*(1-blend)+mid);
            out[2*i+1]=clamp(y*right*(1-blend)+mid);
            pos+=delta;
        }
        p[8]=pos;
        return i;
    }
    function renderPCM(packet,bytes,output){
        const p=new Float64Array(packet),src=new Float32Array(bytes);
        return render(p,new Float32Array(output),p[9],p[10],p[11],(i,c)=>src[i*p[10]+c],p[3]);
    }
    function source(frames,channels,frequency,read){
        return {frames,channels,frequency,spawn(){
            let pos=0;
            return (packet,out)=>{
                const p=new Float64Array(packet);
                const n=render(p,new Float32Array(out),frames,channels,frequency,read,p[3]<0?pos:p[3]);
                pos=p[8];
                return n;
            };
        }};
    }
    function prepare(bytes){
        const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
        if(bytes.length>=44&&v.getUint32(0)===0x52494646){
            const channels=v.getUint16(22,true),rate=v.getUint32(24,true);
            const frames=(bytes.length-44)/(channels*2);
            if(!(channels===1||channels===2)||!rate||!Number.isInteger(frames)||!frames||
                v.getUint32(8)!==0x57415645||v.getUint16(20,true)!==1||v.getUint16(34,true)!==16||
                v.getUint32(40,true)!==bytes.length-44)throw Error('Invalid packaged PCM16');
            return source(frames,channels,rate,(i,c)=>v.getInt16(44+2*(i*channels+c),true)/32768);
        }
        const track={pending:true};
        const media=require('LensStudio:RemoteMediaModule');
        const resource=DynamicResource.createWithBuffer(bytes);
        media.loadResourceAsAudioTrackAsset(resource,asset=>{
            try{
                const p=asset.control;
                const rate=p.sampleRate,frames=Math.round(p.duration*rate),size=8192;
                if(!(rate>0&&frames>0))throw Error('Empty track');
                // Keep three small pages for looping and independent cursors
                // instead of decoding an entire score into JS memory.
                const pages=[];
                let current;
                function read(i){
                    const start=i-i%size;
                    if(current?.start!==start){
                        current=pages.find(page=>page.start===start);
                        if(!current){
                            const data=pages.length===3?pages.shift().data:new Float32Array(size);
                            p.position=start/rate;
                            const shape=p.getAudioBuffer(data,Math.min(size,frames-start));
                            if(shape.y*shape.z!==1)throw Error('Unexpected Preview audio channel count');
                            current={data,start,count:shape.x};
                            pages.push(current);
                        }
                    }
                    return i-start<current.count?current.data[i-start]:0;
                }
                Object.assign(track,source(frames,1,rate,read),{asset});
            }catch(e){track.error=String(e)}
            track.pending=false;
        },e=>{track.error=String(e||'Vorbis unavailable');track.pending=false});
        return track;
    }
    return {prepare,renderPCM};
}
