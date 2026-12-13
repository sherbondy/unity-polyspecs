// ScrollRect movement in the viewport's own units. 0 is left/bottom and
// 1 is right/top, independent of content anchors and pivot.
function polyScroll(M,S,local,project,set,update){
    const {v2,clamp,copy}=M,items=[],keys=['x','y'],fields=['horizontal','vertical'];
    const at=id=>S.map[id];
    function attach(n,d){
        const c=n.scroll=S.attach(n,'UI.ScrollRect');
        Object.assign(c,d);
        c.$enabled=d.enabled!==false;c.events=Object.create(null);c.config=d;
        c.velocity=v2();c.bars=[];items.push(c);
    }
    function hydrate(c,map){
        c.content=map(c.config.content);c.viewport=map(c.config.viewport)||c.$node.id;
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
    function norm(c,i){
        const {extent,high}=bounds(c,i),delta=high-at(c.content).p[keys[i]];
        return extent>.00001?delta/extent:delta>.00001?1:0;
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
    }
    function contact(p,tip,cfg){
        if(!p.scroll?.direct||!tip||!ready(p.scroll.c))return false;
        const pos=project(at(p.scroll.c.viewport),null,tip);
        return cfg.nativePoke?pos.signed<cfg.depth*.025&&pos.depth<=cfg.depth:
            pos.depth<=(cfg.pokeRadius??.008)*1.45;
    }
    function drag(p,ray,tip){
        const d=p.scroll,c=d.c;
        if(!ready(c)||d.direct&&!tip){end(p,true);return}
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
        if(canceled||!p.scroll.moved)stop(c);
        c.pointer=null;p.scroll=null;
    }
    function layout(){
        const dt=S.time.unscaledDeltaTime;
        for(const c of items){
            if(!ready(c)){
                if(c.pointer)end(c.pointer,true);
                stop(c);continue;
            }
            const t=at(c.content);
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
            case 'StopMovement':return stop(c);
            case 'get_onValueChanged':return {signals:c.events,key:'onValueChanged'};
            case 'get_normalizedPosition':return position(c);
            case 'set_normalizedPosition':setAxis(c,0,a.x);return setAxis(c,1,a.y);
            case 'get_horizontalNormalizedPosition':return norm(c,0);
            case 'get_verticalNormalizedPosition':return norm(c,1);
            case 'set_horizontalNormalizedPosition':return setAxis(c,0,a);
            case 'set_verticalNormalizedPosition':return setAxis(c,1,a);
            case 'get_content':case 'get_viewport':return S.component(at(c[name.slice(4)]),'RectTransform');
            case 'get_verticalScrollbar':return at(c.bars[1])?.control||null;
            case 'get_horizontalScrollbar':return at(c.bars[0])?.control||null;
            case 'get_velocity':return copy(c.velocity);
            case 'set_velocity':c.velocity=copy(a);return;
            case 'IsActive':return +ready(c);
        }
        const key=name.slice(4);
        if(['horizontal','vertical','inertia','elasticity','decelerationRate','movementType','scrollSensitivity'].includes(key)){
            if(name.startsWith('get_'))return +c[key];
            c[key]=a;return;
        }
        throw Error('Unsupported ScrollRect API '+name);
    }
    return {attach,hydrate,ready,call,begin,contact,drag,wheel,end,layout,dispose,setAxis};
}
