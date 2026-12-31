// A finger is a reusable hardware slot. A touch is one lifetime in that slot.
// Keep raw controls, history events and the per-frame Enhanced Touch view separate.
// Entries use Input System phase numbers. Only legacy Touch uses TouchPhase.
function polyTouches(M,S,settings,screen,control,parent=null){
    // Added and replayed screens own different slot lifetimes. Enhanced
    // Touch listens to all of them, while legacy Input follows the panel.
    const group=parent||{screens:new Set(),changes:Object.create(null),enabled:0};
    const changes=group.changes;
    function screens(){return Array.from(group.screens)}
    function extra(device){
        return polyTouches(M,S,settings,()=>device,control,group);
    }
    function join(){group.screens.add(api)}
    function leave(){
        for(const c of byFinger)if(c.uiSlot!=null)uiRelease(c);
        group.screens.delete(api);clearHistory();links.clear();events.length=0;
    }
    const {copy,clamp,v2}=M;
    const Began=1,Moved=2,Ended=3,Canceled=4,Stationary=5;
    const max=10,depth=64,links=new Map(),events=[],empty=[];
    const byFinger=[],fingers=[];
    const kind='InputSystem.EnhancedTouch.';
    let next=1,primary=null,orphan=false,legacyMulti=true,asMouse=true,revision=0;
    let active=[],legacy=[],recent=[],inUse=false;
    function base(){
        return {touchId:0,phase:0,position:v2(),delta:v2(),startPosition:v2(),pressure:0,
            startTime:0,time:0,tapCount:0,isTap:false,down:-1,up:-1,tapped:-1};
    }
    for(let i=0;i<max;i++){
        byFinger.push(base());
        fingers.push({$type:kind+'Finger',index:i,records:[],screen});
    }
    // Pointer.pressure has a default value of one before the first contact.
    const main={...base(),pressure:1},all=[main,...byFinger];
    const live=t=>t.phase===Began||t.phase===Moved||t.phase===Stationary;
    const down=t=>t.phase===Began;
    const current=()=>S.actions?.frame()??S.time.frameCount;
    const elapsed=()=>S.time.unscaledTime;
    const update=()=>S.actions?.events?.updateCount??current();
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
        events.push({id:p.id,source,phase,x,y,pressure,lost,panel:true});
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
        const r={...c,valid:true,step:update(),finger:f,delta,accumulated:c.delta,
            startStep:began?update():prev?.startStep};
        list.unshift(r);
        if(list.length>depth)list.pop().valid=false;
        const key=began?'onFingerDown':live(c)?'onFingerMove':'onFingerUp';
        if(changes[key])S.broadcast(changes[key],[f]);
    }
    // InputSystem.QueueStateEvent and InputState.Change can address
    // several touchscreens simultaneously. A finger ID is local to the
    // device. Allocate an independent UI slot for its active lifetime,
    // beyond the physical Lens pointer, hands and ten screen contacts.
    function uiRelease(c){
        S.ui?.contact(c.uiSlot,c.position.x/S.screen.width,c.position.y/height(),false,true,
            c.touchId,c.index,false,0,screen());
        group.pointers.delete(c.uiSlot);c.uiSlot=null;
    }
    function uiChange(i,c,isPrimary,lost=false){
        if(!S.ui||!(S.doc.moduleInput||S.toolkit)||c.panel||i<0)return;
        const held=live(c);
        if(c.uiSlot==null){
            if(!held)return;
            const occupied=group.pointers||(group.pointers=new Set());
            let slot=13;
            while(occupied.has(slot))slot++;
            occupied.add(slot);c.uiSlot=slot;
        }
        // The default Input System UI Toolkit provider forwards a fall
        // of TouchControl.press as PointerUp, even for an explicit raw
        // Canceled phase. A lost contact, removal or suspend is a real
        // interruption. Keep uGUI's module and the physical Lens path
        // independent of synthetic device state.
        const canceled=c.phase===Canceled&&(lost||!!S.doc.moduleInput);
        S.ui.contact(c.uiSlot,c.position.x/S.screen.width,c.position.y/height(),
            held,canceled,c.touchId,i,isPrimary,c.pressure,screen());
        if(!held){group.pointers.delete(c.uiSlot);c.uiSlot=null}
    }
    function write(e){
        const began=e.phase===Began;
        const i=byFinger.findIndex(c=>began?!live(c):live(c)&&c.touchId===e.id);
        if(i<0)return false;
        const x=e.contact,now=e.time??elapsed(),c=byFinger[i],point=x?.position||v2(e.x*S.screen.width,e.y*height());
        c.radius=x?.radius||zero;c.displayIndex=x?.displayIndex||0;
        c.flags=(x?.flags||0)&~(8|16|32|64);c.updateStepCount=e.step||0;
        if(began){
            c.startTime=now;c.startPosition=point;c.down=current();c.index=i;
            c.delta=zero;c.source=e.source;c.touchId=e.id;
            // Only host samples routed into the compatibility pointer are
            // aliases. Device packets have their own independent lifetime.
            c.panel=!!e.panel;c.mirrored=c.panel&&e.source===S.input.source;
            if(!live(main)){primary=e.id;orphan=false}
        }else{
            const supplied=x?.delta&&(x.delta.x||x.delta.y);
            c.delta=v2(c.delta.x+(supplied?x.delta.x:point.x-c.position.x),
                c.delta.y+(supplied?x.delta.y:point.y-c.position.y));
        }
        // The first screen contact also feeds the compatibility pointer.
        // The Input System module needs the original finger and lifetime
        // even after a different contact becomes Point.activeControl.
        if(S.ui&&!parent&&c.panel&&(e.source>=3||e.source===0&&S.doc.moduleInput))
            S.ui.contact(e.source,e.x,e.y,began||e.phase===Moved,e.phase===Canceled,
                e.id,i,primary===e.id,e.pressure);
        c.deltaTime=began?0:now-c.time;
        c.position=point;c.phase=e.phase;c.pressure=e.pressure;c.time=now;
        uiChange(i,c,primary===e.id,e.lost||!e.contact);
        c.isTap=false;
        if(!live(c)){
            c.up=current();
            const d=diff(point,c.startPosition);
            if(!e.lost&&now-c.startTime<=settings.defaultTapTime&&d.x*d.x+d.y*d.y<=settings.tapRadius*settings.tapRadius){
                c.isTap=true;c.tapCount=(c.tapCount+1)&255;c.tapped=current();
            }
        }
        let primaryChanged=false;
        if(primary===e.id){
            primaryChanged=true;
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
            primaryChanged=true;orphan=false;main.phase=Ended;main.up=current();
        }
        if(primaryChanged&&sink){
            main.pulsing=main.isTap;commit(-1);
            if(main.pulsing){main.pulsing=false;main.flags|=32;commit(-1)}
        }
        c.pulsing=c.isTap;
        if(group.enabled)record(fingers[i],c,began);
        commit(i);
        if(c.pulsing){
            c.pulsing=false;c.flags|=32;
            commit(i);
        }
        const last=recent[recent.length-1];
        if(last&&last.touchId===c.touchId)recent[recent.length-1]={...c};
        else recent.push({...c});
        return true;
    }
    function last(f){return f.records[0]}
    function latest(f){
        const r=last(f);
        return r&&(live(r)||r.step===update())?r:null;
    }
    function present(){
        const step=update(),values=[];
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
    function commit(i){
        revision++;
        const callback=sink;
        if(callback)callback(i);
        else S.actions.contactChange(i,parent?screen():null);
    }
    let sink=null;
    function begin(change){
        sink=change;
        if(!inUse)return;
        const now=elapsed();
        for(let i=0;i<all.length;i++){
            const c=all[i];
            if(c.delta.x||c.delta.y){
                c.delta=zero;commit(i-1);
            }
            if(c.tapCount&&now>=c.startTime+settings.defaultTapTime+settings.multiTapDelayTime){
                c.tapCount=0;commit(i-1);
            }
        }
        recent=[];
    }
    function drain(emit){
        const count=events.length;
        for(let i=0;i<count;i++){
            const e=events[i];
            if(emit)emit({$type:'InputSystem.LowLevel.TouchState',$struct:true,touchId:e.id,
                position:v2(e.x*S.screen.width,e.y*height()),phaseId:e.phase,pressure:e.pressure},e);
            else write(e);
        }
        if(count)events.splice(0,count);
    }
    function ingest(x,time,step,source){
        inUse=true;
        return write({id:x.touchId,phase:x.phaseId,source:source?.source??(parent?undefined:0),
            x:x.position.x/S.screen.width,y:x.position.y/height(),pressure:x.pressure,lost:source?.lost,
            contact:x,time,step,panel:source?.panel});
    }
    // InputState.Change and a full device state write do not allocate
    // contacts. They replace the indicated state block as supplied.
    function replace(i,x,time,interrupted=false){
        const c=all[i+1],held=live(c);
        if(c.uiSlot!=null&&(x.touchId!==c.touchId||!x.phaseId))uiRelease(c);
        if(i>=0&&c.panel&&held&&c.source!=null&&S.ui&&(c.source>=3||c.source===0&&S.doc.moduleInput))
            S.ui.contact(c.source,c.position.x/S.screen.width,c.position.y/height(),false,true,c.touchId,i,false,0);
        Object.assign(c,{panel:false,mirrored:false,touchId:x.touchId,position:x.position,delta:x.delta,pressure:x.pressure,radius:x.radius,
            phase:x.phaseId,tapCount:x.tapCount,displayIndex:x.displayIndex,flags:x.flags,
            startPosition:x.startPosition,startTime:x.startTime,time,index:i,updateStepCount:x.updateStepCount,
            pulsing:!!(x.flags&16),isTap:!!(x.flags&16)});
        uiChange(i,c,primary===c.touchId,interrupted);
        if(held!==live(c))c[held?'up':'down']=current();
        if(i<0){primary=x.flags&8?x.touchId:null;orphan=!!(x.flags&64)}
        if(group.enabled&&i>=0&&c.phase)record(fingers[i],c,c.phase===Began&&!held);
        revision++;inUse=true;
    }
    function finish(){
        sink=null;
        const now=elapsed();
        if(!inUse)return;
        active=group.enabled?present():empty;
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
    function tick(){
        begin(null);
        drain();
        finish();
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
                    throw S.exception('Touch index out of range','System.ArgumentException');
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
    const screenControl=i=>control((parent?screen().path:'<Touchscreen>')+'/'+(i===-1?'primaryTouch':'touch'+i));
    function call(type,name,x,args){
        const k=name.slice(4),a=args[0];
        if(type==='InputSystem.LowLevel.TouchState'){
            if(name==='ToString'){
                const vec=p=>'('+p.x.toFixed(2)+', '+p.y.toFixed(2)+')';
                const state=['None','Began','Moved','Ended','Canceled','Stationary'][x.phaseId]??x.phaseId;
                return '{ id='+x.touchId+' phase='+state+' pos='+vec(x.position)+' delta='+vec(x.delta)+
                    ' pressure='+Math.fround(x.pressure).toPrecision(7).replace(/\.?0+$/,'')+' radius='+vec(x.radius)+
                    ' primary='+(x.flags&8?'True':'False')+' }';
            }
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
            if(name==='get_enabled')return +(group.enabled>0);
            if(name==='Enable')group.enabled++;
            if(name==='Disable'&&group.enabled>0&&!--group.enabled)for(const device of screens())device.clearHistory();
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
            if(k==='screen')return x.screen();
            if(k==='currentTouch')return contact||invalid;
            if(k==='lastTouch')return last(x)||invalid;
            if(k==='screenPosition')return copy(contact?.position||zero);
            if(k==='touchHistory')return x.records.slice();
        }
        if(type===kind+'Touch'){
            if(k==='valid')return +!!((x?.record||x)?.valid);
            if(k==='maxHistoryLengthPerFinger')return depth;
            if(name==='Equals')return +(x===a||!!x&&!!a&&(x.record||x)===(a.record||a));
            if(!group.enabled)throw S.exception('Enable EnhancedTouchSupport before reading touches');
            if(k==='activeTouches')return screens().flatMap(s=>s.active);
            if(k==='fingers')return screens().flatMap(s=>s.fingers);
            if(k==='activeFingers')return screens().flatMap(s=>s.fingers.filter(latest));
            if(k==='screens')return screens().map(s=>s.screen());
            if(name.startsWith('add_')||name.startsWith('remove_')){
                const key=name.split('_')[1];
                changes[key]=S.combine(changes[key],a,name.startsWith('remove_'));return;
            }
            if(k==='finger')return x?.finger||null;
            if(!((x?.record||x)?.valid))throw S.exception('Invalid Enhanced Touch record');
            if(k==='screen')return x.finger.screen();
            if(k==='inProgress'||k==='isInProgress')return +live(x);
            if(k==='began')return +down(x);
            if(k==='ended')return +!live(x);
            if(k==='screenPosition')return copy(x.position);
            if(k==='startScreenPosition')return copy(x.startPosition);
            if(k==='isTap')return +x.isTap;
            if(k==='radius')return copy(x.radius||zero);
            if(k==='displayIndex')return x.displayIndex||0;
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
                pressure:t.pressure,radius:t.radius||zero,startPosition:t.startPosition,startTime:t.startTime,phaseId:t.phase,
                tapCount:t.tapCount,displayIndex:t.displayIndex||0,updateStepCount:t.updateStepCount||0,
                flags:((t.flags||0)&~(8|16|64))|(t.touchId===primary?8:0)|(t.pulsing?16:0)|(t===main&&orphan?64:0)};break;
            case 'press':value=+live(t);break;
            case 'tap':value=+!!t.pulsing;break;
            case 'touchid':value=t.touchId;break;
            case 'tapcount':value=t.tapCount;break;
            case 'startposition':value=t.startPosition;break;
            case 'starttime':value=t.startTime;break;
            case 'radius':value=t.radius||zero;break;
            case 'displayindex':value=t.displayIndex||0;break;
            case 'indirecttouch':value=+(!!(t.flags&1));break;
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
    const api={extra,join,leave,fingers,screen,clearHistory,begin,drain,ingest,replace,finish,get active(){return active},
        tick,input,sample,end,read,call,stamp,suspend,gestureSlots,source:name=>raw(name).source,promoted:name=>{
            const t=raw(name);
            return t.panel&&!t.mirrored&&live(t)&&t.source===S.input.source;
        },mirrored:name=>!!raw(name).mirrored,get revision(){return revision},get simulateMouse(){return asMouse}};
    join();
    return api;
}
