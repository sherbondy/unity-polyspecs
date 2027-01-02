// Pooled events created by game code use the same panel hit test and
// capture table as hardware input. Keep the button ledger local to a
// scene. A synthetic press must never masquerade as a real hand pinch.
function polyPanelPointers(M,S,held,captures,findAt,emit,deliver,capture,focus,canFocus,activate,transition){
    const {v,v2,copy}=M;
    const buttons=new Map(),presses=new Map(),hovered=new Map();
    const pressed=id=>buttons.get(id)??(held.has(id)?1:0);
    function update(id,b,on){
        if(b<0||b>=32)return;
        const bits=on?pressed(id)|(1<<b):pressed(id)&~(1<<b);
        if(bits)buttons.set(id,bits);else buttons.delete(id);
    }
    const point=p=>p?v(p.x,p.y,p.z||0):v();
    const xy=p=>p?v2(p.x,p.y):v2();
    function mouse(data,args){
        const [source,button,count,delta,modifiers]=args;
        const explicit=args.length===5;
        data.mousePosition=xy(explicit?source:source?.mousePosition);
        data.localMousePosition=copy(data.mousePosition);
        data.mouseDelta=xy(explicit?delta:source?.mouseDelta??source?.delta);
        data.button=explicit?button:source?.button??0;
        if(data.$event==='MouseMove'&&source?.$type==='Event')data.button=0;
        data.clickCount=explicit?count:source?.clickCount??0;
        data.modifiers=(explicit?modifiers:source?.modifiers)||0;
        data.pressedButtons=source?.pressedButtons??pressed(0);
        if(data.$event==='Wheel')data.delta=point(source?.delta);
    }
    function pointer(data,args){
        const [a,modifiers]=args;
        let p=a?.position,d=a?.deltaPosition;
        data.button=-1;data.pointerId=0;data.pointerType='';
        data.isPrimary=!!a;
        data.tilt=xy(a?.tilt);data.radius=v2();data.radiusVariance=v2();
        data.pressure=data.deltaTime=data.clickCount=data.pressedButtons=0;
        data.altitudeAngle=data.azimuthAngle=data.tangentialPressure=0;
        data.twist=a?.twist||0;data.penStatus=a?.penStatus||0;
        data.modifiers=modifiers??a?.modifiers??0;
        if(a?.$type==='Touch'){
            const id=1+(a.fingerId||0),phase=a.phase||0;
            data.pointerId=id;data.pointerType='touch';data.isPrimary=id===1;
            if(phase===0||phase===3||phase===4){
                data.button=0;update(id,0,phase===0);
            }
            data.deltaTime=a.deltaTime||0;data.clickCount=a.tapCount||0;
            const max=a.maximumPossiblePressure||0;
            data.pressure=Math.abs(max)>1e-30?(a.pressure||0)/max:1;
            data.altitudeAngle=a.altitudeAngle||0;data.azimuthAngle=a.azimuthAngle||0;
            data.radius=v2(a.radius||0,a.radius||0);
            data.radiusVariance=v2(a.radiusVariance||0,a.radiusVariance||0);
        }else if(a?.$type==='PenData'){
            data.pointerId=21;data.pointerType='pen';d=a.deltaPos;
            data.pressure=a.pressure||0;
            if(a.contactType===1||a.contactType===2){
                data.button=0;update(21,0,a.contactType===1);
            }
        }else if(a?.$type==='Event'){
            const id=a.pointerType===1?1:a.pointerType===2?21:0;
            data.pointerType=id===0?'mouse':id===1?'touch':'pen';
            data.pointerId=id;p=a.mousePosition;d=a.delta;
            data.clickCount=a.clickCount||0;
            const type=a.rawType??a.type;
            if(type===0||type===1||type===30||type===31){
                data.button=a.button||0;update(id,data.button,type===0||type===30);
            }
            data.pressure=id===0?(pressed(0) ? .5 : 0):a.pressure||0;
        }else if(a){
            // IPointerEvent copies preserve the original panel coordinates
            // and device state, never the dispatch path or target.
            for(const key of ['button','pointerId','pointerType','isPrimary','deltaTime','clickCount',
                'pressure','tangentialPressure','altitudeAngle','azimuthAngle','pressedButtons'])
                if(a[key]!==undefined)data[key]=a[key];
            data.radius=xy(a.radius);data.radiusVariance=xy(a.radiusVariance);
        }
        // PointerEventBase converts a Touch's two angles into screen
        // tilt first. The two angle getters read back from that plane.
        if(data.pointerType==='touch'&&a?.$type==='Touch'){
            const u=data.altitudeAngle,w=data.azimuthAngle;
            if(w!==0||u!==0){
                const t=Math.cos(w)/Math.sin(w);
                data.tilt=v2(Math.atan(t*Math.cos(u)),Math.atan(t*Math.sin(u)));
            }
        }
        if(data.pointerType==='pen'&&(a?.$type==='Event'||a?.$type==='PenData')){
            update(data.pointerId,1,data.penStatus===2);
            update(data.pointerId,5,data.penStatus===8);
        }
        if(a&&a.pressedButtons===undefined)data.pressedButtons=pressed(data.pointerId);
        data.position=point(p);data.localPosition=copy(data.position);data.deltaPosition=point(d);
    }
    function pool(data,args){
        const event=data.$event;
        if(event.startsWith('Mouse')||event==='Wheel')mouse(data,args);
        else pointer(data,args);
        if(/(Enter|Leave)$/.test(event))data.bubbles=false;
        data.ignoreDisabledElements=/(Down|Up|Cancel)$/.test(event)||event==='Wheel'||event==='Click';
        if(args[0]?.$type==='Event'){
            data.imguiEvent=copy(args[0]);
            data.originalMousePosition=xy(args[0].mousePosition);
        }
    }
    function post(panel,event){
        const name=event.$event,id=event.pointerId??0,pos=event.position||event.mousePosition;
        const explicit=event.target;
        if(explicit&&explicit.panel!==panel)return;
        const owner=captures.get(id);
        const hitTest=/^(Pointer|Mouse)(Down|Up|Move|Cancel)$/.test(name);
        const captured=hitTest&&owner?.panel===panel&&(!explicit||owner===explicit);
        if(!hitTest&&name!=='Wheel'&&!explicit)return;
        const picked=findAt(panel,pos);
        const target=captured?owner:explicit||picked||panel.root;
        if(!target)return;
        event.target=target;
        if(captured)event.ignoreDisabledElements=false;
        if(!hitTest||!name.startsWith('Pointer')||!event.position){
            emit(target,name,event,event.bubbles,false,event);
            return;
        }
        const moving=S.toolkit.lists?.drag?.active(id);
        deliver(target,name,event,event.bubbles,event);
        if(moving&&(name==='PointerUp'||name==='PointerCancel')){
            presses.delete(id);
            if(captures.get(id)===owner)capture(id,null);
        }
        if(name==='PointerDown'&&event.button===0){
            presses.set(id,target);
            if(!event.defaultPrevented&&!event.focusIgnored)
                for(let p=target;p;p=p.parent)if(canFocus(p)){focus(p,true);break}
        }
        if(name==='PointerUp'||name==='PointerCancel'){
            const start=presses.get(id);
            if(name==='PointerCancel'||event.button===0)presses.delete(id);
            if(name==='PointerUp'&&event.button===0&&start?.panel===panel&&
                !event.defaultPrevented&&target.panel===panel){
                const end=picked;
                for(let p=start;p;p=p.parent){
                    if(!common(p,end))continue;
                    const click={...event,$type:'UIElements.ClickEvent',$event:'Click',stopped:false,
                        immediate:false,clickCount:Math.max(1,event.clickCount),target:p};
                    p.clickEvent=emit(p,'Click',click,true,false,click);
                    activate(p);
                    break;
                }
            }
            if(event.pointerType==='touch'||event.pointerType==='pen')capture(id,null);
        }
        const previous=hovered.get(id);
        const released=(name==='PointerUp'||name==='PointerCancel')&&
            (event.pointerType==='touch'||event.pointerType==='pen');
        const next=released||picked?.panel!==panel?null:picked;
        if((previous||null)!==next){
            if(next)hovered.set(id,next);else hovered.delete(id);
            const detail={};
            for(const k of ['pointerId','pointerType','isPrimary','position','deltaPosition','deltaTime','button',
                'pressedButtons','clickCount','pressure','tangentialPressure','modifiers','radius','radiusVariance',
                'tilt','twist','penStatus','altitudeAngle','azimuthAngle'])detail[k]=event[k];
            transition(previous,next,detail,detail);
        }
    }
    function detach(e){
        for(const [id,item] of presses)if(item===e)presses.delete(id);
        for(const [id,item] of hovered)if(item===e)hovered.delete(id);
    }
    function common(ancestor,end){
        for(let p=end;p;p=p.parent)if(p===ancestor)return true;
        return false;
    }
    return {pool,post,detach,releaseButtons:id=>buttons.delete(id)};
}
