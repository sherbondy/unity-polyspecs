import {polyScene,doc,methods} from 'polyspecs:canvas';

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
