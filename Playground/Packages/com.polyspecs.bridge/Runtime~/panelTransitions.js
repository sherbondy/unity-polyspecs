// The USS and Experimental animation APIs share easing curves.
function polyPanelEasing(S){
    function bounce(t){
        const k=2.75;
        if(t<1/k)return 7.5625*t*t;
        const d=t<2/k?t-1.5/k:t<2.5/k?t-2.25/k:t-2.625/k;
        return 7.5625*d*d+(t<2/k?.75:t<2.5/k?.9375:.984375);
    }
    function inward(mode,t,extra){
        switch(mode){
            case 'Sine':return 1-Math.cos(t*Math.PI*.5);
            case 'Quad':return t*t;
            case 'Cubic':return t*t*t;
            case 'Power':return Math.pow(t,extra);
            case 'Back':{
                const n=extra??1.70158;
                return t*t*((n+1)*t-n);
            }
            case 'Elastic':
                if(t===0||t===1)return t;
                return Math.pow(2,10*(t-1))*Math.cos((t-1)*Math.PI*2/.3);
            case 'Bounce':return 1-bounce(1-t);
            case 'Circ':return 1-Math.sqrt(1-t*t);
        }
        throw S.exception('Unknown UI Toolkit easing '+mode);
    }
    function ease(name,t,extra){
        if(name==='Linear')return t;
        if(name==='Step')return +(t>=.5);
        if(name==='InOutSine')return (1-Math.cos(Math.PI*t))*.5;
        if(name.startsWith('InOut')){
            const mode=name.slice(5);
            return t<.5?.5*inward(mode,t*2,extra):1-.5*inward(mode,2-t*2,extra);
        }
        if(name==='OutSine')return Math.sin(Math.PI*t*.5);
        return name.startsWith('Out')?1-inward(name.slice(3),1-t,extra):inward(name.slice(2),t,extra);
    }
    return ease;
}

// The initial computed style has no previous frame. Later writes expose
// their target through IStyle, while painting and IResolvedStyle track the
// live value. Queue signals until the panel update so handlers can mutate
// the hierarchy, reverse an animation or start another one.
function polyPanelTransitions(M,S,read,dirty,emit,degrees){
    const {copy,clamp,mix,color,v}=M,api='UIElements.',curve=polyPanelEasing(S);
    const active=new Set(),events=[];
    const modes=['Ease','EaseIn','EaseOut','EaseInOut','Linear',...['Sine','Cubic','Circ','Elastic','Back','Bounce']
        .flatMap(kind=>['EaseIn','EaseOut','EaseInOut'].map(prefix=>prefix+kind))];
    const css=k=>(k.startsWith('unity')?'-':'')+k.replace(/[A-Z]/g,c=>'-'+c.toLowerCase());
    const scalar=new Set(['opacity','flexGrow','flexShrink','borderTopWidth','borderRightWidth','borderBottomWidth','borderLeftWidth']);
    const lengths=/^(?:width|height|(?:min|max)(?:Width|Height)|left|top|right|bottom|fontSize|rowGap|columnGap|flexBasis|border(?:Top|Bottom)(?:Left|Right)Radius|(?:padding|margin)(?:Top|Left|Right|Bottom))$/;
    const listKeys={transitionDuration:'times',transitionDelay:'delays',transitionTimingFunction:'easing',transitionProperty:'keys'};
    const list=k=>Object.prototype.hasOwnProperty.call(listKeys,k);
    const entry=(xs,i,fallback)=>xs?.length?xs[i%xs.length]:fallback;
    const seconds=t=>typeof t==='number'?t:t.value*(t.unit===1?.001:1);
    function options(e,key){
        const k=listKeys[key],override=e.timing?.[k];
        if(override)return override;
        const raw=e.skin?.[key]??e.raw.transition?.[k];
        if(k==='keys')return raw||['all'];
        if(k==='easing')return (raw||['Ease']).map(name=>functionValue(Math.max(0,modes.indexOf(name))));
        return (raw||[0]).map(t=>timeValue(t?.time??t,t?.unit||0));
    }
    function definition(e,k){
        const name=css(k),keys=options(e,'transitionProperty');
        // The last applicable property wins. Shorter lists wrap.
        for(let i=keys.length-1;i>=0;i--){
            const prop=keys[i];
            if(prop!=='all'&&prop!==name&&!(prop==='margin'&&name.startsWith('margin-'))&&
                !(prop==='padding'&&name.startsWith('padding-')))continue;
            const duration=Math.max(0,seconds(entry(options(e,'transitionDuration'),i,0)));
            const delay=seconds(entry(options(e,'transitionDelay'),i,0));
            const mode=entry(options(e,'transitionTimingFunction'),i,null);
            if(duration+delay>0)return {name,duration,delay,easing:modes[mode?.mode??mode??0]||'Ease'};
            break;
        }
        return null;
    }
    function easing(name,t){
        if(t<=0||t>=1)return t;
        if(name==='Ease')return t*(1.8-t*(.6+.2*t));
        const which=name.replace(/^Ease/,'');
        return curve(['In','Out','InOut'].includes(which)?which+'Quad':which,t);
    }
    function length(a,b,ratio){
        const x=typeof a==='number'?a:a.value,y=typeof b==='number'?b:b.value;
        if((a.unit||0)!==(b.unit||0)&&x!==0&&y!==0)return null;
        const unit=(x===0?b:a).unit||0;
        return typeof a==='number'&&typeof b==='number'?mix(x,y,ratio):{...b,unit,value:mix(x,y,ratio)};
    }
    const xyz=(a,b,t)=>v(mix(a.x,b.x,t),mix(a.y,b.y,t),mix(a.z,b.z,t));
    function interpolate(k,a,b,t){
        if(a==null||b==null||a.keyword||b.keyword)return null;
        if(scalar.has(k)&&typeof a==='number'&&typeof b==='number')return mix(a,b,t);
        if(lengths.test(k))return length(a,b,t);
        if((k==='color'||k.endsWith('Color'))&&a.r!=null&&b.r!=null)
            return color(mix(a.r,b.r,t),mix(a.g,b.g,t),mix(a.b,b.b,t),mix(a.a,b.a,t));
        if(k==='scale')return xyz(a.value||a,b.value||b,t);
        if((k==='translate'||k==='transformOrigin')&&a.x!=null&&b.x!=null){
            const x=length(a.x,b.x,t),y=length(a.y,b.y,t);
            if(x!=null&&y!=null)return {...b,x,y,z:mix(a.z||0,b.z||0,t)};
        }
        if(k==='rotate'&&a.angle&&b.angle)
            return {...b,axis:xyz(a.axis,b.axis,t),angle:{...b.angle,unit:0,value:mix(degrees(a.angle),degrees(b.angle),t)}};
        return null;
    }
    function same(a,b){
        if(a===b)return true;
        if(a==null||b==null)return false;
        if(typeof a==='number')return a===b.value&&!b.unit;
        if(typeof b==='number')return b===a.value&&!a.unit;
        if(typeof a!=='object'||typeof b!=='object')return false;
        for(const key of Object.keys(a))if(key[0]!=='$'&&!same(a[key],b[key]))return false;
        for(const key of Object.keys(b))if(key[0]!=='$'&&!(key in a))return false;
        return true;
    }
    function set(e,k,x,clear=false){
        if(e.panel?.resetItems?.size&&boxField(k)&&!same(e.underBox&&k in e.underBox?e.underBox[k]:e.style[k],x)){
            e.panel.requestMeasure=true;
            e.panel.dirty=true;
        }
        if(clear)delete e.style[k];else e.style[k]=x;
        if(k.startsWith('padding'))e.repaint=true;
        dirty(e,k);
    }
    function signal(item,type,elapsed){
        events.push({e:item.e,panel:item.e.panel,type,key:item.name,elapsed});
    }
    function cancel(item,detach=false){
        active.delete(item);
        item.e.transitions.delete(item.k);
        if(!detach)signal(item,'Cancel',Math.max(0,Math.min(S.time.unscaledTime-item.start,item.duration)));
    }
    function detach(e){
        if(e.boxCache)release(e);
        e.inlineReset=null;
        if(e.transitions)for(const item of e.transitions.values()){
            cancel(item,true);set(e,item.k,item.target,item.clear);
        }
        e.appliedFrame=null;
    }
    const animatable=k=>scalar.has(k)||lengths.test(k)||k==='color'||k.endsWith('Color')||
        k==='scale'||k==='rotate'||k==='translate'||k==='transformOrigin';
    function write(e,k,value,sheet=false){
        const clear=value?.keyword===1;
        if(list(k)){
            const part=listKeys[k];
            if(!e.timing)e.timing=Object.create(null);
            if(clear)delete e.timing[part];
            else e.timing[part]=Array.isArray(value)?value.map(copy):[];
            if(part==='keys'&&e.transitions)for(const item of e.transitions.values()){
                if(!definition(e,item.k)){
                    cancel(item);set(e,item.k,item.target,item.clear);
                }
            }
            dirty(e);return;
        }
        const prior=e.transitions?.get(k);
        if(!prior&&(!e.raw.transition&&!e.timing&&!e.skin?.transitionDuration||!animatable(k)))return set(e,k,value,clear);
        const old=read(e,k);
        if(clear){
            const before=e.style[k];
            delete e.style[k];value=read(e,k);
            if(before!==undefined)e.style[k]=before;
        }
        if(prior&&prior.clear===clear&&same(prior.target,value)){prior.sheet=sheet;return}
        if(prior)cancel(prior);
        const timing=e.panel&&e.appliedFrame!=null&&S.time.frameCount>Math.max(1,e.appliedFrame)&&
            !same(old,value)&&definition(e,k);
        if(!timing||interpolate(k,old,value,0)==null)return set(e,k,value,clear);
        let factor=1,reverse=old;
        if(prior&&same(prior.reverse,value)){
            // CSS reversing-shortening factor uses the previous eased
            // progress and preserves the start of the reversed leg.
            factor=clamp(Math.abs(prior.eased*prior.factor+1-prior.factor));
            reverse=prior.target;
            timing.duration*=factor;
            if(timing.delay<0)timing.delay*=factor;
        }
        if(timing.duration+timing.delay<=0)return set(e,k,value,clear);
        const item={e,k,sheet,...timing,old:copy(old),target:copy(value),clear,reverse,factor,
            start:S.time.unscaledTime+timing.delay,started:false,eased:0};
        if(!e.transitions)e.transitions=new Map();
        e.transitions.set(k,item);active.add(item);
        signal(item,'Run',Math.max(0,-item.delay));
    }
    function cascade(e,before){
        if(!before)return;
        // A computed style sits below script overrides. While a selector
        // animates, keep a temporary painted value above the new cascade.
        // Remove it on completion so the next class or hover can take effect.
        const skin=e.skin;
        if(!skin.transitionDuration&&!e.raw.transition&&!e.timing&&!e.transitions?.size)return;
        for(const k of new Set([...Object.keys(skin),...Object.keys(before)])){
            if(list(k))continue;
            const prior=e.transitions?.get(k);
            if(!prior?.sheet&&Object.prototype.hasOwnProperty.call(e.style,k))continue;
            if(!prior&&!animatable(k)||!prior&&same(before[k],skin[k]))continue;
            const desired=skin[k];
            if(prior&&same(before[k],desired)&&definition(e,k))continue;
            if(prior&&!definition(e,k)){
                cancel(prior);set(e,k,null,true);continue;
            }
            if(!prior){
                if(before[k]===undefined)delete skin[k];else skin[k]=before[k];
                const old=read(e,k);
                if(desired===undefined)delete skin[k];else skin[k]=desired;
                e.style[k]=old;
            }
            write(e,k,{keyword:1},true);
        }
    }
    function tick(){
        const now=S.time.unscaledTime;
        for(const item of active){
            if(now+1e-9<item.start)continue;
            if(!item.started){item.started=true;signal(item,'Start',Math.max(0,-item.delay))}
            const {e,k,old,target,start,duration,clear}=item;
            const done=now-start+1e-9>=duration;
            if(done){
                e.transitions.delete(k);active.delete(item);
                set(e,k,target,clear);signal(item,'End',duration);
            }else{
                item.eased=easing(item.easing,clamp((now-start)/duration));
                set(e,k,interpolate(k,old,target,item.eased));
            }
        }
        if(events.length)for(const {e,panel,type,key,elapsed} of events.splice(0)){
            if(panel&&e.panel===panel)emit(e,'Transition'+type,{stylePropertyNames:[key],elapsedTime:elapsed},true);
        }
    }
    function timeValue(value,unit=0){return {$type:api+'TimeValue',$struct:true,value,unit}}
    function functionValue(mode){return {$type:api+'EasingFunction',$struct:true,mode}}
    // InlineStyleAccess.Clear restores the matched style immediately,
    // but the layout getters still describe the last computed layout.
    // Keep that result until the panel next measures a changed box.
    const boxField=k=>/^(?:width|height|top|left|bottom|right|(?:min|max)(?:Width|Height)|border(?:Left|Right|Top|Bottom)Width|(?:padding|margin)(?:Top|Left|Right|Bottom))$/.test(k);
    function save(e,keys){
        if(!e.skin||!e.placement||!e.panel)return;
        for(const k of keys)if(boxField(k)){
            if(!e.boxCache){
                e.boxCache=Object.create(null);
                e.boxPanel=e.panel;
                (e.panel.resetItems??=new Set()).add(e);
            }
            e.boxCache[k]=copy(e.style[k]);
        }
    }
    function restore(e,target){
        if(target&&e.underBox)for(const k in e.underBox){
            const value=e.underBox[k];
            if(value===undefined)delete target[k];else target[k]=value;
        }
    }
    function release(e){
        if(!e.boxCache)return;
        e.boxPanel?.resetItems?.delete(e);
        restore(e,e.skin);
        delete e.boxPanel;
        delete e.boxCache;
        delete e.underBox;
    }
    function pin(e){
        if(!e.boxCache)return;
        e.underBox=Object.create(null);
        for(const key in e.boxCache){
            e.underBox[key]=e.skin[key];
            e.skin[key]=e.boxCache[key];
        }
    }
    function remeasure(e,before){
        const panel=e.panel;
        if(!before||!panel?.resetItems?.size)return;
        for(const k of new Set([...Object.keys(before),...Object.keys(e.skin)])){
            if(boxField(k)&&!same(before[k],e.skin[k])){
                panel.requestMeasure=true;
                return;
            }
        }
    }
    function unpin(panel){
        if(!panel.requestMeasure)return;
        panel.requestMeasure=false;
        if(panel.resetItems)for(const e of panel.resetItems)release(e);
    }
    function clear(e,source){
        // Keep the IStyle object itself alive. Scripts may hold it across a
        // change of theme or recycle an item inside a collection view.
        if(e.transitions)for(const item of e.transitions.values())cancel(item);
        e.timing=null;
        const keys=Object.keys(e.style).filter(k=>k!=='$owner');
        const changed=!!e.raw.inline?.length&&(source||keys.some(k=>e.raw.inline.includes(k)));
        restore(e,e.skin);
        save(e,keys);
        for(const key of keys)delete e.style[key];
        if(source&&e.raw.inline?.length){
            const baseline=e.raw.withoutInline;
            const r=e.raw={...e.raw,inline:null,withoutInline:null};
            if(baseline){
                delete r.anchors;delete r.inset;delete r.origin;
                delete r.transition;delete r.filter;delete r.backdropFilter;
                delete r.backgroundPositionX;delete r.backgroundPositionY;
                delete r.backgroundRepeat;delete r.backgroundSize;
                Object.assign(r,baseline);
            }
        }
        if(e.skin){
            if(source)e.inlineReset=null;
            else if(e.raw.inline?.length){
                for(const k of keys)if(e.raw.inline.includes(k))(e.inlineReset??=new Set()).add(k);
            }
            if(changed)S.toolkit.styles.apply(e);
            pin(e);
        }
        e.repaint=true;
        dirty(e);
    }
    function style(e,k,resolved){
        if(list(k)){
            if(resolved)return options(e,k).map(copy);
            const values=e.timing?.[listKeys[k]];
            return {$style:true,$type:api+'StyleList`1',$struct:true,value:values?.map(copy)??null,keyword:values?0:1};
        }
        if(resolved)return copy(read(e,k));
        // IStyle exposes the inline declaration, even while a transition is
        // running. Only IResolvedStyle sees inherited values or the theme.
        const pending=e.transitions?.get(k);
        const written=pending?!pending.sheet&&!pending.clear:Object.prototype.hasOwnProperty.call(e.style,k);
        const value=written?(pending?pending.target:e.style[k]):null;
        const keyword=written?value?.keyword||0:1;
        const empty=k==='color'||k.endsWith('Color')?color(0,0,0,0):0;
        return {$style:true,$struct:true,value:keyword?empty:copy(value),keyword};
    }
    const types=new Set(['TimeValue','EasingFunction','StyleList`1','StylePropertyName','StylePropertyNameCollection',
        'StylePropertyNameCollection+Enumerator','ITransitionEvent','TransitionEventBase`1']);
    function call(kind,name,x,a,b,param,set){
        const get=name.startsWith('get_'),key=name.slice(4);
        if(kind==='ITransitionEvent'||kind==='TransitionEventBase`1')return x[key];
        if(kind==='StylePropertyNameCollection'){
            if(name==='Contains')return +x.includes(a);
            return {$struct:true,$type:api+'StylePropertyNameCollection+Enumerator',items:x,i:-1};
        }
        if(kind==='StylePropertyNameCollection+Enumerator'){
            if(name==='MoveNext'){
                const next={...x,i:Math.min(x.items.length,x.i+1)};
                set(next);return +(next.i<next.items.length);
            }
            if(name==='get_Current')return x.items[x.i]??null;
            if(name==='Reset')set({...x,i:-1});
            return;
        }
        if(kind==='StylePropertyName'){
            if(name==='IsNullOrEmpty')return +!a;
            if(name==='ToString')return x||null;
            if(name==='GetHashCode')return S.doc.toolkit.propertyIds?.[x]||0;
            if(name==='Equals')return +(x===a);
            if(name==='op_Equality'||name==='op_Inequality')return +((a===b)===(name==='op_Equality'));
            const ids=S.doc.toolkit.propertyIds;
            return set(a&&(ids?Object.prototype.hasOwnProperty.call(ids,a):/^-?[a-z][a-z0-9-]*$/.test(a))?a:null);
        }
        if(name==='op_Equality'||name==='op_Inequality'||name==='Equals'){
            const l=name==='Equals'?x:a,r=name==='Equals'?a:b;
            const eq=kind==='StyleList`1'?l?.keyword===r?.keyword&&same(l?.value,r?.value):same(l,r?.$box?r.value:r);
            return +(eq===(name!=='op_Inequality'));
        }
        if(get)return kind==='StyleList`1'&&key==='value'&&x.keyword?null:x[key];
        if(name.startsWith('set_')){
            const value={...x,[key]:a};
            if(kind==='StyleList`1'&&key==='value')value.keyword=0;
            set(value);return;
        }
        if(kind==='StyleList`1'){
            const first=x?.value?.[0],member=first?.$type===api+'TimeValue'?'TimeValue':
                first?.$type===api+'EasingFunction'?'EasingFunction':'StylePropertyName';
            if(name==='ToString'){
                if(x.keyword)return ['Undefined','Null','Auto','None','Initial'][x.keyword];
                return x.value==null?null:'System.Collections.Generic.List`1[UnityEngine.UIElements.'+member+']';
            }
            if(name==='GetHashCode'){
                let code=0;
                for(const v of x.value||[])code=Math.imul(code,397)^call(member,'GetHashCode',v);
                return Math.imul(code,397)^x.keyword;
            }
            const keyword=param===api+'StyleKeyword';
            return set({$type:api+kind,$style:true,$struct:true,value:keyword?null:a,keyword:keyword?a:0});
        }
        if(kind==='TimeValue'){
            if(name==='ToString')return x.value+(x.unit?'ms':'s');
            if(name==='GetHashCode')return Math.imul(M.floatHash(x.value),397)^x.unit;
            return set(timeValue(a,name==='Milliseconds'?1:b||0));
        }
        if(name==='GetHashCode')return x.mode;
        if(name==='ToString')return modes[x.mode]||String(x.mode);
        return set(functionValue(a));
    }
    return {tick,detach,write,style,types,call,cascade,clear,pin,unpin,restore,remeasure};
}
