// ScrollRect movement in the viewport's own units. 0 is left/bottom and
// 1 is right/top, independent of content anchors and pivot.
function polyScroll(M,S,local,project,set,update){
    const {v2,clamp,copy}=M,items=[],keys=['x','y'],fields=['horizontal','vertical'];
    const at=id=>S.map[id];
    function attach(n,d){
        const c=n.scroll=S.attach(n,'UI.ScrollRect');
        Object.assign(c,d);
        c.$enabled=d.enabled!==false;c.events=Object.create(null);c.config=d;
        c.velocity=v2();c.bars=[];
        c.visibility=(d.visibility||[0,0]).slice();c.spacing=(d.spacing||[0,0]).slice();
        items.push(c);
    }
    function hydrate(c,map){
        c.content=map(c.config.content);c.explicitViewport=map(c.config.viewport);
        c.viewport=c.explicitViewport||c.$node.id;
        c.bars=c.config.bars.map(map);
        for(let axis=0;axis<2;axis++){
            const bar=at(c.bars[axis])?.control;
            if(bar){bar.scroll=c;bar.axis=axis}
        }
        if(ready(c))sync(c,false);
    }
    function ready(c){
        return c&&c.$enabled&&S.active(c.$node)&&!!at(c.content)?.rect&&!!at(c.viewport)?.rect;
    }
    function stop(c){c.velocity.x=0;c.velocity.y=0}
    function bounds(c,i){
        const t=at(c.content),r=t.rect,b=at(c.viewport).rect;
        const size=b[i+2],length=r[i+2],extent=Math.max(0,length-size);
        const high=b[i]-r[i]+Math.max(0,size-length)*t.ui.pivot[keys[i]];
        return {size,length,low:high-extent,high,extent};
    }
    // With no scrolling range Unity still reports one of the endpoints.
    // At a coincident edge the last bit of the world-to-local transformation
    // decides which one. Match the float reciprocal estimate and two refinement
    // steps observed on Unity's Arm editor, without rounding actual motion.
    const f=Math.fround;
    function reciprocal(x){
        if(!x||!Number.isFinite(x))return 0;
        if(Math.abs(x)===1)return x;
        const b=2**(Math.floor(Math.log2(Math.abs(x)))+1);
        const bucket=Math.floor(Math.abs(x)*512/b);
        let result=Math.sign(x)*Math.round(131072/(bucket+.5))/(256*b);
        result=f(result*f(2-x*result));
        return f(result*f(2-x*result));
    }
    function axisFrame(n,i){
        if(!n)return null;
        const cache=n.scrollFrame||(n.scrollFrame=[]),world=S.world(n);
        if(cache[i]?.world===world)return cache[i];
        const k=keys[i],p=f(n.p[k]),s=f(n.s[k]),inv=reciprocal(s);
        const parent=axisFrame(at(n.parent),i);
        const aligned=!!s&&n.q.x===0&&n.q.y===0&&n.q.z===0&&(!parent||parent.aligned);
        return cache[i]={world,aligned,
            origin:parent?f(parent.origin+parent.scale*p):p,scale:parent?f(s*parent.scale):s,
            inverse:parent?f(parent.inverse*inv):inv,offset:f(((parent?.offset||0)-p)*inv)};
    }
    function endpoint(c,i,delta){
        const t=at(c.content),view=at(c.viewport);
        const a=axisFrame(t,i),b=axisFrame(view,i);
        if(!a.aligned||!b.aligned||t.parent!==view.id)return +(delta>.00001);
        const project=x=>f(f(a.origin+f(x)*a.scale)*b.inverse+b.offset);
        let lo=project(t.rect[i]),hi=project(t.rect[i]+t.rect[i+2]);
        if(lo>hi)[lo,hi]=[hi,lo];
        const length=f(hi-lo),size=f(view.rect[i+2]);
        const center=f(lo+length*.5);
        const slack=Math.max(0,f(size-length));
        const adjusted=f(center-slack*(f(t.ui.pivot[keys[i]])-.5));
        return +(f(view.rect[i])>f(adjusted-.5*Math.max(size,length)));
    }
    function norm(c,i){
        const {extent,high,size}=bounds(c,i),delta=high-at(c.content).p[keys[i]];
        if(extent>Math.max(.00001,size*1e-6))return delta/extent;
        return c.config.visibility?endpoint(c,i,delta):+(delta>.00001);
    }
    const position=c=>v2(norm(c,0),norm(c,1));
    function setAxis(c,i,value){
        if(!at(c.content)||!at(c.viewport))return;
        const {extent,high}=bounds(c,i),k=keys[i];
        const t=at(c.content),next=high-extent*value;
        if(Math.abs(t.p[k]-next)>.00001){t.p[k]=next;c.velocity[k]=0}
    }
    function sync(c,notify){
        const t=at(c.content),value=position(c);
        const changed=c.prev&&(Math.abs(c.prev.x-value.x)>1e-6||Math.abs(c.prev.y-value.y)>1e-6||
            t.rect[2]!==c.width||t.rect[3]!==c.height);
        c.prev=value;c.width=t.rect[2];c.height=t.rect[3];
        for(let i=0;i<2;i++){
            const bar=at(c.bars[i])?.control;
            if(!bar)continue;
            const k=keys[i],b=bounds(c,i);
            bar.size=b.length>0?clamp((b.size-Math.abs(t.p[k]-clamp(t.p[k],b.low,b.high)))/b.length):1;
            set(bar,value[k],notify,true);update(bar);
        }
        if(notify&&changed)S.signal(c,'onValueChanged',[copy(value)]);
    }
    function point(c,ray,tip){
        const t=at(c.viewport);
        if(!t||!tip&&!ray)return null;
        const p=project(t,ray,tip);
        return p?local(t,p.point):null;
    }
    function begin(p,c,ray,tip){
        if(!ready(c)||c.pointer)return;
        const start=point(c,ray,tip);if(!start)return;
        stop(c);
        p.scroll={c,start,content:copy(at(c.content).p),direct:!!tip,moved:false};
        c.pointer=p;
        if(c.$node.element?.scrolling){
            c.panelElapsed=0;c.panelSpring=null;
            p.scroll.chain=panelChain(p,c,ray,tip);
        }
    }
    function contact(p,tip,cfg){
        if(!p.scroll?.direct||!tip||!ready(p.scroll.c))return false;
        const pos=project(at(p.scroll.c.viewport),null,tip);
        return cfg.nativePoke?pos.signed<cfg.depth*.025&&pos.depth<=cfg.depth:
            pos.depth<=(cfg.pokeRadius??.008)*1.45;
    }
    // Each scroll view has its own orientation, axes and panel scale.
    // Sample all starting points before the first drag. Once an inner
    // view consumes a delta, an ancestor must not replay that same travel.
    function panelChain(p,c,ray,tip){
        const chain=[];
        for(let e=c.$node.element;e;e=e.parent){
            const view=e.node?.scroll;
            if(!e.scrolling||!ready(view)||view.pointer&&view.pointer!==p)continue;
            const start=point(view,ray,tip);
            if(start)chain.push({c:view,start,content:copy(at(view.content).p),time:S.time.unscaledTime});
        }
        return chain;
    }
    function elastic(origin,delta,b){
        const size=b.size;
        if(size<=0)return origin;
        let edge=clamp(origin,b.low,b.high),outside=origin-edge;
        // Undo rubber-banding when a gesture interrupts a spring before
        // applying the new travel. The inverse is bounded at one viewport.
        if(outside)delta+=outside*size/Math.max(.0001,size-Math.abs(outside));
        const raw=edge+delta;
        edge=clamp(raw,b.low,b.high);
        outside=raw-edge;
        return edge+outside*size/(size+Math.abs(outside));
    }
    // A hand ray can move across a world panel while the originating
    // device's 2D screen position stays fixed. Test travel on the same
    // plane as the gesture, in UI Toolkit points along enabled axes.
    function panelThreshold(p,ray,tip){
        const d=p.scroll;
        for(const entry of d.chain){
            const c=entry.c;
            if(!ready(c))continue;
            const pos=point(c,ray,d.direct?tip:null);
            if(!pos)continue;
            const dx=c.horizontal?pos.x-entry.start.x:0;
            const dy=c.vertical?pos.y-entry.start.y:0;
            const dist=dx*dx+dy*dy;
            if(!d.direct&&dist>1000000){
                entry.start=pos;entry.content=copy(at(c.content).p);
                continue;
            }
            if(dist>=100)return true;
        }
        return false;
    }
    function panelDrag(p,ray,tip){
        const d=p.scroll;
        let taken=false;
        for(const entry of d.chain){
            const c=entry.c,e=c.$node.element;
            if(!ready(c)||!e?.panel||c.pointer&&c.pointer!==p)continue;
            const pos=point(c,ray,d.direct?tip:null);
            if(!pos)continue;
            const s=e.scrolling,sign=s.touchScrollDirection===1?-1:1;
            const t=at(c.content),time=S.time.unscaledTime;
            const dx=c.horizontal?sign*(pos.x-entry.start.x):0;
            const dy=c.vertical?sign*(pos.y-entry.start.y):0;
            const dist=dx*dx+dy*dy;
            if(taken||(!d.direct&&dist>1000000)){
                entry.start=pos;entry.content=copy(t.p);entry.time=time;
                if(c.pointer===p)stop(c);
                continue;
            }
            if(!entry.moved&&dist<100)continue;
            let changed=false;
            for(let i=0;i<2;i++){
                if(!c[fields[i]])continue;
                const k=keys[i],b=bounds(c,i),delta=i?dy:dx;
                const origin=entry.content[k];
                const next=c.movementType===1?elastic(origin,delta,b):c.movementType===2?
                    clamp(origin+delta,b.low,b.high):origin+delta;
                const travel=next-t.p[k];
                if(Math.abs(travel)>.00001)changed=true;
                if(c.inertia){
                    const weight=1-clamp(10*(time-entry.time));
                    c.velocity[k]=c.velocity[k]*weight*(1-10*.004167)+travel*10;
                    if(c.movementType===2&&(next===b.low||next===b.high))c.velocity[k]=0;
                }else c.velocity[k]=0;
                t.p[k]=next;
            }
            entry.time=time;
            if(changed){
                c.pointer=p;
                entry.moved=d.moved=true;
                c.panelElapsed=0;c.panelSpring=null;
                taken=true;
            }else if(entry.moved&&s.nestedInteractionKind!==2)taken=true;
        }
    }
    function drag(p,ray,tip){
        const d=p.scroll,c=d.c;
        if(!ready(c)||d.direct&&!tip){end(p,true);return}
        if(d.chain)return panelDrag(p,ray,tip);
        const pos=point(c,ray,d.direct?tip:null);if(!pos)return;
        const t=at(c.content);
        for(let i=0;i<2;i++){
            if(!c[fields[i]])continue;
            const k=keys[i],b=bounds(c,i);
            let x=d.content[k]+pos[k]-d.start[k];
            if(c.movementType!==0){
                const edge=clamp(x,b.low,b.high),extra=x-edge;
                x=edge;
                if(c.movementType===1&&extra&&b.size>0){
                    const overshoot=Math.abs(extra)*.55;
                    x+=Math.sign(extra)*b.size*overshoot/(b.size+overshoot);
                }
            }
            t.p[k]=x;
        }
        d.moved=true;
    }
    function wheel(c,delta){
        if(!ready(c))return;
        let x=delta.x,y=-delta.y;
        if(c.vertical&&!c.horizontal&&Math.abs(x)>Math.abs(y))y=x;
        if(c.horizontal&&!c.vertical&&Math.abs(y)>Math.abs(x))x=y;
        const t=at(c.content);
        for(let i=0;i<2;i++){
            if(!c[fields[i]])continue;
            const k=keys[i],b=bounds(c,i);
            const next=t.p[k]+(i?y:x)*(c.scrollSensitivity??1);
            t.p[k]=c.movementType===2?clamp(next,b.low,b.high):next;
        }
    }
    function end(p,canceled){
        if(!p.scroll)return;
        const c=p.scroll.c;
        if(p.scroll.chain)for(const item of p.scroll.chain){
            const view=item.c;
            if(view.pointer!==p)continue;
            if(canceled||!item.moved)stop(view);
            view.pointer=null;
        }
        if(canceled||!p.scroll.moved)stop(c);
        c.pointer=null;p.scroll=null;
    }
    function link(c,i,bar){
        const old=at(c.bars[i])?.control;
        if(old&&old.scroll===c)old.scroll=null;
        c.bars[i]=bar?.$node?.id||0;
        if(bar){bar.scroll=c;bar.axis=i}
        c.sizes=null;
    }
    // AutoHideAndExpandViewport first measures with both bars removed.
    // A vertical bar can force wrapping and a horizontal bar can in turn
    // make a formerly fitting row exceed the viewport height.
    function fit(c){
        if(!S.layout||!ready(c))return;
        const view=at(c.viewport),t=at(c.content),p=c.$node;
        const horizontal=at(c.bars[0]),vertical=at(c.bars[1]);
        const size=(bar,i)=>bar?.rect?.[i+2]||0;
        const over=i=>size(t,i)>size(view,i)+.01;
        const direct=view.parent===p.id&&(!horizontal||horizontal.parent===p.id)&&(!vertical||vertical.parent===p.id);
        const expandX=direct&&horizontal&&c.visibility[0]===2;
        const expandY=direct&&vertical&&c.visibility[1]===2;
        const sizes=()=>[size(p,0),size(p,1),size(t,0),size(t,1),size(view,0),size(view,1),
            size(vertical,0),size(horizontal,1),t.ui.size.x,t.ui.size.y,view.ui.size.x,view.ui.size.y];
        if(expandX||expandY){
            if(!c.sizes||!sizes().every((x,i)=>x===c.sizes[i])){
                const width=size(vertical,0)+c.spacing[1],height=size(horizontal,1)+c.spacing[0];
                S.layout.disown(c);
                const stretch=(n,i,by)=>{S.layout.own(c,n);S.layout.anchors(n,i,0,1,-by,0)};
                stretch(view,0,0);stretch(view,1,0);
                S.layout.rebuild(t);
                let down=expandY&&over(1);
                if(down){stretch(view,0,width);S.layout.rebuild(t)}
                if(expandX&&over(0)){
                    stretch(view,1,height);
                    if(!down&&height>0&&expandY&&over(1))stretch(view,0,width);
                }
                if(expandY&&horizontal)stretch(horizontal,0,over(1)?width:0);
                if(expandX&&vertical)stretch(vertical,1,over(0)?height:0);
                c.sizes=sizes();
            }
        }else c.sizes=null;
        for(let i=0;i<2;i++){
            const bar=i?vertical:horizontal;
            if(!bar||bar===p||bar===view||bar===t)continue;
            const show=c.visibility[i]===0?!!c[fields[i]]:over(i);
            if(bar.active!==show)S.enable(bar,show);
        }
    }
    function layout(){
        for(const c of items){
            if(!ready(c)){
                if(c.pointer)end(c.pointer,true);
                stop(c);continue;
            }
            fit(c);
            const dt=c.processed===S.time.frameCount?0:S.time.unscaledDeltaTime;
            c.processed=S.time.frameCount;
            const t=at(c.content);
            if(c.$node.element?.scrolling){
                if(!c.pointer)S.toolkit.scrollers.glide(c,dt,bounds);
                c.previous=copy(t.p);
                sync(c,true);
                continue;
            }
            for(let i=0;i<2;i++){
                const k=keys[i];
                if(!c[fields[i]]){c.velocity[k]=0;continue}
                const b=bounds(c,i),x=t.p[k],edge=clamp(x,b.low,b.high);
                if(c.pointer){
                    if(dt&&c.inertia&&c.pointer.scroll.moved&&c.previous)
                        c.velocity[k]+=( (x-c.previous[k])/dt-c.velocity[k] )*clamp(dt*10);
                    continue;
                }
                if(!dt)continue;
                if(c.movementType===1&&x!==edge){
                    // Critically damped return to the nearest viewport edge.
                    const w=2/Math.max(.0001,c.elasticity),delta=x-edge;
                    const step=(c.velocity[k]+delta*w)*dt,decay=Math.exp(-w*dt);
                    const remaining=(delta+step)*decay;
                    c.velocity[k]=(c.velocity[k]-w*step)*decay;
                    if(delta*remaining<0||Math.abs(remaining)<.01){t.p[k]=edge;c.velocity[k]=0}
                    else t.p[k]=edge+remaining;
                }else{
                    const speed=c.inertia?c.velocity[k]*Math.pow(clamp(c.decelerationRate),dt):0;
                    c.velocity[k]=Math.abs(speed)<1?0:speed;
                    const next=x+c.velocity[k]*dt;
                    t.p[k]=c.movementType===2?clamp(next,b.low,b.high):next;
                    if(t.p[k]!==next)c.velocity[k]=0;
                }
            }
            c.previous=copy(t.p);
            sync(c,true);
        }
    }
    function dispose(c){
        if(c.pointer)end(c.pointer,true);
        for(const id of c.bars){
            const bar=at(id)?.control;
            if(bar&&bar.scroll===c)bar.scroll=null;
        }
        const i=items.indexOf(c);if(i>=0)items.splice(i,1);
    }
    function call(c,name,a){
        switch(name){
            case 'Rebuild':
                if(a===0)c.sizes=null;
                if(a===2&&ready(c)){
                    sync(c,false);
                    c.previous=copy(at(c.content).p);
                }
                return;
            case 'LayoutComplete':case 'GraphicUpdateComplete':return;
            case 'StopMovement':return stop(c);
            case 'get_layoutPriority':case 'get_minWidth':case 'get_minHeight':case 'get_preferredWidth':
            case 'get_preferredHeight':case 'get_flexibleWidth':case 'get_flexibleHeight':return -1;
            case 'CalculateLayoutInputVertical':case 'CalculateLayoutInputHorizontal':return;
            case 'SetLayoutVertical':case 'SetLayoutHorizontal':c.sizes=null;return fit(c);
            case 'set_viewport':case 'set_content':{
                if(c.pointer)end(c.pointer,true);
                const key=name.slice(4);
                if(key==='viewport')c.explicitViewport=a?.$node?.id||0;
                c[key]=a?.$node?.id||(key==='viewport'?c.$node.id:0);
                c.sizes=null;c.prev=null;return;
            }
            case 'set_horizontalScrollbar':return link(c,0,a);
            case 'set_verticalScrollbar':return link(c,1,a);
            case 'get_onValueChanged':return {signals:c.events,key:'onValueChanged'};
            case 'get_normalizedPosition':return at(c.content)?position(c):v2();
            case 'set_normalizedPosition':setAxis(c,0,a.x);return setAxis(c,1,a.y);
            case 'get_horizontalNormalizedPosition':return at(c.content)?norm(c,0):0;
            case 'get_verticalNormalizedPosition':return at(c.content)?norm(c,1):0;
            case 'set_horizontalNormalizedPosition':return setAxis(c,0,a);
            case 'set_verticalNormalizedPosition':return setAxis(c,1,a);
            case 'get_content':return S.component(at(c.content),'RectTransform');
            case 'get_viewport':return S.component(at(c.explicitViewport),'RectTransform');
            case 'get_verticalScrollbar':return at(c.bars[1])?.control||null;
            case 'get_horizontalScrollbar':return at(c.bars[0])?.control||null;
            case 'get_velocity':return copy(c.velocity);
            case 'set_velocity':c.velocity=copy(a);return;
            case 'IsActive':return +ready(c);
        }
        const key=name.slice(4);
        if(key.endsWith('ScrollbarSpacing')||key.endsWith('ScrollbarVisibility')){
            const axis=+key.startsWith('vertical'),config=key.endsWith('Spacing')?c.spacing:c.visibility;
            if(name.startsWith('get_'))return config[axis];
            config[axis]=a;c.sizes=null;return;
        }
        if(['horizontal','vertical','inertia','elasticity','decelerationRate','movementType','scrollSensitivity'].includes(key)){
            if(name.startsWith('get_'))return +c[key];
            c[key]=a;return;
        }
        throw Error('Unsupported ScrollRect API '+name);
    }
    return {attach,hydrate,ready,call,begin,contact,drag,wheel,end,layout,dispose,setAxis,panelThreshold};
}
