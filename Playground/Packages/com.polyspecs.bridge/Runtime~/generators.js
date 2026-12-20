// Scriptable Audio Pipeline. Each scene owns its contexts, message queues
// and live processor structs. A copied handle references the same state.
function polyGenerators(M,S,config){
    const ns='Audio.',proc='ProcessorInstance',gen='GeneratorInstance';
    const tables=S.doc.types.$generators||{};
    const contexts=new Set(),instances=new Map();
    const fail=(msg,type='InvalidOperationException')=>{throw S.exception(msg,'System.'+type)};
    const record=(type,fields)=>Object.assign({$type:ns+type,$struct:true},fields);
    const rate=config.sampleRate||48000,frames=config.frames||1024;
    const stereo=2,channels=mode=>[0,1,2,4,5,6,8][mode]||0;
    const format=(speakerMode=stereo,sampleRate=rate,dspBufferSize=frames)=>
        record('AudioFormat',{speakerMode,sampleRate,dspBufferSize});
    const control=ctx=>record('ControlContext',{ctx});
    const handle=(slot,type=proc)=>record(type,{index:slot?.index||0});
    const slot=x=>instances.get(S.get(x)?.index);
    function check(c){
        if(!c||!contexts.has(c))fail('The audio context has been released');
        return c;
    }
    function owns(c,id){
        const s=slot(id);
        if(!s||s.ctx!==check(c))fail('This processor does not belong to the context');
        return s;
    }
    function context(f){
        if(!(f?.sampleRate>0&&f.dspBufferSize>0&&f.dspBufferSize<=65536&&channels(f.speakerMode)))
            fail('Unsupported audio configuration','ArgumentException');
        const c={format:M.copy(f),slots:new Set(),mix:null};
        contexts.add(c);
        return c;
    }
    let serial=0;
    const builtIn=context(format(config.mode||stereo));
    function generator(asset){
        const plan=tables[asset?.$type];
        if(!plan)fail('Missing compiled IAudioGenerator','ArgumentException');
        return plan;
    }
    function create(asset,c,f,parameters){
        const instance=S.run(generator(asset).create,[asset,control(check(c)),f,parameters]);
        return owns(c,instance);
    }
    function configure(s,f){
        const parameters=[null,s.properties??record(gen+'+Properties')];
        S.run(s.plan.configure,[S.ref(s,'controller'),control(s.ctx),S.ref(s,'renderer'),
            S.ref([M.copy(f)],0),S.ref(parameters,0),S.ref(parameters,1)]);
        const [setup,properties]=parameters;
        if(!setup||!channels(setup.speakerMode)||!(setup.sampleRate>0))
            fail('The generator did not set a valid output format');
        s.properties=properties;s.setup=setup;
        s.format=format(setup.speakerMode,setup.sampleRate,f.dspBufferSize);
    }
    function configuration(s){
        const property=key=>S.run(s.plan[key],[S.ref(s,'renderer')]);
        const length=property('length');
        return record(gen+'+Configuration',{Setup:M.copy(s.setup),Properties:M.copy(s.properties),
            IsFinite:property('finite'),IsRealtime:property('realtime'),ReportedLength:length,HasKnownLength:+(length!=null)});
    }
    function allocate(c,plan,render,ctrl,nested,parameters){
        if(instances.size>=256)fail('Too many live audio processors');
        const s={index:++serial,ctx:c,plan,renderer:M.copy(render),controller:M.copy(ctrl),
            toControl:[],toRealtime:[],parameters:M.copy(parameters)};
        configure(s,nested||c.format);
        c.slots.add(s);instances.set(s.index,s);
        return handle(s,gen);
    }
    function destroy(s){
        if(!instances.delete(s.index))return;
        s.ctx.slots.delete(s);
        s.toControl.length=0;s.toRealtime.length=0;
        S.run(s.plan.dispose,[S.ref(s,'controller'),control(s.ctx),S.ref(s,'renderer')]);
    }
    function dispose(c){
        for(const s of c.slots)destroy(s);
        contexts.delete(c);c.mix=null;
    }

    function buffer(storage,count){
        if(!(count>0))fail('Channel count must be positive','ArgumentException');
        return record('ChannelBuffer',{storage,channelCount:count,frameCount:Math.trunc(storage.length/count)});
    }
    function sample(x,name,a,b,v){
        if(!x.storage||x.expiry?.closed)fail('Audio buffer is no longer valid');
        if(name==='get_channelCount')return x.channelCount;
        if(name==='get_frameCount')return x.frameCount;
        const view=x.storage;
        if(name==='Clear'){
            if(view.values?.fill)view.values.fill(0,view.first,view.first+view.length);
            else S.spans('System.Span`1','Clear',view,[],'System.Single',0);
            return;
        }
        const i=b*x.channelCount+a;
        if(!Number.isSafeInteger(i)||i<0||i>=view.length)fail('Channel buffer index','IndexOutOfRangeException');
        const index=view.first+i;
        if(view.values){
            if(name==='get_Item')return view.values[index];
            view.values[index]=Math.fround(v);return;
        }
        const address=S.spans('System.Span`1','get_Item',view,[i],'System.Single',0);
        if(name==='get_Item')return S.get(address);
        S.write(address,Math.fround(v));
    }
    function exchange(s,realtime,items,fn){
        const connection={s,realtime,items,closed:false};
        try{return fn(record(proc+'+Pipe',{connection}))}
        finally{connection.closed=true}
    }
    function message(s,realtime,value,kind){
        const id=s.plan[realtime?'receive':'message'];
        if(id<0)return 0;
        const ctx=realtime?record('RealtimeMessageContext',{ctx:s.ctx}):control(s.ctx);
        const data=record(proc+'+Message',{kind,address:value});
        return exchange(s,realtime,[],pipe=>S.run(id,[S.ref(s,realtime?'renderer':'controller'),ctx,pipe,data]));
    }
    function update(s,realtime,force=false){
        const p=s.parameters;
        const setting=p?.[realtime?'<realtimeUpdateSetting>k__BackingField':'<controlUpdateSetting>k__BackingField']||0;
        const queue=realtime?'toRealtime':'toControl',items=s[queue];
        if(!force&&(setting===1||setting!==3&&!items.length))return;
        s[queue]=[];
        const ctx=realtime?record(proc+'+UpdatedDataContext',{ctx:s.ctx}):control(s.ctx);
        exchange(s,realtime,items,pipe=>S.run(s.plan[realtime?'update':'control'],
            [S.ref(s,realtime?'renderer':'controller'),ctx,pipe]));
    }
    function begin(c,tick){
        if(c.mix)fail('The previous audio mix is still active');
        const block={tick,ctx:c};
        c.mix=block;
        try{
            for(const s of c.slots)update(s,true);
            return record('RealtimeContext',{block});
        }catch(e){c.mix=null;throw e}
    }
    function process(rt,s,output,args){
        if(!rt?.block||rt.block.ctx!==s.ctx||s.ctx.mix!==rt.block)fail('Audio block is no longer active');
        if(output.channelCount!==channels(s.format.speakerMode))fail('Buffer channel count differs from the configured generator','ArgumentException');
        const result=exchange(s,true,[],pipe=>S.run(s.plan.render,[S.ref(s,'renderer'),S.ref([rt],0),pipe,M.copy(output),M.copy(args)]));
        if(!result||!Number.isInteger(result.m_ProcessedFrames)||result.m_ProcessedFrames<0||result.m_ProcessedFrames>output.frameCount)
            fail('Generator returned an invalid frame count');
        return result;
    }
    function pipeCall(type,name,x,args,kind){
        const [a,b]=args;
        if(type===proc+'+Message'){
            if(name==='Is')return +(x.kind===kind);
            if(x.kind!==kind)fail('Audio message type mismatch','ArgumentException');
            return x.address;
        }
        const c=x?.connection;
        if(!c||c.closed)fail('The audio queue is only valid during this callback');
        if(type===proc+'+Pipe'){
            const target=S.get(a);
            if((target?.ctx||target?.block?.ctx)!==c.s.ctx)fail('Audio context mismatch');
            if(name==='SendData'){
                const list=c.realtime?c.s.toControl:c.s.toRealtime;
                if(list.length>=8192)return 0;
                list.push({kind,value:M.copy(S.get(b))});
                return 1;
            }
            return record(proc+'+AvailableData',{connection:c,cursor:-1});
        }
        if(name==='GetEnumerator')return M.copy(x);
        if(name==='MoveNext')return +(++x.cursor<c.items.length);
        const item=c.items[x.cursor];
        if(!item)fail('Audio data iterator is outside the queue');
        if(name==='get_Current')return record(proc+'+AvailableData+Element',{connection:c,cursor:x.cursor});
        if(name==='TryGetData'){
            const match=item.kind===kind;
            S.write(a,match?item.value:S.zero(kind));return +match;
        }
        fail('Unsupported processor message operation');
    }
    function call(type,name,target,args,kind){
        const x=S.get(target),[a,b,d,e]=args.map(S.get),t=type.slice(ns.length);
        const save=v=>{if(target?.$ref)S.write(target,v);return v};
        if(t==='ChannelBuffer')return name==='.ctor'?save(buffer(a,b)):sample(x,name,a,b,d);
        if(t==='AudioFormat'){
            if(name==='.ctor')return save(args.length===1?
                format(a.speakerMode,a.sampleRate,a.dspBufferSize):format(a,b,d));
            if(name==='get_channelCount')return channels(x.speakerMode);
            if(name==='get_bufferFrameCount')return x.dspBufferSize;
            return x[name.slice(4)];
        }
        if(t==='IAudioGenerator')return handle(create(x,a.ctx,b,d),gen);
        if(t===gen+'+ICapabilities'){
            const plan=generator(x);
            return S.run(plan[name==='get_isFinite'?'finite':name==='get_isRealtime'?'realtime':'length'],[x]);
        }
        if(t===gen||t===proc){
            if(name==='op_Implicit')return handle(a);
            if(name==='GetHashCode')return x.index|0;
            if(name==='Equals'){
                const other=a?.$box?a.value:a;
                return +(other?.$type===type&&(x.index|0)===(other.index|0));
            }
            return +(((a.index|0)===(b.index|0))===(name==='op_Equality'));
        }
        if(t.startsWith(proc+'+'))return pipeCall(t,name,x,args,kind);
        if(t==='ControlContext+Manual'){
            const c=check(x.ctx);
            switch(name){
                case 'get_context':return control(c);
                case 'BeginMix':return begin(c,a);
                case 'EndMix':
                    if(!c.mix)fail('Call BeginMix first');
                    // A manual generator writes only the supplied channel
                    // buffer. EndMix collects any routed root outputs.
                    c.mix=null;sample(a,'Clear');return;
                case 'Update':for(const s of c.slots)update(s,false);return;
                case 'Dispose':return dispose(c);
            }
        }
        if(t==='RealtimeContext'){
            const active=!!x?.block&&x.block.ctx.mix===x.block;
            if(name==='get_isCreated')return +active;
            if(!active)fail('The realtime context has expired');
            if(name==='get_dspTime')return x.block.tick;
            const s=owns(x.block.ctx,a);
            if(name==='Process')return process(x,s,b,d);
            if(name==='SendMessage')return message(s,true,args[1],kind);
        }
        if(t==='ControlContext'){
            if(name==='get_builtIn')return control(builtIn);
            if(name==='CreateManualControlContext')return record(t+'+Manual',{ctx:context(a)});
            // No asynchronous worker queue in the portable backend.
            if(name==='WaitForBuiltInQueueFlush')return;
            const c=check(x.ctx);
            switch(name){
                case 'get_IsSystemWideReconfiguring':return 0;
                case 'AllocateGenerator':return allocate(c,kind,a,b,d,e);
                case 'Exists':return +(slot(a)?.ctx===c);
                case 'IsGenerator':{
                    const s=slot(a);
                    return +(s?.ctx===c&&s.plan.pair.every((v,i)=>v===kind[i]));
                }
                case 'IsEffect':case 'IsRootOutput':return 0;
                case 'Destroy':return destroy(owns(c,a));
                case 'Configure':return configure(owns(c,a),b);
                case 'GetConfiguration':return configuration(owns(c,a));
                case 'Update':return update(owns(c,a),false,true);
                case 'SendMessage':return message(owns(c,a),false,args[1],kind);
            }
        }
        throw Error('Unhandled generator operation '+type+'.'+name);
    }
    // The existing PCM stream owns the resampling window, pitch, pan
    // and the Lens speaker. Ask for a new DSP block only after all samples
    // from the previous one have been consumed.
    function open(asset,loop=false){
        const s=create(asset,builtIn,null,record(gen+'+CreationParameters'));
        const {sampleRate,speakerMode,dspBufferSize}=s.format,count=channels(speakerMode);
        const data=new Float32Array(count*dspBufferSize);
        const storage={$type:'System.Span`1',$struct:true,first:0,length:data.length,source:data,values:data};
        let first=0,valid=0,total=0,finished=false;
        function refill(){
            if(finished||!instances.has(s.index))return false;
            const rt=begin(builtIn,total);
            const output=buffer(storage,count);
            output.expiry={closed:false};
            let result;
            try{
                data.fill(0);
                result=process(rt,s,output,record(gen+'+Arguments',{Speed:1}));
                first=0;valid=result.m_ProcessedFrames;
                if(result.m_Status===3)fail('Audio generator loading failed');
                if(result.m_Status===1){
                    finished=!loop;
                    if(finished)clip.samples=total+valid;
                }
                total+=valid;
                return valid>0;
            }finally{
                output.expiry.closed=true;
                builtIn.mix=null;
            }
        }
        function copyFrames(pcm,offset,start,n){
            while(n>0){
                if(first===valid&&!refill()){
                    pcm.fill(0,offset,offset+n*count);break;
                }
                const take=Math.min(valid-first,n);
                const chunk=data.subarray(first*count,(first+take)*count);
                if(pcm.set)pcm.set(chunk,offset);
                else for(let i=0;i<chunk.length;i++)pcm[offset+i]=chunk[i];
                first+=take;offset+=take*count;n-=take;
            }
        }
        const clip={$type:'AudioClip',$runtime:true,generator:s,frequency:sampleRate,channels:count,
            samples:2147483647,loadState:2,copyFrames};
        return clip;
    }
    function tick(){for(const s of builtIn.slots)update(s,false)}
    return {call,open,handle,tick,destroy,close(){for(const c of contexts)dispose(c)}};
}
