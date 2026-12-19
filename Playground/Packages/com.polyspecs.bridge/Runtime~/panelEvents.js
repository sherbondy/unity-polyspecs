// UI Toolkit events share hit testing with uGUI. Event coordinates remain
// in each document's top-left pixel space, including when a captured hand
// crosses a panel boundary or the document is rotated in the room.
function polyPanelEvents(M,S,enabled,dirty,coords,interactive){
    const {v,v2,copy}=M,api='UIElements.';
    const captures=new Map(),held=new Map(),repeat=new Map();
    const names={OnPointerEnter:'PointerEnter',OnPointerExit:'PointerLeave',
        OnPointerDown:'PointerDown',OnPointerUp:'PointerUp',OnPointerClick:'Click'};
    // UI Toolkit reserves separate ID ranges for mouse, touch, pen and XR.
    // XR hands occupy the first two tracked pointer slots in Unity 6.
    const pointerId=data=>data.$panelId??(data.pointerId?22+data.pointerId:0);
    const now=()=>Math.floor(S.time.unscaledTime*1000);
    const clickables=e=>e.clickable?[e.clickable,...e.manipulators||[]]:e.manipulators||[];
    const canFocus=e=>!!e?.focusable&&enabled(e)&&e.tabIndex>=0&&e.style?.display!==1&&e.style?.visibility!==1;
    const controller=panel=>panel&&(panel.focus||(panel.focus={$type:api+'FocusController',focusedElement:null}));
    const valueTypes={TextElement:'System.String',Button:'System.String',Label:'System.String',Toggle:'System.Boolean',Slider:'System.Single',SliderInt:'System.Int32',DropdownField:'System.String',
        TextField:'System.String',IntegerField:'System.Int32',UnsignedIntegerField:'System.UInt32',LongField:'System.Int64',
        UnsignedLongField:'System.UInt64',FloatField:'System.Single',DoubleField:'System.Double'};
    function emit(e,event,detail={},bubble=false,direct=false){
        const data={$type:api+event+'Event',target:e,timestamp:now(),...detail};
        // Freeze the path. A handler is allowed to remove or reparent itself.
        const path=[];
        for(let p=e;p;p=direct?null:p.parent)path.push(p);
        function invoke(p,trickle){
            const list=p.handlers[event];
            if(!list)return;
            data.currentTarget=p;
            if(detail.world&&p.node){
                const local=S.project(p.node,detail.world,true);
                data.localPosition=v(local.x+p.bounds.width/2,p.bounds.height/2-local.y,local.z);
            }else if(detail.position){
                const pos=coords(p,detail.position,-1);
                data.localPosition=v(pos.x,pos.y);
            }
            if(data.mousePosition&&data.localPosition)data.localMousePosition=v2(data.localPosition.x,data.localPosition.y);
            for(const entry of list.slice()){
                if(entry.trickle!==trickle||event==='Change'&&entry.valueType&&valueTypes[e.kind]!==entry.valueType)continue;
                if(entry.once){
                    const i=list.indexOf(entry);
                    if(i!==-1)list.splice(i,1);
                }
                S.broadcast(entry.fn,entry.user?[data,entry.arg]:[data]);
                if(data.immediate)break;
            }
        }
        for(let i=path.length-1;i>0;i--){
            invoke(path[i],true);if(data.stopped)return data;
        }
        invoke(e,true);
        if(!data.immediate)invoke(e,false);
        if(bubble)for(let i=1;i<path.length&&!data.stopped;i++)invoke(path[i],false);
        return data;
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
                if(next&&(next.panel!==panel||!canFocus(next)))next=null;
                if(next===old)continue;
                c.outgoing=old;
                if(old?.entry)S.toolkit.fields.leave(old);
                if(old)emit(old,'FocusOut',{relatedTarget:next},true);
                if(next&&next.panel===panel&&canFocus(next))emit(next,'FocusIn',{relatedTarget:old},true);
                if(next&&(next.panel!==panel||!canFocus(next)))next=null;
                c.focusedElement=next;
                if(old)emit(old,'Blur',{relatedTarget:next});
                if(old?.entry)S.toolkit.fields.finish(old);
                if(next&&(next.panel!==panel||!canFocus(next))){c.focusedElement=null;continue}
                if(next?.entry)S.toolkit.fields.enter(next);
                if(next)emit(next,'Focus',{relatedTarget:old});
            }
        }finally{
            c.pending=undefined;c.outgoing=null;c.switching=false;
        }
    }
    function capture(id,next){
        const old=captures.get(id)||null;
        if(old===next||next&&!next.panel)return;
        if(next)captures.set(id,next);else captures.delete(id);
        if(old)emit(old,'PointerCaptureOut',{relatedTarget:next,pointerId:id},true);
        if(next)emit(next,'PointerCapture',{relatedTarget:old,pointerId:id},true);
    }
    function detach(e){
        if(e.panel?.focus?.focusedElement===e)focus(e,false);
        for(const [id,owner] of captures)if(owner===e)capture(id,null);
        for(const [id,owner] of held)if(owner===e)held.delete(id);
        for(const item of clickables(e))repeat.delete(item);
        e.clickEvent=null;
    }
    function info(e,data){
        const point=data.$world,panel=e.panel,id=pointerId(data);
        let position;
        if(point&&panel?.draw){
            const p=S.project(panel.draw,point,true);
            position=v(panel.width*.5+p.x,panel.height*.5-p.y,p.z);
        }else position=data.$last||v();
        const prior=data.$last;
        const deltaPosition=prior&&data.$panel===panel?M.sub(position,prior):v();
        const direct=data.$direct;
        return {modifiers:data.modifiers??S.panel?.modifiers?.()??0,position,deltaPosition,world:point,pointerId:id,pointerType:id>=23?'tracked':id?'touch':'mouse',
            isPrimary:+(id>=23?id===23||!S.spatial?.slots[1]?.Tracked:id<2),button:-1,
            pressedButtons:held.has(id)?1:0,pressure:data.$pressure||0,clickCount:0,
            deltaTime:S.time.unscaledDeltaTime||0,direct};
    }
    function move(e,data){
        const cap=captures.get(pointerId(data));
        e=cap||e;
        if(!e?.panel||!enabled(e))return;
        const detail=info(e,data);
        if(data.$last&&data.$panel===e.panel&&Math.abs(detail.deltaPosition.x)+Math.abs(detail.deltaPosition.y)>.0001)
            compatibility(e,'PointerMove',detail,true,emit(e,'PointerMove',detail,true));
        data.$last=detail.position;data.$panel=e.panel;
    }
    function cancel(data){
        const id=pointerId(data),owner=captures.get(id)||held.get(id);
        if(owner?.panel){
            const props=info(owner,data);
            props.pressedButtons=0;props.clickCount=Math.max(1,data.clickCount||0);
            emit(owner,'PointerCancel',props,true);
        }
        end(id);
        data.$canceled=true;
    }
    function end(id){
        held.delete(id);
        for(const [item,r] of repeat)if(r.id===id)repeat.delete(item);
        capture(id,null);
    }
    function clickable(callback,withEvent=false,delay=0,interval=0){
        return {$type:api+'Clickable',clicked:withEvent?null:callback,
            clickedWithEventInfo:withEvent?callback:null,delay,interval,lastMousePosition:v2(),target:null};
    }
    function invoke(item,data){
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
        for(const item of clickables(e))if(!item.delay&&!item.interval)invoke(item,evt);
    }
    function tick(){
        for(const [item,r] of repeat){
            if(!item.target?.panel||!enabled(item.target)||!held.has(r.id)){repeat.delete(item);continue}
            if(now()>=r.at){
                r.at=now()+Math.max(1,item.interval);
                if(S.ui.slots[r.slot]?.hover?.element===item.target)invoke(item,r.data);
            }
        }
        for(const [id,e] of captures)if(!e.node||!S.active(e.node)||!enabled(e))capture(id,null);
    }
    function pointer(e,hook,data){
        const event=names[hook];
        if(!event||!data||data.$canceled&&event==='PointerUp')return;
        const id=pointerId(data);
        if(event==='PointerUp'||event==='PointerDown')e=captures.get(id)||e;
        if(!e?.panel||!enabled(e))return;
        const enter=event==='PointerEnter',leave=event==='PointerLeave';
        const detail=info(e,data);
        if(!enter&&!leave){
            detail.button=data.button||0;
            // PanelEventHandler receives uGUI's previous count on down.
            // Its activation filters expect the new click, including the first.
            let clicks=data.clickCount||0;
            if(event==='PointerDown')clicks=now()>(e.panel.lastClickMs||0)+300?1:clicks+1;
            if(event==='Click')e.panel.lastClickMs=now();
            detail.clickCount=Math.max(1,clicks);
        }
        if(event==='PointerDown'){held.set(id,e);detail.pressedButtons=1;e.clickEvent=null}
        if(event==='PointerUp'||event==='Click')detail.pressedButtons=0;
        const result=emit(e,event,detail,!enter&&!leave);
        if(event!=='Click')compatibility(e,event,detail,!enter&&!leave,result);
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
                invoke(item,result);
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
    function compatibility(e,name,detail,bubble,original){
        if(detail.pointerId!==0||original.defaultPrevented)return;
        const mouse=name.replace(/^Pointer/,'Mouse');
        const p=detail.position,d=detail.deltaPosition;
        emit(e,mouse,{...detail,mousePosition:v2(p.x,p.y),mouseDelta:v2(d.x,d.y)},bubble);
    }
    function setButton(e,item){
        if(e.clickable===item)return;
        if(e.clickable)setTarget(e.clickable,null);
        if(item){setTarget(item,null);item.target=e}
        e.clickable=item;
    }
    function call(kind,name,x,args,param){
        const [a,b,c]=args,k=name.slice(4);
        if(kind==='PointerCaptureHelper'){
            const cap=captures.get(b);
            if(name==='CapturePointer')return capture(b,a);
            if(name==='ReleasePointer'){if(cap===a||cap?.panel===a)capture(b,null);return}
            if(name==='HasPointerCapture')return +(cap===a);
            return cap?.panel===a?cap:null;
        }
        if(kind==='FocusController'){
            if(name==='IgnoreEvent'){a.focusIgnored=true;return}
            return x.focusedElement;
        }
        if(kind==='Focusable'||kind==='VisualElement'){
            if(name==='Focus'||name==='Blur')return focus(x,name==='Focus');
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
        if(name==='PreventDefault'){x.defaultPrevented=true;return}
        if(name==='StopPropagation'||name==='StopImmediatePropagation'){
            x.stopped=true;if(name==='StopImmediatePropagation')x.immediate=true;
        }
    }
    return {call,emit,detach,activate,move,pointer,capture:id=>captures.get(id),cancel,end,focus,tick,clickable,getTarget,setTarget,setButton};
}
