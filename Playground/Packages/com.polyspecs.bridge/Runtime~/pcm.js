// Mutable and generated AudioClip data. Offsets use whole sample frames.
// Managed callbacks receive interleaved floats, including a final short block.
function polyClipData(S,config){
    const fail=(message,kind='ArgumentException')=>{throw S.exception(message,'System.'+kind)};
    function notify(clip,start){
        if(clip.setPosition)S.broadcast(clip.setPosition,[start]);
    }
    function read(clip,pcm,first,count){
        const channels=clip.channels;
        if(!clip.reader){pcm.fill(0,first,first+count);return}
        const limit=4096-4096%channels;
        while(count){
            const n=Math.min(count,limit);
            const part=S.array(n,0);
            if(S.boxes)S.boxes.tag(part,'System.Single[]');
            S.broadcast(clip.reader,[part]);
            for(let i=0;i<n;i++)pcm[first+i]=Number.isFinite(part[i])?part[i]:0;
            first+=n;count-=n;
        }
    }
    function create(args){
        const [name,samples,channels,frequency]=args;
        // The obsolete overload has a 3D Boolean before the stream flag.
        const k=typeof args[5]==='boolean'||typeof args[5]==='number'?5:4;
        const stream=!!args[k],reader=args[k+1],setPosition=args[k+2];
        if(name==null)fail('AudioClip name is required','ArgumentNullException');
        if(!(samples>0&&channels>0&&frequency>0))fail('Invalid AudioClip length, channels or frequency');
        if(frequency>192000||channels>8)fail('AudioClip supports up to eight channels at 192 kHz');
        if(!stream&&samples*channels>16777216)fail('Use a streaming reader for large audio clips','OutOfMemoryException');
        const clip={$asset:true,$type:'AudioClip',$runtime:true,name,samples,channels,frequency,
            length:Math.fround(Math.floor(samples*1000/frequency)/1000),loadState:2,loadType:0,
            preloadAudioData:true,ambisonic:false,loadInBackground:false,stream,reader,setPosition};
        if(!stream){
            clip.samplesData=new Float32Array(samples*channels);
            notify(clip,0);
            if(reader)read(clip,clip.samplesData,0,samples*channels);
            clip.reader=clip.setPosition=null;
        }
        return clip;
    }
    function data(clip){
        if(clip.samplesData)return clip.samplesData;
        if(clip.raw&&clip.track){
            const bytes=S.adapter.clipData?.(clip.track);
            if(!bytes||bytes.byteLength!==clip.samples*clip.channels*4)
                fail('Missing PCM payload for '+clip.name,'InvalidOperationException');
            // Buffer slices can share underlying memory. Never let native
            // playback see another clip or write back into the source asset.
            const storage=new Uint8Array(bytes).buffer;
            return clip.samplesData=new Float32Array(storage);
        }
        if(clip.copyFrames){
            if(clip.samples*clip.channels>16777216)
                fail('This AudioClip exceeds the writable sample limit','OutOfMemoryException');
            const pcm=new Float32Array(clip.samples*clip.channels);
            clip.copyFrames(pcm,0,0,clip.samples);
            clip.copyFrames=null;
            return clip.samplesData=pcm;
        }
        return null;
    }
    function transfer(clip,view,start,write){
        const size=view?.length||0,channels=clip.channels;
        if(start<0||start>=clip.samples){
            if(write)fail('AudioClip.SetData failed; invalid offsetSamples');
            return 0;
        }
        if(write&&size===0)fail('AudioClip.SetData failed; invalid data');
        if(clip.stream||clip.streamOnly||clip.loadType!==0||clip.loadState!==2)return 0;
        const span=view?.$struct,values=span?view.values:view,first=span?view.first:0;
        const n=size-size%channels;
        if(!write&&clip.copyFrames){
            for(let i=0;i<n;){
                const count=Math.min(clip.samples-start,(n-i)/channels);
                clip.copyFrames(values,first+i,start,count);
                start=0;i+=count*channels;
            }
            return 1;
        }
        const pcm=data(clip);
        if(!pcm)return 0;
        if(write)clip.edited=true;
        let sample=start*channels;
        for(let i=0;i<n;i++){
            if(sample===pcm.length)sample=0;
            if(write)pcm[sample]=Number.isFinite(values[first+i])?values[first+i]:0;
            else values[first+i]=pcm[sample];
            sample++;
        }
        return 1;
    }
    // Each invocation of a prepared factory still owns a distinct,
    // writable clip. Mutated, unloaded, renamed or generated inputs go
    // back through the original player method.
    function prepared(recipes,args){
        const input=args[0],index=args.length?input?.id:-1;
        if(!Number.isInteger(index))return null;
        const recipe=recipes[index];
        if(!recipe)return null;
        if(args.length&&(!input||input!==S.sounds.clips[index]||input.$dead||!input.raw||input.edited||
            input.loadState!==2||input.name!==config.clips[index].name))return null;
        S.step();
        const {name,samples,channels,frequency,start,track}=recipe;
        const clip=create([name,samples,channels,frequency,0]);
        const bytes=new Uint8Array(clip.samplesData.buffer);
        const patch=track?S.adapter.clipData?.(track):null;
        if(track&&!patch)fail('Missing prepared samples for '+name,'InvalidOperationException');
        if(input&&(!patch||patch.byteLength!==bytes.byteLength)){
            const original=data(input);
            if(!original||original.byteLength<bytes.byteLength)fail('Invalid clip source','InvalidOperationException');
            // Copy bytes, including the sign of zero and the exact fractional
            // edit boundaries of unaligned sample patches.
            bytes.set(new Uint8Array(original.buffer,original.byteOffset,bytes.byteLength));
        }
        if(patch)bytes.set(new Uint8Array(patch),start);
        return clip;
    }
    function call(clip,method,args){
        if(method==='Create')return create(args);
        return transfer(clip,args[0],args[1],method==='SetData');
    }

    // A generated stream can be longer than the Lens memory budget. Keep
    // only a sliding window including both sides of the resampling filter.
    // Reuse overlapping samples and notify the reader on every discontinuity.
    function window(clip,state,p,seek){
        const step=p[4]*clip.frequency/p[2],start=p[3],last=start+step*(p[0]-1);
        const channels=clip.channels,total=clip.samples,loop=!!p[5];
        let first=Math.floor(Math.min(start,last))-7,end=Math.floor(Math.max(start,last))+9;
        // A forward seek must begin the managed reader at the requested
        // frame. Clamp the left filter edge until there is history.
        if(seek&&step>0&&clip.reader)first=Math.floor(start);
        if(!loop){first=Math.max(0,first);end=Math.min(total,end)}
        if(!step||end<=first||!loop&&(start<0||start>=total))return null;
        const n=(end-first)*channels;
        const prior=state.window;
        let pcm=prior?.pcm;
        if(!pcm||pcm.length<n)pcm=new Float32Array(Math.ceil(n/4096)*4096);
        let left=first,right=first;
        if(!seek&&prior&&prior.loop===loop&&first<prior.end&&end>prior.first){
            left=Math.max(first,prior.first);right=Math.min(end,prior.end);
            const from=(left-prior.first)*channels,to=(right-prior.first)*channels;
            if(prior.pcm===pcm)pcm.copyWithin((left-first)*channels,from,to);
            else pcm.set(prior.pcm.subarray(from,to),(left-first)*channels);
        }
        function fill(i,stop){
            while(i<stop){
                const frame=loop?((i%total)+total)%total:i;
                const frames=Math.min(stop-i,total-frame);
                if(clip.copyFrames){
                    clip.copyFrames(pcm,(i-first)*channels,frame,frames);
                    i+=frames;continue;
                }
                if(seek||clip.owner!==state||clip.next!==frame)notify(clip,frame);
                seek=false;
                read(clip,pcm,(i-first)*channels,frames*channels);
                clip.next=frame+frames;clip.owner=state;
                i+=frames;
            }
        }
        fill(first,left);fill(right,end);
        state.window={pcm,first,end,loop};
        p[3]=start-first;p[5]=0;p[9]=end-first;
        return pcm;
    }
    function track(clip){
        if(!config.output||!(clip.$runtime||clip.raw||clip.$downloaded&&(clip.copyFrames||clip.samplesData)))return null;
        return clip.$media||(clip.$media={memory:true,frequency:clip.frequency,channels:clip.channels,
            frames:clip.samples,clip,
            buffer:(stream,p,seek)=>(clip.stream||clip.copyFrames)?window(clip,stream,p,seek):data(clip)});
    }
    return {call,track,prepared};
}
