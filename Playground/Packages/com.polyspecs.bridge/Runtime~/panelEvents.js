// UI Toolkit events share hit testing with uGUI. Event coordinates remain
// in each document's top-left pixel space, including when a captured hand
// crosses a panel boundary or the document is rotated in the room.
function polyPanelEvents(M,S,enabled,dirty,coords,interactive,displayed,findAt,bounds,change){
    const {v,v2,copy}=M,api='UIElements.';
    const captures=new Map(),delivered=new Map(),held=new Map(),repeat=new Map(),primaryPress=new Map();
    const releasing=new Set();
    let dispatching=null;
    function preventMouse(panel,id){
        if(dispatching?.pointerId===id&&same(dispatching.target?.panel,panel))dispatching.suppressMouse=true;
    }
    let trackedOwner=-1;
    function forget(id){
        held.delete(id);primaryPress.delete(id);
        if(id===trackedOwner)trackedOwner=-1;
    }
    const names={OnPointerDown:'PointerDown',OnPointerUp:'PointerUp',OnPointerClick:'Click'};
    // UI Toolkit reserves separate ID ranges for mouse, touch, pen and XR.
    // XR hands occupy the first two tracked pointer slots in Unity 6.
    const pointerId=data=>data.$panelId??(data.pointerId?22+data.pointerId:0);
    const now=()=>Math.floor(S.time.unscaledTime*1000);
    const clickables=e=>e.clickable?[e.clickable,...e.manipulators||[]]:e.manipulators||[];
    // tabIndex < 0 excludes sequential navigation, not programmatic focus.
    const canFocus=e=>!!e?.focusable&&enabled(e)&&displayed(e);
    const display=panel=>panel?.display||panel;
    const same=(a,b)=>display(a)===display(b);
    // The local selection and the last selection are distinct. A document
    // can leave a panel, be inserted elsewhere, then return to the same
    // controller without dispatching a new Focus event.
    let activePanel=null;
    const controller=panel=>panel&&(panel.focus||(panel.focus={
        $type:api+'FocusController',selection:null,
        get focusedElement(){
            const e=this.selection;
            return e&&!e.released&&e.panel?.focus===this?e:null;
        },
        set focusedElement(e){
            this.selection=e;
            // Keep the focus chain from the transition. A child button can
            // leave a field without transferring keyboard focus. The field
            // stays visible to callers while it belongs to this controller.
            let outer=e;
            for(let el=e?.parent;el;el=el.parent)if(el.fieldLabel)outer=el;
            this.outer=outer;
        }
    }));
    const valueTypes={TextElement:'System.String',Button:'System.String',Label:'System.String',Toggle:'System.Boolean',Foldout:'System.Boolean',RadioButton:'System.Boolean',RadioButtonGroup:'System.Int32',Slider:'System.Single',SliderInt:'System.Int32',MinMaxSlider:'Vector2',DropdownField:'System.String',EnumField:'System.Enum',
        TextField:'System.String',IntegerField:'System.Int32',UnsignedIntegerField:'System.UInt32',LongField:'System.Int64',
        UnsignedLongField:'System.UInt64',FloatField:'System.Single',DoubleField:'System.Double'};
    const navigation=S.doc.panelNavigation||S.doc.moduleInput?
        polyPanelNavigation(M,S,bounds,canFocus,focus,change,pooled,send):null;
    const synthetic=S.doc.panelPointers?polyPanelPointers(M,S,held,captures,findAt,emit,deliver,capture,focus,canFocus,activate,transition):null;
    function pooled(kind,valueType,args){
        const [a,b,c]=args,change=kind==='ChangeEvent`1';
        const event=kind.replace(/Event(?:`1)?$/,'');
        const key=event==='KeyDown'||event==='KeyUp',nav=event.startsWith('Navigation');
        const pointer=event==='Click'||event.startsWith('Pointer');
        const data={$type:api+kind,$event:event,timestamp:now(),target:null,currentTarget:null,
            propagationPhase:0,dispatch:false,tricklesDown:true,bubbles:true,modifiers:0,
            ignoreDisabledElements:nav||key||event==='Click',originalMousePosition:v2()};
        if(event==='GeometryChanged'){
            data.bubbles=data.tricklesDown=false;
            data.oldRect=a?{...a}:{x:0,y:0,width:0,height:0};
            data.newRect=b?{...b}:{x:0,y:0,width:0,height:0};
        }else if(change){
            data.valueType=valueType;
            data.previousValue=copy(a);data.newValue=copy(b);
        }else if(nav){
            if(event==='NavigationMove'){
                data.move=a&&typeof a==='object'?copy(a):v2();
                const {x,y}=data.move;
                data.direction=typeof a==='number'?a:x*x+y*y<.36?0:Math.abs(x)>Math.abs(y)?x>0?3:1:y>0?2:4;
                data.modifiers=b||0;
            }else data.modifiers=a||0;
        }else if(key){
            data.character=a?.character??a??0;
            data.keyCode=a?.keyCode??b??0;
            data.modifiers=a?.modifiers??c??0;
        }else if(synthetic&&(pointer||event==='Wheel'||event.startsWith('Mouse'))){
            synthetic.pool(data,args);
        }else if(pointer){
            data.pointerId=0;data.pointerType='';data.position=data.localPosition=data.deltaPosition=v();
            data.clickCount=data.pressedButtons=data.deltaTime=data.pressure=0;
            data.button=-1;data.isPrimary=false;
        }
        return data;
    }
    // SendEvent during delivery enters Unity's dispatcher queue. Acquire
    // the pooled event until its own dispatch has completed, including
    // when the caller uses a C# using statement. A new queue forms on
    // each nested dispatch, ahead of the remaining siblings.
    let gates=0,draining=false;
    const pending=[],waiting=new Set();
    function release(event){
        if(event.retained)event.retained--;
        else event.released=true;
    }
    function unlock(){
        if(--gates||draining||!pending.length)return;
        draining=true;
        const stack=[];
        try{
            while(stack.length||pending.length){
                S.step();
                while(pending.length)stack.push(pending.pop());
                const {panel,event}=stack.pop();
                waiting.delete(event);
                try{post(panel,event)}
                finally{release(event)}
            }
        }finally{
            for(const event of waiting)release(event);
            waiting.clear();pending.length=0;draining=false;
        }
    }
    function send(source,event){
        if(event==null)throw S.exception('Missing UI event','System.ArgumentNullException');
        if(event.dispatch||waiting.has(event))throw S.exception('Cannot redispatch a UI event','System.InvalidOperationException');
        if(!source?.panel)return;
        const panel=source.panel;
        if(gates){
            S.step();
            event.retained=(event.retained||0)+1;
            waiting.add(event);pending.push({panel,event});
            return;
        }
        gates++;
        try{return post(panel,event)}
        finally{unlock()}
    }
    function post(panel,event){
        const end=S.doc.types?.$eventEnd?.[event.$type];
        if(end===undefined&&synthetic&&event.$event!=='Click'&&(event.position||event.mousePosition))
            return synthetic.post(panel,event);
        const target=event.target||controller(panel)?.focusedElement||panel.root;
        if(!target||!same(target.panel,panel))return;
        // BaseField delegates focus to its visual input. The enclosing
        // field remains the public focus owner while observers of the
        // navigation event see the element the action actually targeted.
        const child=event.$event?.startsWith('Navigation')&&target.fieldBody;
        event.target=child||target;
        emit(event.target,event.$event,event,event.bubbles,!event.bubbles&&!event.tricklesDown,event);
        if(end!==undefined)S.run(end,[event,display(panel)]);
    }
    function emit(e,event,detail={},bubble=false,direct=false,posted=null,mouse=null){
        const data=posted||{$type:api+event+'Event',target:e,timestamp:now(),...detail};
        data.dispatch=true;
        data.bubbles=bubble;data.tricklesDown=!direct;
        data.propagationPhase=0;
        // Unity walks one path for the pointer event and its compatible
        // mouse event. The pointer callback runs first at each element.
        if(mouse){
            mouse.target=e;mouse.timestamp=data.timestamp;mouse.dispatch=true;
            mouse.bubbles=bubble;mouse.tricklesDown=!direct;mouse.propagationPhase=0;
        }
        // Freeze the path. A handler is allowed to remove or reparent itself.
        const path=[];
        for(let p=e;p;p=direct?null:p.parent)path.push(p);
        function dispatch(p,trickle,event,data){
            const disabled=data.ignoreDisabledElements&&!enabled(p);
            data.propagationPhase=trickle?1:3;
            const list=p.handlers[event];
            if(!list)return;
            data.currentTarget=p;
            if(detail.world&&p.node){
                const local=S.project(p.node,detail.world,true);
                data.localPosition=v(local.x+p.bounds.width/2,p.bounds.height/2-local.y,local.z);
            }else if(detail.position||detail.mousePosition){
                const pos=coords(p,detail.position||detail.mousePosition,-1);
                data.localPosition=v(pos.x,pos.y);
            }
            if(data.mousePosition&&data.localPosition)data.localMousePosition=v2(data.localPosition.x,data.localPosition.y);
            for(const entry of list.slice()){
                if(disabled&&!entry.includeDisabled||entry.trickle!==trickle||event==='Change'&&entry.valueType&&(data.valueType||valueTypes[e.kind])!==entry.valueType)continue;
                if(entry.parameter&&!p.eventArgs?.has(entry.parameter))continue;
                if(entry.once){
                    const i=list.indexOf(entry);
                    if(i!==-1)list.splice(i,1);
                }
                S.broadcast(entry.fn,entry.user?[data,entry.parameter?M.copy(p.eventArgs.get(entry.parameter)):entry.arg]:[data]);
                if(data.immediate)break;
            }
        }
        function invoke(p,trickle){
            if(!trickle&&event==='Wheel'&&p.scrolling&&!data.immediate){
                data.scrollView=true;
                S.toolkit.scrollers.wheel(p,data);
            }
            dispatch(p,trickle,event,data);
            if(mouse&&!data.immediate&&!data.suppressMouse){
                dispatch(p,trickle,mouse.$event,mouse);
                if(mouse.stopped)data.stopped=true;
                if(mouse.immediate)data.immediate=true;
                if(mouse.focusIgnored)data.focusIgnored=true;
            }
        }
        const previous=dispatching;dispatching=data;gates++;
        try{
            for(let i=path.length-1;i>0;i--){
                invoke(path[i],true);if(data.stopped)return data;
            }
            invoke(e,true);
            // Unity checks propagation after the complete trickle list,
            // including the target. Bubble listeners are a later phase.
            if(data.stopped)return data;
            // The built-in Button's Clickable is registered before user
            // bubble callbacks. It takes the pointer after the trickle pass.
            if(detail.nativeButton&&!data.immediate&&!data.defaultPrevented&&enabled(e)){
                capture(detail.pointerId,e);
                data.immediate=data.stopped=true;
            }
            if((e.divider||e.helpLink)&&!data.stopped)S.toolkit.panes.pointer(e,event,data,capture);
            if((e.tabHit||e.tabStep)&&!data.stopped)S.toolkit.tabs.pointer(e,event,data,capture);
            if(!data.immediate)invoke(e,false);
            const owner=e.parent?.fieldBody===e?e.parent:e;
            if(navigation&&(event==='NavigationMove'||event==='NavigationSubmit')&&owner===e)navigation.target(e,data,event);
            if(event==='NavigationSubmit'&&e.kind==='Button'&&enabled(e)&&!data.immediate&&!data.defaultPrevented){
                if(e.clickable)invokeClick(e.clickable,data);
                data.stopped=true;
            }
            if(bubble)for(let i=1;i<path.length&&!data.stopped;i++){
                invoke(path[i],false);
                if(navigation&&path[i]===owner&&(event==='NavigationMove'||event==='NavigationSubmit'))navigation.target(owner,data,event);
            }
            if(event==='NavigationMove'&&navigation)navigation.move(owner,data);
            if(S.doc.listDrag&&event.startsWith('Pointer'))S.toolkit.lists.drag.pointer(e,event,data,capture);
            return data;
        }finally{
            dispatching=previous;
            data.currentTarget=null;data.dispatch=false;data.propagationPhase=0;
            if(mouse){mouse.currentTarget=null;mouse.dispatch=false;mouse.propagationPhase=0}
            unlock();
        }
    }
    function focus(e,on){
        const panel=e?.panel;
        if(!panel)return;
        const c=controller(panel);
        if(on&&!canFocus(e)||!on&&c.focusedElement!==e)return;
        // A Change, FocusOut or Blur callback can disable its field, move
        // focus or remove the panel. Finish the current pair exactly once.
        if(c.switching){
            if(on)c.pending=e;
            else if(c.outgoing!==e)c.pending=null;
            return;
        }
        c.pending=on?e:null;
        c.switching=true;
        try{
            for(let count=0;c.pending!==undefined;count++){
                if(count>=32)throw S.exception('Focus handlers repeatedly shifted focus between controls');
                const old=c.focusedElement;
                let next=c.pending;
                c.pending=undefined;
                if(next&&(!same(next.panel,panel)||!canFocus(next)))next=null;
                if(next===old)continue;
                c.outgoing=old;
                if(old?.entry)S.toolkit.fields.leave(old);
                if(old)emit(old,'FocusOut',{relatedTarget:next},true);
                if(next&&same(next.panel,panel)&&canFocus(next))emit(next,'FocusIn',{relatedTarget:old},true);
                if(next&&(!same(next.panel,panel)||!canFocus(next)))next=null;
                c.focusedElement=next;
                if(old)old.focusState=false;
                if(next)next.focusState=true;
                if(navigation)navigation.changed(old,next);
                if(old)emit(old,'Blur',{relatedTarget:next});
                if(old?.entry)S.toolkit.fields.finish(old);
                if(next&&(!same(next.panel,panel)||!canFocus(next))){c.focusedElement=null;continue}
                if(next?.entry)S.toolkit.fields.enter(next);
                if(next)emit(next,'Focus',{relatedTarget:old});
                if(panel.display&&next&&c.focusedElement===next&&activePanel!==c){
                    // The runtime event system blurs the previous panel's
                    // last element on a panel switch, at its current owner.
                    const last=activePanel?.selection;
                    activePanel=c;
                    if(last?.panel&&!last.released)focus(last,false);
                }else if(!next&&activePanel===c)activePanel=null;
            }
        }finally{
            c.pending=undefined;c.outgoing=null;c.switching=false;
        }
    }
    // HasPointerCapture reads the pending owner immediately. The capture
    // events themselves follow pointer dispatch. Several requests between
    // input events can therefore collapse to a single transfer.
    function capture(id,next,defer=false){
        if(next&&!next.panel)return;
        if(next)captures.set(id,next);else captures.delete(id);
        if(!defer)processCapture(id);
    }
    function processCapture(id){
        const old=delivered.get(id)||null,next=captures.get(id)||null;
        if(next===old)return;
        if(next)delivered.set(id,next);else delivered.delete(id);
        if(old){
            emit(old,'PointerCaptureOut',{relatedTarget:next,pointerId:id},true);
            if(!id)emit(old,'MouseCaptureOut',{relatedTarget:next},true);
        }
        if(next){
            emit(next,'PointerCapture',{relatedTarget:old,pointerId:id},true);
            if(!id)emit(next,'MouseCapture',{relatedTarget:old},true);
        }
    }
    function detach(e,leavingPanel=false){
        if(synthetic)synthetic.detach(e);
        if(e.panel?.focus?.focusedElement===e){
            // A disabled or hidden element blurs. Tree detach by itself
            // only hides the selection. Always close an editing session.
            if(!leavingPanel||!e.panel.display&&e.panel.focus.outer===e||e.entry)focus(e,false);
            else if(navigation)navigation.changed(e,null);
        }
        for(const [id,owner] of captures)if(owner===e)capture(id,null);
        for(const [id,owner] of delivered)if(owner===e)processCapture(id);
        for(const [id,owner] of held)if(owner===e)forget(id);
        for(const item of clickables(e))repeat.delete(item);
        e.clickEvent=null;
    }
    function info(e,data){
        let point=data.$world;
        const panel=e.panel,id=pointerId(data),viewport=data.$viewport;
        let position;
        // A flat overlay already has exact screen coordinates. Going
        // through a perspective ray and an inverse transform perturbs a
        // stationary finger and can put it on the wrong side of a drag
        // threshold. Mapped, world and tracked panels keep their own hit.
        if(viewport&&panel?.draw&&!panel.document?.space&&!panel.output&&!panel.document?.settings?.mapToPanel){
            position=v(Math.fround(viewport.x*panel.width),Math.fround((1-viewport.y)*panel.height),0);
            point=null;
        }else if(point&&panel?.draw){
            const p=S.project(panel.draw,point,true);
            position=v(panel.width*.5+p.x,panel.height*.5-p.y,p.z);
        }else position=data.$last||v();
        const prior=data.$last;
        const deltaPosition=prior&&data.$panel===panel?M.sub(position,prior):v();
        const direct=data.$direct;
        // Use the same source as Input.mousePosition on a game panel.
        // Do not transfer a held secondary pointer to the mouse stream
        // when the primary hand leaves tracking or releases first.
        const tracked=id>=23,pen=id>=21&&!tracked;
        const primary=primaryPress.get(id)??(tracked?(trackedOwner!==-1?id===trackedOwner:
            S.panel?S.input.source===id-22:id===23||!S.spatial?.slots[1]?.Tracked):id<2||id===21);
        return {modifiers:data.modifiers??S.panel?.modifiers?.()??0,position,deltaPosition,world:point,pointerId:id,
            pointerType:tracked?'tracked':pen?'pen':id?'touch':'mouse',
            isPrimary:+primary,button:-1,
            pressedButtons:held.has(id)?1:0,pressure:data.$pressure||0,clickCount:0,
            deltaTime:S.time.unscaledDeltaTime||0,direct};
    }
    // A hit changes once per pointer, even if several ancestors also
    // receive uGUI events. Over/out bubble. Enter/leave visit only the
    // branches below the common ancestor and never bubble.
    function transition(before,after,from,to){
        if(before===after)return;
        const exits=[],entries=[];
        for(let p=before;p;p=p.parent)exits.push(p);
        for(let p=after;p;p=p.parent)entries.push(p);
        while(exits.length&&entries.length&&exits[exits.length-1]===entries[entries.length-1]){
            exits.pop();entries.pop();
        }
        if(before?.panel)paired(before,'PointerOut',from,true);
        if(after?.panel)paired(after,'PointerOver',to,true);
        for(const e of exits)if(e.panel)paired(e,'PointerLeave',from,false);
        for(let i=entries.length-1;i>=0;i--)if(entries[i].panel)paired(entries[i],'PointerEnter',to,false);
    }
    function hover(before,after,data){
        if(!before?.panel)before=null;
        if(!after?.panel)after=null;
        if(before===after)return;
        const source=before&&info(before,data),target=after&&info(after,data);
        transition(before,after,source,target);
    }
    function wheel(e,data,rate){
        if(!e?.panel||Math.abs(rate)<1e-5)return false;
        const detail=info(e,data),p=detail.position;
        // The uGUI EventSystem expresses scroll in module units. Toolkit
        // uses three units per tick with positive y pointing down.
        const mousePosition=v2(p.x,p.y),scale=3/rate;
        const delta=v(data.scrollDelta.x*scale,-data.scrollDelta.y*scale);
        const result=emit(e,'Wheel',{...detail,mousePosition,localMousePosition:mousePosition,
            originalMousePosition:mousePosition,mouseDelta:v2(),button:0,delta,ignoreDisabledElements:true},true);
        return result.stopped||result.defaultPrevented||!!result.scrollView;
    }
    function move(e,data){
        const cap=captures.get(pointerId(data));
        e=cap||e;
        if(!e?.panel||!enabled(e))return;
        const detail=info(e,data);
        if(data.$last&&data.$panel===e.panel&&Math.abs(detail.deltaPosition.x)+Math.abs(detail.deltaPosition.y)>.0001)
            paired(e,'PointerMove',detail,true);
        data.$last=detail.position;data.$panel=e.panel;
    }
    function cancel(data){
        const id=pointerId(data),owner=captures.get(id)||held.get(id);
        if(releasing.has(id))return;
        if(owner?.panel){
            const props=info(owner,data);
            props.pressedButtons=0;props.clickCount=Math.max(1,data.clickCount||0);
            paired(owner,'PointerCancel',props,true);
        }
        end(id);
        data.$canceled=true;
    }
    function end(id){
        if(S.doc.listDrag)S.toolkit.lists.drag.cancel(id);
        forget(id);
        for(const [item,r] of repeat)if(r.id===id)repeat.delete(item);
        capture(id,null);
    }
    function clickable(callback,withEvent=false,delay=0,interval=0){
        return {$type:api+'Clickable',clicked:withEvent?null:callback,
            clickedWithEventInfo:withEvent?callback:null,delay,interval,lastMousePosition:v2(),target:null};
    }
    function invokeClick(item,data){
        if(data){
            data.currentTarget=item.target;
            if(data.position){
                item.lastMousePosition=coords(item.target,data.position,-1);
            }
        }
        S.broadcast(item.clicked,[]);S.broadcast(item.clickedWithEventInfo,[data||null]);
    }
    function activate(e){
        const evt=e.clickEvent;
        e.clickEvent=null;
        if(evt?.defaultPrevented)return;
        if(e.row)S.toolkit.lists.activate(e);
        for(const item of clickables(e))if(!item.delay&&!item.interval)invokeClick(item,evt);
    }
    function tick(){
        for(const [item,r] of repeat){
            if(!item.target?.panel||!enabled(item.target)||!held.has(r.id)){repeat.delete(item);continue}
            if(now()>=r.at){
                r.at=now()+Math.max(1,item.interval);
                const p=S.panelSpace?.pointers.get(r.id)??S.ui.slots[r.slot];
                if(p?.hover?.element===item.target)invokeClick(item,r.data);
            }
        }
        for(const [id,e] of captures)if(!e.node||!S.active(e.node)||!enabled(e))capture(id,null);
    }
    function pointer(e,hook,data){
        const event=names[hook];
        if(!event||!data||data.$canceled&&event==='PointerUp')return;
        const id=pointerId(data);
        if(event==='PointerUp'||event==='PointerDown'){
            // uGUI remembers the press target. Within a panel a release
            // follows the current pick, unless the pointer was captured.
            const under=data.pointerEnter?.$node?.element;
            e=captures.get(id)||(event==='PointerUp'&&under&&under.panel===e?.panel?under:e);
        }
        if(!e?.panel||!enabled(e))return;
        const detail=info(e,data);
        {
            detail.button=data.button||0;
            // PanelEventHandler receives uGUI's previous count on down.
            // Its activation filters expect the new click, including the first.
            let clicks=data.clickCount||0;
            if(event==='PointerDown')clicks=now()>(e.panel.lastClickMs||0)+300?1:clicks+1;
            if(event==='Click')e.panel.lastClickMs=now();
            detail.clickCount=Math.max(1,clicks);
        }
        if(event==='PointerDown'){
            held.set(id,e);primaryPress.set(id,!!detail.isPrimary);
            if(detail.isPrimary&&id>=23)trackedOwner=id;
            detail.pressedButtons=1;e.clickEvent=null;
            if(data.$trackedPanel&&e.kind==='Button'&&e.clickable&&detail.button===0)
                detail.nativeButton=true;
        }
        if(event==='PointerUp'||event==='Click')detail.pressedButtons=0;
        const result=paired(e,event,detail,true);
        if(event==='Click'){
            e.clickEvent=result;
            if(result.defaultPrevented)data.$preventClick=true;
        }
        if(event==='PointerDown'){
            if(!result.focusIgnored&&!result.defaultPrevented)for(let p=e;p;p=p.parent){
                if(canFocus(p)){focus(p,true);break}
            }
            if(!result.defaultPrevented)for(const item of clickables(e)){
                if(!item.delay&&!item.interval)continue;
                repeat.set(item,{id,slot:data.$panelSlot,data:result,at:now()+Math.max(0,item.delay)});
                invokeClick(item,result);
            }
        }
    }
    const lifecycle=item=>S.doc.types?.$manipulators?.[item?.$type];
    function getTarget(item){
        const idx=lifecycle(item)?.get_target;
        return idx===undefined?item?.target||null:S.run(idx,[item]);
    }
    function setTarget(item,e){
        if(!item)return;
        const hooks=lifecycle(item);
        if(hooks?.set_target!==undefined)return S.run(hooks.set_target,[item,e]);
        const previous=item.target;
        if(previous===e&&!hooks)return;
        if(previous){
            if(hooks?.detach!==undefined)S.run(hooks.detach,[item]);
            if(previous.clickable===item)previous.clickable=null;
            if(previous.manipulators)previous.manipulators=previous.manipulators.filter(v=>v!==item);
            repeat.delete(item);interactive(previous);
        }
        item.target=e;
        if(e){
            if(item.$type===api+'Clickable')(e.manipulators||(e.manipulators=[])).push(item);
            if(hooks?.attach!==undefined)S.run(hooks.attach,[item]);
            interactive(e);
        }
    }
    const blankFilter=()=>({$type:api+'ManipulatorActivationFilter',$struct:true,button:0,clickCount:0,modifiers:0});
    const modifiers=e=>(e.modifiers||0)|(e.shiftKey?1:0)|(e.ctrlKey?2:0)|(e.altKey?4:0)|(e.commandKey?8:0);
    function matches(f,e){
        return !!e&&f.button===e.button&&!(15&(modifiers(e)^f.modifiers))&&(!f.clickCount||e.clickCount>=f.clickCount);
    }
    function filter(name,x,a,b){
        if(name==='.ctor')return blankFilter();
        if(name==='Matches')return +matches(x,a);
        if(name==='GetHashCode'){
            let code=390957112;
            for(const i of [x.button,x.modifiers,x.clickCount])code=Math.imul(code,-1521134295)+i|0;
            return code;
        }
        if(name.startsWith('get_'))return x[name.slice(4)];
        if(name.startsWith('set_')){x[name.slice(4)]=a;return}
        if(name==='Equals'){b=a;a=x}
        if(b?.$box)b=b.value;
        const equal=a.button===b?.button&&a.clickCount===b.clickCount&&a.modifiers===b.modifiers;
        return +(name==='op_Inequality'?!equal:equal);
    }
    function manipulate(kind,name,x,event){
        if(name==='.ctor'){
            const owner=x||{$type:api+kind};
            owner.target=null;owner.activators=[];owner.$mouse=owner.$pointer=0;
            return owner;
        }
        if(name==='get_activators'){
            if(!x.activators)x.activators=x.$type===api+'Clickable'?[blankFilter()]:[];
            return x.activators;
        }
        const mouse=kind==='MouseManipulator';
        if(name==='CanStopManipulation')return +(!!event&&(mouse?event.button===(x.$mouse||0):event.pointerId===(x.$pointer||0)));
        for(const candidate of x.activators||[]){
            if(!matches(candidate,event))continue;
            if(mouse)x.$mouse=candidate.button;
            else x.$pointer=event.pointerId;
            return 1;
        }
        return 0;
    }
    function paired(e,name,detail,bubble){
        if(name!=='PointerUp'&&name!=='PointerCancel')return deliver(e,name,detail,bubble);
        // A release handler can remove a control synchronously. Its
        // disposal cancels the same pointer while dispatch is in flight.
        const id=detail.pointerId;
        if(releasing.has(id))return {};
        releasing.add(id);
        try{return deliver(e,name,detail,bubble)}
        finally{releasing.delete(id)}
    }
    function deliver(e,name,detail,bubble,posted=null){
        gates++;
        try{return propagate(e,name,detail,bubble,posted)}
        finally{
            try{processCapture(detail.pointerId)}
            finally{unlock()}
        }
    }
    function propagate(e,name,detail,bubble,posted){
        if(!detail.isPrimary||name==='Click')return emit(e,name,detail,bubble,false,posted);
        const event=name==='PointerCancel'?'MouseUp':name.replace(/^Pointer/,'Mouse');
        const p=detail.position,d=detail.deltaPosition,mousePosition=v2(p.x,p.y);
        const mouse={...detail,$event:event,$type:api+event+'Event',button:Math.max(0,detail.button),
            mousePosition,originalMousePosition:mousePosition,localMousePosition:mousePosition,mouseDelta:v2(d.x,d.y)};
        return emit(e,name,detail,bubble,false,posted,mouse);
    }
    function setButton(e,item){
        if(e.clickable===item)return;
        if(e.clickable)setTarget(e.clickable,null);
        if(item){setTarget(item,null);item.target=e}
        e.clickable=item;
    }
    function call(kind,name,x,args,param){
        const [a,b,c]=args,k=name.slice(4);
        if(name==='set_target'){x.target=a;return}
        if(name==='Dispose'){release(x);return}
        if(kind==='MouseCaptureController'){
            const owner=captures.get(0);
            if(name==='HasMouseCapture')return +(!!a&&owner===a);
            if(name==='CaptureMouse'){if(a?.panel)capture(0,a);return}
            if(name==='ReleaseMouse'){if(!args.length||owner===a)capture(0,null);return}
            return +!!owner;
        }
        if(kind==='PointerCaptureHelper'){
            const cap=captures.get(b);
            if(name==='CapturePointer')return capture(b,a,true);
            if(name==='ReleasePointer'){if(cap===a||same(cap?.panel,a))capture(b,null,true);return}
            if(name==='HasPointerCapture')return +(cap===a);
            return same(cap?.panel,a)?cap:null;
        }
        if(kind==='FocusController'){
            if(name==='IgnoreEvent'){a.focusIgnored=true;return}
            // The controller keeps the leaf for navigation and keyboard
            // dispatch, but exposes the outermost composite field to callers.
            const exposed=x.outer;
            return exposed&&!exposed.released&&exposed.panel?.focus===x?exposed:null;
        }
        if(kind==='Focusable'||kind==='VisualElement'){
            if(name==='Focus'){
                let e=x;
                if(kind==='VisualElement')while(e&&!canFocus(e))e=e.parent;
                if(e)return focus(e,true);
                return;
            }
            if(name==='Blur')return focus(x,false);
            if(k==='focusController')return controller(x.panel)||null;
            if(k==='canGrabFocus')return +canFocus(x);
            if(name.startsWith('get_'))return k==='tabIndex'?x.tabIndex:+!!x[k];
            x[k]=k==='tabIndex'?a:!!a;
            if(!canFocus(x))focus(x,false);
            return;
        }
        if(kind==='ManipulatorActivationFilter')return filter(name,x,a,b);
        if(kind==='PointerManipulator'||kind==='MouseManipulator'||kind==='Manipulator'&&name==='.ctor')
            return manipulate(kind,name,x,a);
        if(kind==='Clickable'||kind==='Manipulator'||kind==='IManipulator'){
            if(name==='get_target')return getTarget(x);
            if(name==='.ctor')return clickable(a,param==='System.Action`1',b,c);
            if(k==='target'&&name==='set_target')return setTarget(x,a);
            if(name.startsWith('get_'))return copy(x[k]);
            const event=name.slice(name.startsWith('add_')?4:7);
            x[event]=S.combine(x[event],a,name.startsWith('remove_'));return;
        }
        if(name.startsWith('get_')){
            if(k==='imguiEvent')return x.imguiEvent??null;
            if(k==='tilt'||k==='radius'||k==='radiusVariance')return x[k]?copy(x[k]):v2();
            if(k==='altitudeAngle'||k==='azimuthAngle'){
                const a=x.tilt?.x||0,b=x.tilt?.y||0;
                if(k==='altitudeAngle')return Math.PI/2-Math.acos(Math.cos(a)*Math.cos(b));
                if(a===0)return 0;
                const angle=Math.atan2(Math.cos(a)*Math.sin(b),Math.cos(b)*Math.sin(a));
                return angle<0?angle+2*Math.PI:angle;
            }
            if(k==='tangentialPressure'||k==='twist'||k==='penStatus')return x[k]??0;
            if(k==='modifiers')return modifiers(x);
            if(k==='shiftKey')return +(!!(modifiers(x)&1));
            if(k==='ctrlKey')return +(!!(modifiers(x)&2));
            if(k==='altKey')return +(!!(modifiers(x)&4));
            if(k==='commandKey'||k==='actionKey')return +(!!(modifiers(x)&8));
            if(k==='isPropagationStopped')return +!!x.stopped;
            if(k==='isImmediatePropagationStopped')return +!!x.immediate;
            if(k==='isDefaultPrevented')return +!!x.defaultPrevented;
            return copy(x[k]);
        }
        if(name==='PreventDefault'){x.defaultPrevented=x.stopped=x.focusIgnored=true;return}
        if(name==='StopPropagation'||name==='StopImmediatePropagation'){
            x.stopped=true;if(name==='StopImmediatePropagation')x.immediate=true;
        }
    }
    return {releaseButtons:id=>synthetic?.releaseButtons(id),preventMouse,navigation,controller,call,emit,send,pooled,detach,activate,hover,wheel,move,pointer,capture:id=>captures.get(id),cancel,end,focus,tick,clickable,getTarget,setTarget,setButton};
}
