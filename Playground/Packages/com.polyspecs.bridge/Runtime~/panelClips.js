// UI Toolkit clips use panel time. Reuse the ordinary curve evaluator so
// tangent weights, step keys and wrap modes agree with AnimationCurve.
function polyPanelClips(M,S,dirty,read,degrees){
    const api='UIElements.',type=api+'UIAnimationClip';
    const assets=S.doc.panelClips.map(row=>({$type:type,$asset:true,name:row.name,length:row.length,
        tracks:row.tracks.map(t=>({key:t.key,curve:S.curves.decode(t.curve)}))}));
    const directions=['normal','reverse','alternate','alternate-reverse'],states=['running','paused'];
    const defaults={animationNames:null,animationDuration:0,animationDelay:0,animationDirection:0,
        animationPlayStates:0,animationIterationCount:1};
    const animationKeys=Object.keys(defaults);
    const canonical=k=>k==='animationName'||k==='unityAnimationClip'?'animationNames':
        k==='animationPlayState'?'animationPlayStates':k;
    const count=value=>({$type:api+'AnimationIterationCount',$struct:true,m_Value:value});
    const entry=(a,i,base)=>a?.length?a[i%a.length]:base;
    const active=new Set(),clock=()=>S.time.unscaledTime;
    function sheet(key,tokens){
        const mode=canonical(key),rows=[{}];
        for(const [tag,raw,unit] of tokens){
            if(tag===11){rows.push({});continue}
            const row=rows[rows.length-1];
            let k,value;
            if(tag===6||raw==='none'){
                k='animationNames';value=tag===6?(raw?.$asset===true?raw:S.decode(raw)):null;
                if(value&&value.$type!==type)return;
            }else if(tag===3&&(unit===3||unit===4)){
                k=mode==='animationDelay'||row.animationDuration!=null?'animationDelay':'animationDuration';
                value=Math.fround(raw*(unit===4?.001:1));
                if(k==='animationDuration'&&value<0)return;
            }else if(tag===2||raw==='infinite'){
                k='animationIterationCount';value=tag===2?Math.max(0,raw):Infinity;
            }else if(directions.includes(raw)){
                k='animationDirection';value=directions.indexOf(raw);
            }else if(states.includes(raw)){
                k='animationPlayStates';value=states.indexOf(raw);
            }else if(raw==='initial'||raw==='unset'){
                if(mode==='animation')Object.assign(row,defaults);
                else row[mode]=defaults[mode];
                continue;
            }else return;
            if((mode!=='animation'&&mode!==k)||k in row)return;
            row[k]=value;
        }
        if(rows.some(r=>!Object.keys(r).length))return;
        const result={};
        for(const k of mode==='animation'?animationKeys:[mode])
            result[k]=rows.map(r=>k in r?r[k]:defaults[k]);
        return result;
    }
    function style(e,key,get,resolved,value){
        const k=canonical(key);
        const scalar=key==='animationPlayState'||key==='unityAnimationClip';
        if(!get){
            if(value==null||value.keyword===1)delete e.style[k];
            else{
                const source=value.$style||value.$struct&&('m_Keyword' in value)?value.value??value.m_Value:value;
                const list=scalar?[source]:source;
                e.style[k]=Array.isArray(list)?list.map(v=>k==='animationIterationCount'?v.m_Value??v:v):[defaults[k]];
            }
            dirty(e);return;
        }
        const own=Object.prototype.hasOwnProperty.call(e.style,k);
        let a=resolved?e.style[k]??[defaults[k]]:own?e.style[k]:null;
        if(a&&k==='animationIterationCount')a=a.map(count);
        if(resolved)return scalar?a[0]??defaults[k]:a.slice();
        if(key==='unityAnimationClip')return {$type:api+'StyleUIAnimationClip',$struct:true,m_Value:a?.[0]??null,m_Keyword:own?0:1};
        return {$style:true,$type:api+(scalar?'StyleEnum`1':'StyleList`1'),$struct:true,
            value:scalar?a?.[0]??0:a?.slice()??null,keyword:own?0:1};
    }
    function child(root,name){
        for(const item of root.children)if(item.name===name)return item;
        for(const item of root.children){
            const found=child(item,name);if(found)return found;
        }
    }
    function resolve(root,path){
        let e=root;
        for(const name of path){
            if(!e)return null;
            if(e===root&&e.name===name)continue;
            e=child(e,name);
        }
        return e;
    }
    const channels=new Map();
    function binding(key){
        let fn=channels.get(key);
        if(fn)return fn;
        const [name,part,axis]=key.split('.'),k=name[0].toLowerCase()+name.slice(1);
        fn=(e,out,n)=>{
            const current=out[k]??read(e,k),set=n!==undefined;
            if(k==='rotate'){
                if(!set)return typeof current==='number'?current:degrees(current.angle);
                out[k]=n;
            }else if(part==null){
                if(!set)return current?.value??current??0;
                out[k]=n;
            }else if(part==='unit'||part==='value'){
                const v=typeof current==='number'?{unit:0,value:current}:current;
                if(!set)return v[part]??0;
                out[k]={...v,[part]:part==='unit'?n|0:n};
            }else if(axis){
                const x=current?.[part]??0,v=typeof x==='number'?{value:x,unit:0}:x;
                if(!set)return v[axis]??0;
                out[k]={...current,[part]:{...v,[axis]:axis==='unit'?n|0:n}};
            }else{
                const v=k==='scale'&&current.value?current.value:current;
                if(!set)return v[part]??0;
                out[k]={...v,[part]:n};
            }
            return k;
        };
        channels.set(key,fn);
        return fn;
    }
    function channel(node,path){
        const names=path.split('/'),fn=binding(names.pop());
        for(let i=0;i<names.length;i++)names[i]=names[i].slice(1);
        let last,root;
        return value=>{
            const next=node.document?.root;
            if(!next)return 0;
            if(!last||root!==next||last.panel!==next.panel){
                root=next;last=resolve(root,names);
            }
            if(!last)return 0;
            const result=fn(last,last.controlled,value);
            if(value!==undefined)dirty(last,result);
            return result;
        };
    }
    // A style animation covers the cascade for its duration. Removing the
    // animation reveals the current underlying value, including edits made
    // while a clip was playing. Animator tracks have their own layer.
    function install(e){
        e.animated=Object.create(e.skin||null);
        e.controlled=Object.create(e.animated);
        e.style=Object.create(e.controlled);
    }
    function release(e){
        if(!e.clips)return;
        for(const k of Object.keys(e.animated))delete e.animated[k];
        active.delete(e);
        e.clips=null;
    }
    function sample(e,now,notify){
        const out=e.animated;
        let playing=false;
        for(const k of Object.keys(out)){
            delete out[k];
            if(notify)dirty(e,k);
        }
        for(const item of e.clips){
            if(!item)continue;
            const {clip,duration,iterations,direction,delay}=item;
            if(!item.pause)item.elapsed+=Math.max(0,now-item.now);
            item.now=now;
            const t=item.elapsed-delay;
            if(!iterations||!duration)continue;
            const finished=t>=duration*iterations;
            if(!finished&&!item.pause)playing=true;
            if(t<0)continue;
            const position=finished?iterations:t/duration;
            const lap=finished?Math.ceil(position)-1:Math.floor(position);
            const reverse=(direction&1)^(direction>=2&&(lap&1));
            const f=position-lap,time=clip.length*(reverse?1-f:f);
            for(const track of clip.tracks){
                const value=S.curves.evaluate(track.curve,time);
                const key=binding(track.key)(e,out,value);
                if(notify)dirty(e,key);
            }
        }
        if(playing)active.add(e);else active.delete(e);
    }
    function layout(e){
        const keys=e.style.animationNames,prior=e.clips;
        if(!keys?.length){
            if(prior)release(e);
            return;
        }
        let changed=!prior||prior.length!==keys.length;
        const now=clock(),next=[];
        for(let i=0;i<keys.length;i++){
            const clip=keys[i],existing=prior?.[i];
            if(!clip){next.push(null);changed=changed||!!existing;continue}
            const state=existing?.clip===clip?existing:{clip,elapsed:0,now};
            const duration=entry(e.style.animationDuration,i,0)||clip.length;
            const delay=entry(e.style.animationDelay,i,0);
            const direction=entry(e.style.animationDirection,i,0);
            const pause=!!entry(e.style.animationPlayStates,i,0);
            const iterations=entry(e.style.animationIterationCount,i,1);
            if(state.duration!==duration||state.delay!==delay||state.direction!==direction||
                state.pause!==pause||state.iterations!==iterations){
                changed=true;
                if(state.pause!==pause)state.now=now;
                Object.assign(state,{duration,delay,direction,pause,iterations});
            }
            next.push(state);
        }
        if(changed){
            e.clips=next;
            sample(e,now,false);
        }
    }
    function tick(){
        const now=clock();
        for(const e of active){
            if(e.panel?.shown&&e.clips)sample(e,now,true);
            else release(e);
        }
    }
    return {asset:i=>assets[i],channel,style,sheet,install,layout,tick,release};
}
