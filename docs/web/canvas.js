import {polyScene,doc,methods,deckDoc,deckCode} from 'polyspecs:canvas';

// All pointer selection, capture and coordinate conversion is performed
// by the exported runtime. The SVG reads back the C# marker transform.
const box=document.querySelector('[data-drag-board]');
if(box){
    const find=attr=>box.querySelector('[data-drag-'+attr+']');
    const pad=find('pad'),marker=find('marker'),bounds=find('bounds');
    const board=box.querySelector('svg'),status=find('state'),ring=find('pointer');
    const state=polyScene(doc,methods,{});
    const tick=()=>state.tick(1/60);
    tick();
    const n=state.find('Drag board'),probe=n.scripts[0],image=state.component(n,'UI.Image');
    const home={x:14,y:9};
    const round=x=>Math.round(x*10)/10;
    let pointer=null,last=home,animation=0;
    function paint(label){
        const {x,y}=probe.marker.$node.p;
        marker.setAttribute('transform','translate('+x+' '+(-y)+')');
        find('link').setAttribute('d','M0 0L'+x+' '+(-y));
        find('local').textContent='('+round(x)+', '+round(y)+')';
        status.textContent=label;
    }
    function settings(){
        const k=Number(pad.value);
        state.call('UI.Graphic','set_raycastPadding',image,[state.q(k,k,k,k)]);
        const [left,bottom,right,top]=n.ui.hitPadding,[x,y,w,h]=n.rect;
        const width=w-left-right,height=h-top-bottom;
        const attrs={x:x+left,y:-(y+h-top),width,height};
        for(const key of Object.keys(attrs))bounds.setAttribute(key,attrs[key]);
        find('size').textContent=width+' × '+height;
        find('units').textContent=String(k).replace('-','−');
        pad.setAttribute('aria-valuetext',k+' canvas units');
    }
    function point(e){
        const xy=new DOMPoint(e.clientX,e.clientY).matrixTransform(board.getScreenCTM().inverse());
        return {x:Math.min(137,Math.max(-137,xy.x)),y:Math.min(74,Math.max(-74,-xy.y))};
    }
    function input(p,held,release=false){
        last=p;
        const world=state.project(n,state.v(p.x,p.y,0));
        const view=state.call('Camera','WorldToViewportPoint',probe.view,[world]);
        state.pointer(view.x,view.y,held);
        tick();
        const slot=state.ui.slots[0],inside=slot.data?.pointerEnter?.$node===n;
        const dragging=!!slot.data?.dragging;
        ring.setAttribute('opacity',release?'0':'1');
        ring.setAttribute('cx',p.x);ring.setAttribute('cy',-p.y);
        bounds.setAttribute('fill-opacity',inside?'.13':'.035');
        paint(release?'Released':dragging?(inside?'Dragging':'Captured outside'):held?(slot.drag?'Pressed':'Miss'):inside?'Hover':'Outside');
    }
    function finish(){
        if(animation)cancelAnimationFrame(animation);
        animation=0;
        if(pointer!==null||state.input.held)input(last,false,true);
        pointer=null;
    }
    function reset(){
        finish();
        pad.value=-10;
        settings();
        state.call('RectTransform','set_anchoredPosition',probe.marker,[state.v2(home.x,home.y)]);
        input(home,false,true);paint('Ready');
        bounds.setAttribute('fill-opacity','.035');
    }
    function replay(){
        finish();
        input({x:0,y:0},false);
        input({x:0,y:0},true);
        const start=performance.now(),duration=matchMedia('(prefers-reduced-motion: reduce)').matches?0:1150;
        const next=now=>{
            const t=duration?Math.min(1,Math.max(0,(now-start)/duration)):1;
            const x=(3-2*t)*t*t*110;
            input({x,y:x*.2},true);
            if(t<1)animation=requestAnimationFrame(next);
            else{finish();paint('Released outside')}
        };
        animation=requestAnimationFrame(next);
    }
    board.addEventListener('pointerdown',e=>{
        if(pointer!==null||e.button!==0)return;
        finish();pointer=e.pointerId;
        board.setPointerCapture(pointer);
        const p=point(e);
        input(p,false);input(p,true);
    });
    board.addEventListener('pointermove',e=>{
        if(animation||pointer!==null&&pointer!==e.pointerId)return;
        input(point(e),pointer!==null);
    });
    for(const event of ['pointerup','pointercancel','lostpointercapture'])board.addEventListener(event,e=>{
        if(pointer!==e.pointerId)return;
        if(event==='pointerup')input(point(e),true);
        finish();
    });
    board.addEventListener('pointerleave',()=>{
        if(pointer===null&&!animation){
            input({x:137,y:74},false,true);
            paint('Ready');
        }
    });
    window.addEventListener('blur',finish);
    pad.addEventListener('input',()=>{finish();settings();paint('Ready')});
    find('reset').onclick=reset;
    find('run').onclick=replay;
    reset();
}

const lab=document.querySelector('[data-hit-lab]');
if(lab){
    const find=k=>lab.querySelector('[data-hit-'+k+']');
    const state=polyScene(deckDoc,deckCode,{});
    for(let i=0;i<8;i++)state.tick(1/60);
    const p=state.find('Pointer deck').scripts[0];
    if(!p.done||p.streams!==5||p.queries!==10)throw Error('Pointer deck failed to initialize');
    const data=state.call('EventSystems.PointerEventData','.ctor',null,[p.system]);
    const results=[],slider=find('x'),surface=find('pad');
    const update=()=>{
        const x=Number(slider.value),allowed=find('group').checked,physics=find('physics').checked;
        const world=state.project(p.front.$node,{x,y:0,z:0});
        const pt=state.call('Camera','WorldToScreenPoint',p.eye,[world]);
        data.position={x:pt.x,y:pt.y};
        state.call('CanvasGroup','set_blocksRaycasts',p.blocker,[allowed]);
        state.call('UI.GraphicRaycaster','set_blockingObjects',p.front,[physics?3:0]);
        for(const caster of [p.solid,p.flat])state.call('Behaviour','set_enabled',caster,[physics]);
        state.call('EventSystems.EventSystem','RaycastAll',p.system,[data,results]);
        find('unit').textContent=x;
        find('cursor').setAttribute('transform','translate('+x+' 0)');
        find('ribbon').setAttribute('opacity',allowed?'1':'.32');
        find('occluder').setAttribute('opacity',physics?'1':'0');
        find('total').textContent=results.length+' hit'+(results.length===1?'':'s');
        const rows=results.map(hit=>{
            const row=document.createElement('li');
            for(const field of [hit.gameObject.$node.name,hit.module.$type.split('.').at(-1),String(hit.depth)]){
                const span=document.createElement('span');span.textContent=field;row.append(span);
            }
            return row;
        });
        find('rows').replaceChildren(...rows);
        const top=results[0]?.gameObject.$node.name;
        find('explain').textContent=!top?'The pointer is outside both rectangles. The result list is empty.':
            top==='Block'||top==='Tile'?'The collider stops the canvas ray. The physics modules report their own hits.':
            top==='Ribbon'?'Both graphics contain the pointer. The ribbon has the higher depth on this canvas.':
            !allowed?'The ribbon’s CanvasGroup lets the pointer pass through to the background.':
            Math.abs(x)<=128?'RectMask2D excludes the striped area, even though it is inside the ribbon’s rectangle.':
            'Only the background contains the pointer.';
    };
    for(const field of lab.querySelectorAll('input'))field.addEventListener('input',update);
    for(const button of lab.querySelectorAll('[data-hit-move]'))button.addEventListener('click',()=>{
        slider.value=button.dataset.hitMove;update();
    });
    const adjust=e=>{
        const rect=surface.getBoundingClientRect();
        slider.value=Math.round(360*(e.clientX-rect.left)/rect.width-180);update();
    };
    surface.addEventListener('pointerdown',e=>{
        if(e.button!==0||!e.isPrimary)return;
        surface.setPointerCapture(e.pointerId);adjust(e);
    });
    surface.addEventListener('pointermove',e=>{if(surface.hasPointerCapture(e.pointerId))adjust(e)});
    update();
}
