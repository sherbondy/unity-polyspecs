// Navigation events created in C# and those coming from an input module
// both act on the focused element of their own panel. Rebuild candidates
// on demand so a callback can hide, reorder or disable an item mid-menu.
function polyPanelNavigation(M,S,bounds,canFocus,focus,change,pooled,send){
    let recent=null;
    function changed(previous,next){
        if(previous)previous.editingRange=false;
        if(next){
            if(next.kind==='Slider'||next.kind==='SliderInt')next.editingRange=true;
            recent=next;
        }
        else if(previous===recent)recent=null;
    }
    function receiver(node){
        const panel=node?.element?.panel;
        if(panel)return panel.focus?.focusedElement||node.element;
        if(node||!recent?.panel||!recent.panel.shown||!canFocus(recent))return null;
        return recent;
    }
    function moduleEvent(node,data){
        const e=receiver(node);
        if(!e)return false;
        const kind=data.event==='OnMove'?'NavigationMoveEvent':
            data.event==='OnSubmit'?'NavigationSubmitEvent':data.event==='OnCancel'?'NavigationCancelEvent':'';
        if(!kind)return false;
        const evt=pooled(kind,null,data.moveVector?[data.moveVector,0]:[0]);
        evt.target=e;
        send(e,evt);
        if(evt.stopped||evt.focusIgnored)data.used=1;
        return true;
    }
    function sequence(root,current,reverse){
        const order=[];
        function add(e){
            if(canFocus(e)&&e.tabIndex>=0)order.push(e);
            for(const child of e.children)add(child);
        }
        add(root);
        if(!order.length)return null;
        // Positive tab indices precede normal document order. Keep equal
        // indices in hierarchy order, including all implicit zeroes.
        order.sort((a,b)=>(a.tabIndex||Infinity)-(b.tabIndex||Infinity));
        const i=order.indexOf(current);
        if(i===-1)return reverse?order[order.length-1]:order[0];
        return order[(i+order.length+(reverse?-1:1))%order.length];
    }
    function directional(root,current,dir){
        const left=dir===1,up=dir===2,x=left||dir===3;
        const base=bounds(current);
        // Compare the edge facing back along the direction of travel.
        // Only candidates overlapping the perpendicular lane take part.
        const edge=r=>left?-r.x-r.width:up?-r.y-r.height:x?r.x:r.y;
        const origin=edge(base);
        let forward=null,wrapped=null;
        function visit(e){
            if(!e.node||!enabledNode(e))return;
            if(canFocus(e)&&e.tabIndex>=0){
                const r=bounds(e);
                if(!r.width||!r.height)return;
                if(x?r.y>=base.y+base.height+1||r.y+r.height<=base.y-1:
                    r.x>=base.x+base.width+1||r.x+r.width<=base.x-1)return;
                const k=edge(r),d=(r.x-base.x)**2+(r.y-base.y)**2;
                const ahead=k>origin&&Math.abs(k-origin)>1e-6*Math.max(Math.abs(k),Math.abs(origin));
                const best=ahead?forward:wrapped;
                if(!best||k<best.k||k===best.k&&d<best.d){
                    const item={k,d,e};
                    if(ahead)forward=item;
                    else wrapped=item;
                }
                return;
            }
            for(const child of e.children)visit(child);
        }
        visit(root);
        return (forward||wrapped)?.e||current;
    }
    function enabledNode(e){
        return e.enabled!==false&&(e.style.display??e.raw.display)!==1&&S.active(e.node);
    }
    function adjust(e,evt){
        const dir=evt.direction;
        if(!e.editingRange||dir<1||dir>4)return false;
        if(e.raw.vertical?dir===1||dir===3:dir===2||dir===4)return false;
        const increasing=(dir===2||dir===3)!==!!e.inverted;
        const width=Math.abs(e.high-e.low),whole=e.kind==='SliderInt';
        let step=width?10**M.round(Math.log10(width*.01)):1;
        if(whole)step=Math.max(1,step);
        if(evt.modifiers&1)step*=10;
        const old=e.value;
        const next=M.round(old/step+(increasing ? .5001 : -.5001))*step;
        change(e,Math.max(Math.min(e.low,e.high),Math.min(Math.max(e.low,e.high),whole?M.round(next):Math.fround(next))),true);
        return old!==e.value;
    }
    function target(e,evt,kind){
        if(evt.immediate||evt.defaultPrevented||!e.panel||!canFocus(e))return;
        if(S.toolkit.groups?.navigation(e,evt,kind))return;
        const range=e.kind==='Slider'||e.kind==='SliderInt';
        if(kind==='NavigationSubmit'){
            if(e.kind==='Toggle'){
                change(e,!e.value,true);
                evt.stopped=true;
            }else if(range)e.editingRange=!e.editingRange;
        }else if(kind==='NavigationMove'&&range&&adjust(e,evt)){
            evt.stopped=true;evt.focusIgnored=true;
        }
    }
    function move(e,evt){
        if(!evt.direction||evt.focusIgnored||evt.stopped||evt.defaultPrevented||!e.panel)return;
        const c=e.panel.focus,current=c?.focusedElement||e,root=e.panel.root;
        const next=evt.direction===5||evt.direction===6
            ?sequence(root,current,evt.direction===6):directional(root,current,evt.direction);
        if(next&&next!==current){focus(next,true);evt.focusIgnored=true}
    }
    return {changed,receiver,moduleEvent,target,move};
}
