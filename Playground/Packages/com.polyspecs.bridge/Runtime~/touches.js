// A finger is a reusable hardware slot. A touch is one lifetime in that slot.
// Keep raw controls, history events and the per-frame Enhanced Touch view separate.
// Entries use Input System phase numbers. Only legacy Touch uses TouchPhase.
function polyTouches(M,S,settings,screen,control){
    const {copy,clamp,v2}=M;
    const Began=1,Moved=2,Ended=3,Canceled=4,Stationary=5;
    const max=10,depth=64,links=new Map(),events=[],empty=[];
    const byFinger=[],fingers=[],changes=Object.create(null);
    const kind='InputSystem.EnhancedTouch.';
    let next=1,primary=null,orphan=false,enhanced=0,legacyMulti=true,asMouse=true,revision=0;
    let active=[],legacy=[],recent=[],inUse=false;
    function base(){
        return {touchId:0,phase:0,position:v2(),delta:v2(),startPosition:v2(),pressure:0,
            startTime:0,time:0,tapCount:0,isTap:false,down:-1,up:-1,tapped:-1};
    }
    for(let i=0;i<max;i++){
        byFinger.push(base());
        fingers.push({$type:kind+'Finger',index:i,records:[]});
    }
    // Pointer.pressure has a default value of one before the first contact.
    const main={...base(),pressure:1},all=[main,...byFinger];
    const live=t=>t.phase===Began||t.phase===Moved||t.phase===Stationary;
    const down=t=>t.phase===Began;
    const current=()=>S.time.frameCount;
    const elapsed=()=>S.time.unscaledTime;
    const diff=(a,b)=>v2(a.x-b.x,a.y-b.y);
    const height=()=>Math.round(S.screen.width/(S.doc.aspect||1.5));
    const zero=v2();
    function end(source){
        const p=links.get(source);
        if(p)sample(source,p.x,p.y,false,0,true,true);
    }
    function sample(source,x,y,held,pressure,cancel=false,lost=false){
        if(!Number.isFinite(x)||!Number.isFinite(y)||S.paused&&!lost)return false;
        let p=links.get(source);
        if(cancel)held=false;
        if(!held&&!p)return false;
        x=clamp(x);y=clamp(y);
        pressure=held?(Number.isFinite(pressure)?clamp(pressure):1):0;
        const phase=!held?(cancel?Canceled:Ended):p?Moved:Began;
        if(phase===Began){
            // Leave room for all ten terminal events. Coalesce moves, never
            // discard a release or let a source pin the input queue forever.
            if(events.length>=246||links.size>=max)return false;
            if(next>2147483647)next=1;
            p={id:next++};links.set(source,p);
        }else if(phase===Moved){
            if(p.x===x&&p.y===y&&p.pressure===pressure)return true;
            const tail=events[events.length-1];
            if(tail?.phase===Moved&&tail.id===p.id)events.pop();
            if(events.length>=246)return false;
        }else links.delete(source);
        p.x=x;p.y=y;p.pressure=pressure;
        events.push({id:p.id,source,phase,x,y,pressure,lost});
        inUse=true;
        return true;
    }
    function clearHistory(){
        for(const f of fingers){
            for(const r of f.records)r.valid=false;
            f.records.length=0;
        }
        active=[];
    }
    function suspend(){
        // A device pause can interrupt a touch between update calls. Cancel
        // committed lifetimes once, and discard any that never reached a game.
        events.length=0;links.clear();
        for(const c of byFinger)if(live(c)){
            events.push({id:c.touchId,source:c.source,phase:Canceled,x:c.position.x/S.screen.width,
                y:c.position.y/height(),pressure:0,lost:true});
        }
        active=[];legacy=[];recent=[];inUse=events.length>0;
        for(const c of all)if(!live(c)){c.tapCount=0;c.isTap=false;c.delta=zero}
    }
    function record(f,c,began){
        const list=f.records,prev=list[0];
        const delta=began||!prev||prev.touchId!==c.touchId?c.delta:diff(c.delta,prev.delta);
        const r={...c,valid:true,step:current(),finger:f,delta,accumulated:c.delta,
            startStep:began?current():prev?.startStep};
        list.unshift(r);
        if(list.length>depth)list.pop().valid=false;
        const key=began?'onFingerDown':live(c)?'onFingerMove':'onFingerUp';
        if(changes[key])S.broadcast(changes[key],[f]);
    }
    function write(e){
        const began=e.phase===Began;
        const i=byFinger.findIndex(c=>began?!live(c):live(c)&&c.touchId===e.id);
        if(i<0)return;
        const now=elapsed(),c=byFinger[i],point=v2(e.x*S.screen.width,e.y*height());
        if(began){
            c.startTime=now;c.startPosition=point;c.down=current();c.index=i;
            c.delta=zero;c.source=e.source;c.touchId=e.id;
            if(!live(main)){primary=e.id;orphan=false}
        }else{
            c.delta=v2(c.delta.x+(point.x-c.position.x),c.delta.y+(point.y-c.position.y));
        }
        // The first screen contact also feeds the compatibility pointer.
        // The Input System module needs the original finger and lifetime
        // even after a different contact becomes Point.activeControl.
        if(S.ui&&(e.source>=3||e.source===0&&S.doc.moduleInput))
            S.ui.contact(e.source,e.x,e.y,began||e.phase===Moved,e.phase===Canceled,
                e.id,i,primary===e.id,e.pressure);
        c.deltaTime=began?0:now-c.time;
        c.position=point;c.phase=e.phase;c.pressure=e.pressure;c.time=now;
        c.isTap=false;
        if(!live(c)){
            c.up=current();
            const d=diff(point,c.startPosition);
            if(!e.lost&&now-c.startTime<=settings.defaultTapTime&&d.x*d.x+d.y*d.y<=settings.tapRadius*settings.tapRadius){
                c.isTap=true;c.tapCount=(c.tapCount+1)&255;c.tapped=current();
            }
        }
        if(primary===e.id){
            const down=main.down,up=main.up,tap=main.tapped;
            Object.assign(main,c);
            main.down=began?current():down;main.up=up;main.tapped=tap;
            if(!live(c)){
                primary=null;
                orphan=byFinger.some(live);
                if(orphan){main.phase=Moved;main.isTap=false}
                else {main.up=current();if(c.isTap)main.tapped=current()}
            }
        }else if(orphan&&!live(c)&&!byFinger.some(live)){
            orphan=false;main.phase=Ended;main.up=current();
        }
        c.pulsing=c.isTap;
        revision++;
        if(enhanced)record(fingers[i],c,began);
        S.actions.contactChange(i);
        if(c.pulsing){
            c.pulsing=false;revision++;
            S.actions.contactChange(i);
        }
        const last=recent[recent.length-1];
        if(last&&last.touchId===c.touchId)recent[recent.length-1]={...c};
        else recent.push({...c});
    }
    function last(f){return f.records[0]}
    function latest(f){
        const r=last(f);
        return r&&(live(r)||r.step===current())?r:null;
    }
    function present(){
        const step=current(),values=[];
        for(const f of fingers){
            const group=[];
            let prior=0;
            for(const r of f.records){
                if(!live(r)&&r.step<step&&!(r.startStep===r.step&&r.step===step-1))break;
                if(r.touchId===prior)continue;
                prior=r.touchId;
                // A contact which began and changed in one input update
                // occupies two game frames, even if the finger was reused.
                const first=r.startStep===step,delayed=r.startStep===r.step&&r.step===step-1;
                const still=r.step!==step&&(!delayed||down(r));
                group.push({...r,record:r,phase:first?Began:still?Stationary:r.phase,
                    position:first?r.startPosition:r.position,delta:first||still?zero:r.accumulated});
                if(r.step<step&&!delayed)break;
            }
            for(let i=group.length-1;i>=0;i--)values.push(group[i]);
        }
        return values;
    }
    function tick(){
        if(!inUse)return;
        const now=elapsed();
        for(let i=0;i<all.length;i++){
            const c=all[i];
            if(c.delta.x||c.delta.y){
                c.delta=zero;revision++;
                if(i)S.actions.contactChange(i-1);
            }
            if(c.tapCount&&now>=c.startTime+settings.defaultTapTime+settings.multiTapDelayTime){
                c.tapCount=0;revision++;
                if(i)S.actions.contactChange(i-1);
            }
        }
        recent=[];
        const count=events.length;
        for(let i=0;i<count;i++)write(events[i]);
        if(count)events.splice(0,count);
        active=enhanced?present():empty;
        const currentIds=new Set();
        legacy=[];
        for(let i=recent.length-1;i>=0;i--){
            const c=recent[i];
            if(!currentIds.has(c.index)){legacy.push(c);currentIds.add(c.index)}
        }
        for(const c of byFinger)if(live(c)&&!currentIds.has(c.index))
            legacy.push({...c,phase:Stationary,deltaTime:now-c.time});
        legacy.sort((a,b)=>a.index-b.index);
        inUse=events.length>0||legacy.length>0||active.length>0||all.some(c=>c.tapCount>0);
    }
    function legacyValue(c){
        return {$type:'Touch',$struct:true,fingerId:c.index,position:copy(c.position),rawPosition:copy(c.position),
            deltaPosition:copy(c.delta),deltaTime:c.deltaTime,phase:[4,0,1,3,4,2][c.phase],
            tapCount:Math.max(1,c.tapCount),type:0,pressure:c.pressure,maximumPossiblePressure:1,
            radius:0,radiusVariance:0,altitudeAngle:0,azimuthAngle:0};
    }
    function input(name,a){
        switch(name){
            case 'get_touchSupported':return 1;
            case 'get_touchPressureSupported':case 'get_stylusTouchSupported':return 0;
            case 'get_multiTouchEnabled':return +legacyMulti;
            case 'set_multiTouchEnabled':legacyMulti=!!a;return;
            case 'get_simulateMouseWithTouches':return +asMouse;
            case 'set_simulateMouseWithTouches':asMouse=!!a;return;
            case 'get_touchCount':return legacyMulti?legacy.length:Math.min(1,legacy.length);
            case 'get_touches':return (legacyMulti?legacy:legacy.slice(0,1)).map(legacyValue);
            case 'GetTouch':
                if(!Number.isInteger(a)||a<0||a>=legacy.length||!legacyMulti&&a!==0)
                    throw S.exception('Touch index out of range');
                return legacyValue(legacy[a]);
        }
    }
    function history(t){
        const record=t.record||t,list=t.finger.records;
        const records=[];
        for(let i=list.indexOf(record)+1;i<list.length&&list[i].touchId===t.touchId;i++)records.push(list[i]);
        return records;
    }
    const invalid={$type:kind+'Touch',valid:false};
    const screenControl=i=>control('<Touchscreen>/'+(i===-1?'primaryTouch':'touch'+i));
    function call(type,name,x,args){
        const k=name.slice(4),a=args[0];
        if(type==='InputSystem.LowLevel.TouchState'){
            if(k==='phase'){if(name.startsWith('set_'))x.phaseId=a;else return x.phaseId||0;return}
            if(k==='isNoneEndedOrCanceled')return +!live({phase:x.phaseId});
            if(k==='isInProgress')return +live({phase:x.phaseId});
            const bit=k==='isPrimaryTouch'?8:k==='isIndirectTouch'?1:16;
            if(name.startsWith('set_')){x.flags=a?x.flags|bit:x.flags&~bit;return}
            return +!!(x.flags&bit);
        }
        if(type==='InputSystem.Touchscreen'){
            if(name==='get_primaryTouch')return screenControl(-1);
            if(name==='get_touches')return fingers.map(f=>screenControl(f.index));
        }
        if(type==='InputSystem.Controls.TouchControl'&&name==='get_isInProgress')return +live(raw(x.name));
        if(type===kind+'EnhancedTouchSupport'){
            if(name==='get_enabled')return +(enhanced>0);
            if(name==='Enable')enhanced++;
            if(name==='Disable'&&enhanced>0&&!--enhanced)clearHistory();
            return;
        }
        if(type===kind+'TouchHistory'){
            if(name==='get_Count')return x.length;
            if(name==='get_Item')return S.at(x,a);
            return {$enumerator:true,values:x,index:-1,version:x.$version||0};
        }
        if(type===kind+'Finger'){
            const contact=latest(x);
            if(k==='index')return x.index;
            if(k==='isActive')return +!!contact;
            if(k==='screen')return screen();
            if(k==='currentTouch')return contact||invalid;
            if(k==='lastTouch')return last(x)||invalid;
            if(k==='screenPosition')return copy(contact?.position||zero);
            if(k==='touchHistory')return x.records.slice();
        }
        if(type===kind+'Touch'){
            if(k==='valid')return +!!((x?.record||x)?.valid);
            if(k==='maxHistoryLengthPerFinger')return depth;
            if(name==='Equals')return +(x===a||!!x&&!!a&&(x.record||x)===(a.record||a));
            if(!enhanced)throw S.exception('Enable EnhancedTouchSupport before reading touches');
            if(k==='activeTouches')return active;
            if(k==='fingers')return fingers;
            if(k==='activeFingers')return fingers.filter(latest);
            if(k==='screens')return [screen()];
            if(name.startsWith('add_')||name.startsWith('remove_')){
                const key=name.split('_')[1];
                changes[key]=S.combine(changes[key],a,name.startsWith('remove_'));return;
            }
            if(k==='finger')return x?.finger||null;
            if(!((x?.record||x)?.valid))throw S.exception('Invalid Enhanced Touch record');
            if(k==='screen')return screen();
            if(k==='inProgress'||k==='isInProgress')return +live(x);
            if(k==='began')return +down(x);
            if(k==='ended')return +!live(x);
            if(k==='screenPosition')return copy(x.position);
            if(k==='startScreenPosition')return copy(x.startPosition);
            if(k==='isTap')return +x.isTap;
            if(k==='radius')return v2();
            if(k==='displayIndex')return 0;
            if(k==='history')return history(x);
            return copy(x[k]);
        }
    }
    function raw(name){
        const slash=name.indexOf('/'),key=slash<0?name:name.slice(0,slash);
        return /^touch[0-9]$/.test(key)?byFinger[+key[5]]:main;
    }
    function read(name){
        const t=raw(name),path=name.replace(/^(?:primarytouch|touch[0-9])\/?/,'').split('/');
        let value;
        switch(path[0]){
            case '':value={$type:'InputSystem.LowLevel.TouchState',$struct:true,touchId:t.touchId,position:t.position,delta:t.delta,
                pressure:t.pressure,radius:zero,startPosition:t.startPosition,startTime:t.startTime,phaseId:t.phase,
                tapCount:t.tapCount,displayIndex:0,flags:(t.touchId===primary?8:0)|(t.pulsing?16:0)};break;
            case 'press':value=+live(t);break;
            case 'tap':value=+!!t.pulsing;break;
            case 'touchid':value=t.touchId;break;
            case 'tapcount':value=t.tapCount;break;
            case 'startposition':value=t.startPosition;break;
            case 'starttime':value=t.startTime;break;
            case 'radius':value=zero;break;
            case 'pressure':case 'phase':case 'position':case 'delta':value=t[path[0]];break;
            default:return 0;
        }
        if(path.length===2)return path[1]==='x'?value.x:path[1]==='y'?value.y:0;
        return value;
    }
    function stamp(c){
        if(c.name==='press'||c.name.endsWith('/press')){
            const t=raw(c.name);c.down=t.down;c.up=t.up;
        }else if(c.name==='tap'||c.name.endsWith('/tap'))c.down=c.up=raw(c.name).tapped;
    }
    function gestureSlots(){
        return byFinger.map(c=>({Source:c.touchId,Held:live(c),Tracked:!!c.phase,Canceled:c.phase===Canceled,
            Viewport:v2(c.position.x/S.screen.width,c.position.y/height()),Up:c.up===current()}));
    }
    return {tick,input,sample,end,read,call,stamp,suspend,gestureSlots,source:name=>raw(name).source,get revision(){return revision},get simulateMouse(){return asMouse}};
}
