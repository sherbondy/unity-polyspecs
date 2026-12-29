// The Input System samples queued UI events on its next update. Keep
// pointer ownership and stick origins per component, even when a scene
// contains several pads or a prefab is instantiated more than once.
function polyOnScreen(M,S,control){
    const {v2,clamp}=M;
    const active=new Set(),states=new Map();
    const lower=t=>(t||'').toLowerCase();
    const alias=k=>({selectbutton:'select',startbutton:'start',leftstickbutton:'leftstickpress',
        rightstickbutton:'rightstickpress',a:'buttonsouth',b:'buttoneast',x:'buttonwest',y:'buttonnorth'})[k]||k;
    const key=(layout,k)=>layout==='gamepad'?alias(k):k;
    function anchored(c,v){
        const n=c.$node,o=n.ui?.offset;
        if(!o)return;
        n.p.x=o.x+v.x;n.p.y=o.y+v.y;
    }
    function release(c){
        if(c.stick&&c.home&&c.pointer!==null)anchored(c,c.home);
        c.pointer=null;c.pressed?.clear();
        c.value=c.stick?v2():0;
    }
    function setup(c){
        release(c);
        active.delete(c);
        c.control=null;
        if(!S.active(c.$node)||c.$dead||!c.$enabled)return;
        // Unity serializes both /<Layout>/control and <Layout>/control.
        // Keep the original value visible through controlPath.
        if(!/^\/?<(Gamepad|Keyboard|Mouse|Joystick)>\/[^/]+(?:\/[^/]+)?$/i.test(c.controlPath))return;
        const target=control(c.controlPath);
        if(c.stick!==/^(leftstick|rightstick|dpad|stick|delta|scroll)$/.test(target.name))return;
        c.control=target;
        active.add(c);
    }
    function attach(n,raw){
        n.onScreen=raw.map(row=>{
            const stick=row.range!=null;
            const c=S.attach(n,'InputSystem.OnScreen.'+(stick?'OnScreenStick':'OnScreenButton'));
            Object.assign(c,{stick,$enabled:row.enabled,controlPath:row.path,control:null,pointer:null,
                movementRange:row.range,behaviour:row.mode,dynamicOriginRange:row.origin,
                useIsolatedInputActions:!!row.isolated,pressed:stick?null:new Set()});
            return c;
        });
    }
    function activate(n){
        for(const c of n.onScreen)if(active.has(c)!==!!(c.$enabled&&!c.$dead&&S.active(n)))setup(c);
    }
    function handler(n,name){
        return n.onScreen?.some(c=>active.has(c)&&(name==='OnPointerUp'||name==='OnPointerDown'||c.stick&&name==='OnDrag'));
    }
    function extended(n,x,y){
        return n.onScreen?.some(c=>active.has(c)&&c.stick&&c.behaviour===2&&Math.hypot(x,y)<=c.dynamicOriginRange);
    }
    function event(c,name,data){
        if(!active.has(c))return;
        if(!data)throw S.exception('Expected pointer data.','System.ArgumentNullException');
        const id=data.pointerId??-1;
        if(!c.stick){
            if(name==='OnPointerDown')c.pressed.add(id);
            if(name==='OnPointerUp')c.pressed.delete(id);
            c.value=+!!c.pressed.size;
            return;
        }
        if(c.pointer!==null&&c.pointer!==id)return;
        if(name==='OnPointerUp'){release(c);return}
        if(name!=='OnPointerDown'&&(name!=='OnDrag'||c.pointer===null))return;
        const n=c.$node;
        let parent=S.map[n.parent];
        while(parent&&!parent.rect)parent=S.map[parent.parent];
        if(!parent||!n.ui?.offset)return;
        const pos=S.canvasSpace.intersect(parent,data.position,data.pressEventCamera)?.local;
        if(!pos||!Number.isFinite(pos.x)||!Number.isFinite(pos.y))return;
        if(name==='OnPointerDown'){
            c.home=v2(n.p.x-n.ui.offset.x,n.p.y-n.ui.offset.y);
            c.start=c.behaviour===1?c.home:v2(pos.x,pos.y);
            c.pointer=id;
            if(c.behaviour===2)anchored(c,c.start);
            if(c.behaviour!==1)return;
        }
        const dx=pos.x-c.start.x,dy=pos.y-c.start.y;
        const range=c.movementRange;
        const scale=range>0?1/Math.max(range,Math.hypot(dx,dy)):0;
        const base=c.behaviour===2?c.start:c.home;
        c.value=v2(dx*scale,dy*scale);
        anchored(c,v2(base.x+c.value.x*range,base.y+c.value.y*range));
    }
    function route(n,name,data){
        if(name!=='OnPointerDown'&&name!=='OnDrag'&&name!=='OnPointerUp')return;
        for(const c of n.onScreen)event(c,name,data);
    }
    function call(name,c,a){
        if(name.startsWith('get_'))return name==='get_useIsolatedInputActions'?+c.useIsolatedInputActions:c[name.slice(4)];
        if(name.startsWith('set_')){
            c[name.slice(4)]=name==='set_useIsolatedInputActions'?!!a:a;
            if(name==='set_controlPath')setup(c);
            return;
        }
        if(!c.useIsolatedInputActions)return event(c,name,a);
    }
    // One logical device per layout. Combining several buttons on a shared
    // vector must preserve the component that did not change this frame.
    function tick(){
        states.clear();
        for(const c of active){
            if(c.$dead||c.$node.dead||!S.active(c.$node)||!c.$enabled){release(c);active.delete(c);continue}
            const d=c.control.device,k=key(d,c.control.name);
            let state=states.get(d);
            if(!state)states.set(d,state=Object.create(null));
            if(c.stick){
                const prev=state[k];
                if(!prev||M.len(c.value)>M.len(prev))state[k]=c.value;
            }else if(c.value)state[k]=1;
        }
        for(const [device,state] of states){
            if(device==='keyboard'){
                state.anykey=+!!Object.keys(state).length;
                for(const k of ['shift','ctrl','alt','meta'])if(state['left'+k]||state['right'+k])state[k]=1;
            }
            if(device==='gamepad'||device==='joystick'){
                for(const axis of device==='gamepad'?['leftstick','rightstick','dpad']:['stick']){
                    const pos=state[axis]||v2(),neg=k=>state[axis+'/'+k]||0;
                    let x=pos.x+neg('right')-neg('left')+neg('x'),y=pos.y+neg('up')-neg('down')+neg('y');
                    const scale=axis==='dpad'?1/Math.max(1,Math.hypot(x,y)):1;
                    state[axis]=v2(clamp(x*scale,-1,1),clamp(y*scale,-1,1));
                }
            }
        }
    }
    function suspend(){for(const c of active)release(c);states.clear()}
    function value(d,k){
        const state=states.get(d);
        if(!state)return undefined;
        return state[key(d,k)]??(/^(delta|scroll|stick|leftstick|rightstick|dpad)$/.test(k)?v2():0);
    }
    return {attach,handler,route,extended,call,activate,tick,suspend,value,has:layout=>states.has(layout),busy:()=>states.size>0};
}
