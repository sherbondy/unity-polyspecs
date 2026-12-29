// Record the bound output of one Animator. Frames own packed values,
// never the mutable state-machine entries or live component references.
function polyAnimationHistory(M,S,{rest,assign,tween,reveal,recordedPose}){
    const {v,q,copy,slerp,scale,sub,add,mix}=M;
    const reserve=(r,k,n)=>{const i=r.width;r.width+=n;r[k]=i};
    function plan(c,limit){
        const r={frames:[],limit,head:0,clock:0,position:0,mode:2,width:0,props:[],parameters:[],layers:[]};
        for(const p of Object.values(c.props)){
            if(p.parameter!=null)continue;
            const size=p.key==='p'||p.key==='s'?3:p.key==='q'||p.key==='color'||p.key==='lampColor'||
                p.key==='planarColor'||p.key.startsWith('tint:')?4:1;
            r.props.push({p,size,offset:r.width});r.width+=size;
        }
        for(const name of Object.keys(c.parameters))r.parameters.push({name,offset:r.width++});
        for(const l of c.layers){
            r.layers.push({l,offset:r.width});r.width+=7;
        }
        if(c.motion&&(c.rootMotion||c.trackRoot))reserve(r,'motion',14);
        if(c.human)reserve(r,'body',7);
        return r;
    }
    function write(a,i,x,n){
        if(n===1){a[i]=x;return}
        if(x.r!==undefined){
            a[i]=x.r;a[i+1]=x.g;a[i+2]=x.b;a[i+3]=x.a;
        }else{
            a[i]=x.x;a[i+1]=x.y;a[i+2]=x.z;
            if(n===4)a[i+3]=x.w;
        }
    }
    function read(a,i,n,rot=false){
        if(n===1)return a[i];
        if(n===3)return v(a[i],a[i+1],a[i+2]);
        return (rot?q:M.color)(a[i],a[i+1],a[i+2],a[i+3]);
    }
    function capture(c,dt,out,hidden){
        const r=c.history;
        if(!r||r.mode!==2)return;
        // Reuse a retired slot only once the buffer is full. A zero
        // capacity is the explicit request for open-ended recording.
        const full=r.limit&&r.frames.length>=r.limit;
        const row=full?r.frames[r.head]:{data:new Float64Array(r.width),blends:[],ends:[]};
        if(full)r.head=(r.head+1)%r.limit;
        else r.frames.push(row);
        const a=row.data;
        if(hidden&&c.pendingLayers)reveal(c);
        for(const slot of r.props){
            const p=slot.p;
            const value=out?.[p.id]??c.hiddenPose?.[p.id]??(p.channel?p.channel():rest(p.n,p.key));
            write(a,slot.offset,value??p.rest,slot.size);
        }
        for(const slot of r.parameters)a[slot.offset]=c.parameters[slot.name];
        for(const {l,offset:i} of r.layers){
            a[i]=l.weight;a[i+1]=l.current?.id??-1;a[i+2]=l.current?.t||0;
            a[i+3]=l.blend?.target?.id??-1;a[i+4]=l.blend?.target?.t||0;
            a[i+5]=l.blend?.progress||0;a[i+6]=l.blend?.duration||0;
            row.ends[l.index]=l.fadeEnd||null;
            row.blends[l.index]=l.blend?{source:l.blend.source,frozen:l.blend.frozen}:null;
        }
        if(r.motion!==undefined){
            write(a,r.motion,c.$node.p,3);write(a,r.motion+3,c.$node.q,4);
            write(a,r.motion+7,c.deltaPosition||v(),3);write(a,r.motion+10,c.deltaRotation||q(),4);
        }
        if(r.body!==undefined){
            write(a,r.body,c.human.previous?.bodyP||v(),3);
            write(a,r.body+3,c.human.previous?.bodyQ||q(),4);
        }
        // The first completed sample defines the recording origin.
        // Subsequent samples are separated by their own update intervals.
        row.time=r.clock=(!full&&r.frames.length===1)?0:Math.fround(r.clock+Math.max(0,dt));
    }
    const at=(r,i)=>r.frames[(r.head+i)%r.frames.length];
    const start=r=>r?.frames.length?at(r,0).time:-1;
    const stop=r=>r?.frames.length?r.clock:-1;
    function segment(r){
        const time=r.position;
        let lo=0,hi=r.frames.length-1;
        if(time<=start(r))hi=lo;
        else if(time>=stop(r))lo=hi;
        while(hi-lo>1){
            const i=(hi+lo)>>>1;
            if(at(r,i).time>time)hi=i;else lo=i;
        }
        const a=at(r,lo),b=at(r,hi);
        return {a,b,t:b.time>a.time?M.clamp((time-a.time)/(b.time-a.time)):0};
    }
    function playback(c,out,hidden){
        const r=c.history;
        if(!r||r.mode!==1||!r.frames.length)return false;
        const {a,b,t}=segment(r),x=a.data,y=b.data,choice=t<1?a:b,z=choice.data;
        const scalar=i=>mix(x[i],y[i],t);
        const point=i=>{const p=read(x,i,3);return add(p,scale(sub(read(y,i,3),p),t))};
        const turn=i=>slerp(read(x,i,4,true),read(y,i,4,true),t);
        c.pendingLayers=c.hiddenPose=null;
        if(!out&&hidden)out=c.hiddenPose=Object.create(null);
        for(const slot of r.parameters)c.parameters[slot.name]=z[slot.offset];
        for(const {l,offset:i} of r.layers){
            const entry=j=>z[j]<0?null:{id:z[j],state:l.layer.states[z[j]],
                t:x[j]===y[j]?scalar(j+1):z[j+1],first:false};
            l.weight=scalar(i);
            l.current=entry(i+1);
            const target=entry(i+3);
            l.blend=target?{target,progress:x[i+3]===y[i+3]?scalar(i+5):z[i+5],
                duration:z[i+6],...choice.blends[l.index]}:null;
            // Keep the from/to pair until the first frame that owns only
            // the new state. The retired layer clock and the destination's
            // clock can run at different speeds, including time parameters.
            const end=b.ends[l.index];
            if(t>0&&t<1&&target&&end&&end.id===x[i+1]&&end.next===target.id&&y[i+1]===target.id){
                l.current.t=mix(x[i+2],end.t,t);
                target.t=mix(x[i+4],y[i+2],t);
                l.blend.progress=mix(x[i+5],end.progress,t);
            }
            l.request=null;
        }
        // Humanoid retargeting and motion channels are captured after IK.
        // Never re-run those callbacks or game events on a seek.
        const pose=t>0&&t<1&&!c.human&&!c.motion?recordedPose(c):null;
        for(const {p,size,offset} of r.props){
            const v0=read(x,offset,size,p.key==='q'),v1=read(y,offset,size,p.key==='q');
            const value=pose?.[p.id]??tween(p,v0,v1,t);
            if(out)out[p.id]=value;
            else assign(p,value);
        }
        if(!out&&r.motion!==undefined){
            assign({n:c.$node,key:'p'},point(r.motion));
            assign({n:c.$node,key:'q'},turn(r.motion+3));
            c.deltaPosition=point(r.motion+7);c.deltaRotation=turn(r.motion+10);c.applied=true;
        }
        if(r.body!==undefined)c.human.previous={bodyP:point(r.body),bodyQ:turn(r.body+3)};
        if(!out&&c.$node?.poseRig)S.syncSockets(c.$node);
        return true;
    }
    function call(c,name,a){
        const r=c.history;
        switch(name){
            case 'StartRecording':
                if(!Number.isInteger(a)||a<0||a>10000){
                    S.adapter.log?.('Animator.StartRecording expects 0–10000 frames.');return;
                }
                c.history=plan(c,a);
                c.history.position=r?.position??0;
                return;
            case 'StopRecording':
                if(r?.mode===2)r.mode=0;
                return;
            case 'StartPlayback':
                if(!r||r.mode!==0||!r.frames.length)return;
                r.mode=1;
                return;
            case 'StopPlayback':
                if(r?.mode===1)r.mode=0;
                return;
            case 'get_recorderMode':return r?.mode||0;
            case 'get_recorderStartTime':return start(r);
            case 'get_recorderStopTime':return stop(r);
            case 'get_playbackTime':return r?.position||0;
            case 'set_playbackTime':
                if(r?.mode===1&&Number.isFinite(a))r.position=Math.max(start(r),Math.min(stop(r),a));
                return;
            // Both setters are empty in the 6.7 player assembly.
            case 'set_recorderStartTime':case 'set_recorderStopTime':return;
            default:throw Error('Animator.'+name);
        }
    }
    return {capture,playback,call};
}
