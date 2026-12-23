// AnimationEvent describes one key on an AnimationClip. The same clip can
// drive a controller, a playable graph and several instances of a prefab.
// Mutable events live in this scene runtime, apart from the serialized data.
function polyAnimationEvents(S){
    const slots=new Map(),local=new WeakMap();
    const fresh=()=>({$type:'AnimationEvent',functionName:'',time:0,messageOptions:0,
        floatParameter:0,intParameter:0,stringParameter:'',objectReferenceParameter:null});
    const snapshot=e=>({
        $type:'AnimationEvent',functionName:e.functionName??'',time:Math.fround(e.time??0),messageOptions:e.messageOptions|0,
        floatParameter:Math.fround(e.floatParameter??0),intParameter:e.intParameter|0,
        stringParameter:e.stringParameter??'',objectReferenceParameter:e.objectReferenceParameter??null
    });
    const emptyState=()=>({$type:'AnimatorStateInfo',$struct:true,shortNameHash:0,fullPathHash:0,nameHash:0,
        tagHash:0,normalizedTime:0,length:0,speed:0,speedMultiplier:0,loop:0});
    const clipInfo=(clip,weight)=>({$type:'AnimatorClipInfo',$struct:true,clip,weight});
    const timeline=raw=>{
        const key=raw.eventSource??raw;
        const store=raw.eventSource==null?local:slots;
        let track=store.get(key);
        if(!track){
            track={values:null,authored:raw.events||[],raw};
            store.set(key,track);
        }
        return track;
    };
    function decode(track){
        if(!track.values){
            track.values=track.authored.map(row=>{
                const e=snapshot(row);
                if(e.objectReferenceParameter)e.objectReferenceParameter=S.decode(e.objectReferenceParameter);
                return e;
            });
        }
        return track.values;
    }
    function signal(name,e,value){
        if(name==='.ctor')return fresh();
        switch(name){
            case 'get_isFiredByAnimator':return +!!e.$current;
            case 'get_isFiredByLegacy':return +!!e.$legacy;
            case 'get_animationState':return e.$legacy||null;
            case 'get_animatorStateInfo':return e.$current?{...e.$current.state}:emptyState();
            case 'get_animatorClipInfo':return e.$current?{...e.$current.info}:clipInfo(null,0);
            case 'get_data':return e.stringParameter;
            case 'set_data':e.stringParameter=value;return;
        }
        const key=name.slice(4);
        if(name.startsWith('get_'))return e[key];
        if(name.startsWith('set_')){
            e[key]=key==='time'||key==='floatParameter'?Math.fround(value):value;
            return;
        }
        throw S.exception('Unknown AnimationEvent method '+name);
    }
    function change(clip,name,value){
        const target=timeline(clip.$clipData||clip);
        if(name==='get_events')return decode(target).map(snapshot);
        if(name==='AddEvent'){
            if(!value)throw S.exception('event','System.ArgumentNullException');
            const next=snapshot(value),list=decode(target).slice();
            // Unity inserts ahead of events at the same timestamp.
            let i=0;
            while(i<list.length&&list[i].time<next.time)i++;
            list.splice(i,0,next);
            target.values=list;
        }else if(name==='set_events'){
            const list=(value||[]).map(item=>{
                if(!item)throw S.exception('Invalid animation event','System.NullReferenceException');
                return snapshot(item);
            });
            target.values=list.sort((a,b)=>a.time-b.time);
        }else throw S.exception('Unknown AnimationClip method '+name);
        // Change the list atomically. An event receiver can edit the clip
        // while earlier events from this evaluation are still queued.
        if(clip.$created||clip.legacy&&clip.$clipData&&S.clipPlayer?.edits)S.clipPlayer.edits.measure(clip);
    }
    function read(track){
        return track.values??(track.authored.length?decode(track):track.authored);
    }
    function deliver(c,e,context){
        const n=c.$node;
        if(!n||n.dead||!S.active(n))return;
        const name=e.functionName;
        let found=false;
        for(const receiver of n.scripts.slice()){
            if(n.dead||receiver.$dead)continue;
            const table=S.doc.types?.[receiver.$type]?.$events;
            if(!table||!Object.prototype.hasOwnProperty.call(table,name))continue;
            const [id,kind,expected]=table[name];
            const args=[receiver];
            if(kind==='event'||kind==='info'){
                const data=snapshot(e);
                if(kind==='info'){data.$type='AnimationEventInfo';data.$struct=true}
                if(context.legacy)data.$legacy=context.legacy;
                else data.$current=context;
                args.push(data);
            }else if(kind){
                const value=e[kind];
                if(expected&&value!=null&&!S.matches(value,expected))continue;
                args.push(value);
            }
            found=true;
            S.run(id,args);
        }
        if(!found&&!e.messageOptions)
            S.adapter.log?.('AnimationEvent '+name+' has no receiver on '+n.name);
    }
    return {timeline,read,change,signal,deliver,clipInfo,emptyState};
}
