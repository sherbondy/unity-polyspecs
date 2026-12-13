// World-space uGUI subset. Use Unity's captured RectTransforms and operate
// controls in local space. A pointer captures its press until release or loss.
function polyUI(M,S){
    const {v,v2,vec,copy,color,dot,rotate,inv,sub,add,scale,clamp,div}=M;
    const graphics=new Set(),rayTargets=new Set(),controls=[],interactors=[],slots=[{},{},{}];
    function visibility(n,on){
        if(n.ui.ray===undefined)return;
        if(on)graphics.add(n);else graphics.delete(n);
        if(on&&n.ui.ray)rayTargets.add(n);else rayTargets.delete(n);
    }
    function target(n,on){
        if(!n?.ui||n.ui.ray===!!on)return;
        n.ui.ray=!!on;
        if(on&&S.active(n))rayTargets.add(n);else rayTargets.delete(n);
    }
    let menu=null,order=0,lastRay=null;
    const at=id=>S.map[id];
    const text=S.doc.keyboard&&typeof polyTextInput!=='undefined'?polyTextInput(S,usable):null;
    const navigation=typeof polyNavigation==='function'?polyNavigation(M,S,controls,slots,usable,text):null;
    const scrolling=S.doc.scroll&&typeof polyScroll!=='undefined'?polyScroll(M,S,local,project,set,update):null;
    const clipping=S.doc.clip&&typeof polyClipping!=='undefined'?polyClipping(M,S,local):null;
    function image(n,initial=false){
        const u=n.ui,p=n.parts?.[0];
        if(!p||initial&&u.swapQuad!==undefined)return;
        if(u.swapQuad!==undefined)p.mesh=u.swapQuad;
        const sprite=S.visual.sprites[u.overrideSprite??u.sprite];
        p.texture=sprite?.texture||null;
        p.uv=sprite?.uv||null;
        p.transparent=true;
    }
    const tints=['normalColor','highlightedColor','pressedColor','disabledColor','selectedColor'];
    function colorBlock(c){
        const k=c?.config.multiplier??1;
        const cfg=c?.config;
        const block={$struct:true,$type:'UI.ColorBlock',colorMultiplier:k,fadeDuration:cfg?.fade??.1};
        const defaults=[1,.96,.78,.78,.96];
        tints.forEach((key,i)=>{
            const d=defaults[i],t=cfg?.colors?.[i];
            block[key]=t?color(...t.map(x=>x/(k||1))):color(d,d,d,i===3?.5:1);
        });
        return block;
    }
    function attach(n,raw){
        if(raw.interactor&&!raw.interactor.socket)interactors.push(n.pointer);
        if(navigation)navigation.attach(n,raw);
        if(!raw.ui)return;
        const u=n.ui=Object.assign({},raw.ui);
        n.rect=(raw.rect||[0,0,0,0]).slice();
        u.base=raw.ui.base||raw.rect;u.original=raw.rect;
        u.size=vec(u.size||[n.rect[2],n.rect[3]]);u.anchor=vec(u.anchor||[0,0]);
        u.pivot=vec(u.pivot||[.5,.5]);u.offset=sub(n.p,u.anchor);
        if(S.layout)S.layout.attach(n);
        u.order=++order;
        if(u.scroll&&scrolling)scrolling.attach(n,u.scroll);
        if(u.mask&&clipping)clipping.attach(n,u);
        if(u.canvas)S.attach(n,'Canvas').$enabled=u.enabled!==false;
        if(u.group){
            u.group=Object.assign({},u.group);
            S.attach(n,'CanvasGroup').$enabled=u.group.enabled!==false;
        }
        if(u.allowOff!==undefined)S.attach(n,'UI.ToggleGroup');
        if((u.ray!==undefined||u.renderer)&&!n.components.CanvasRenderer)S.attach(n,'CanvasRenderer');
        if(u.ray!==undefined){
            if(n.components[n.kind])n.components[n.kind].$enabled=n.visible;
        }
        if(u.sprite!==undefined)image(n,true);
        if(u.control){
            const d=u.control,c=n.control=S.attach(n,d.type);
            c.config={...d};c.$enabled=d.enabled!==false;c.interactable=d.interactable!==false;
            c.value=d.value;c.min=d.min;c.max=d.max;c.whole=d.whole;c.direction=d.direction||0;
            c.size=d.size||0;c.events=Object.create(null);c.options=d.options||null;
            c.onValueChanged={signals:c.events,key:'onValueChanged'};
            controls.push(c);
        }
    }
    function listeners(c,remap){
        for(const key of Object.keys(c.config.events||{})){
            c.events[key]=S.listeners(c.config.events[key],remap);
        }
    }
    function hydrate(n,remap){
        const map=id=>remap&&remap[id]||id;
        if(n.ui?.eventCamera)n.ui.eventCamera=map(n.ui.eventCamera);
        if(navigation)navigation.hydrate(n,map);
        if(n.scroll){listeners(n.scroll,remap);scrolling.hydrate(n.scroll,map)}
        const c=n.control;if(!c)return;
        for(const key of ['target','track','group','handle','fill','graphic','caption'])c[key]=map(c.config[key]);
        listeners(c,remap);
        if(c.config.derived)c.derived=S.component(n,c.config.derived);
        if(text&&c.config.edit)text.setup(c,map);
        update(c);
    }
    function parentControl(n){
        while(n){
            if(n.control)return n.control;
            // EventTrigger implements all pointer interfaces, even when
            // a particular event has no configured listeners.
            if(n.triggers?.some(c=>c.$enabled))return null;
            n=at(n.parent);
        }
        return null;
    }
    function allowed(n,key){
        let ignore=false;
        for(let p=n;p;p=at(p.parent)){
            if(!p.ui)continue;
            if(p.ui.canvas&&!p.components.Canvas.$enabled)return false;
            const group=p.ui.group;
            if(!ignore&&group&&p.components.CanvasGroup.$enabled){
                if(!group[key])return false;
                if(group.ignore)ignore=true;
            }
        }
        return true;
    }
    function usable(c){return !!(c&&c.$enabled&&c.interactable&&S.active(c.$node)&&allowed(c.$node,'interact'))}
    function slider(c){return c.$type==='UI.Slider'||c.$type==='UI.Scrollbar'}
    function normalized(c){return c.max>c.min?clamp((c.value-c.min)/(c.max-c.min)):0}
    function resize(n,axis,amount){
        const u=n.ui;
        n.rect[axis==='x'?2:3]=amount;
        n.rect[axis==='x'?0:1]=-u.pivot[axis]*amount;
    }
    function update(c){
        if(c.$type==='UI.Toggle'){
            const check=at(c.graphic);
            if(check&&check.ui)check.ui.checked=!!c.value;
        }else if(slider(c)){
            const vertical=c.direction>=2,k=vertical?'y':'x',axis=vertical?1:0,reverse=(c.direction&1)!==0;
            const t=normalized(c),amount=reverse?1-t:t;
            const handle=at(c.handle),fill=at(c.fill),track=at(c.track)||c.$node;
            if(!track.rect)return;
            if(handle&&handle.ui){
                const r=track.rect;
                if(c.$type==='UI.Scrollbar')resize(handle,k,r[axis+2]*c.size);
                const ratio=c.size*.5+amount*(1-c.size);
                handle.p[k]=r[axis]+r[axis+2]*ratio;
            }
            if(fill&&fill.ui){
                if(fill.ui.fillMethod!==undefined)fill.ui.fill=t;
                else{
                    const r=at(fill.parent)?.rect||track.rect,span=r[axis+2]*t;
                    resize(fill,k,span);
                    fill.p[k]=r[axis]+(reverse?r[axis+2]-span:0)+fill.ui.pivot[k]*span;
                }
            }
        }else if(c.options){
            const label=at(c.caption);
            if(label&&label.label)label.label.text=c.options[c.value]||'';
        }
    }
    function set(c,value,notify=true,fromScroll=false){
        const old=c.value;
        if(c.$type==='UI.Toggle'){
            value=+!!value;
            if(c.group){
                const peers=controls.filter(t=>t!==c&&t.group===c.group&&t.$type==='UI.Toggle'&&S.active(t.$node));
                if(!value&&!at(c.group)?.ui?.allowOff&&!peers.some(p=>p.value))return;
                if(value)for(const peer of peers)if(peer.value){
                    peer.value=0;update(peer);if(notify)S.signal(peer,'onValueChanged',[0]);
                }
            }
        }else if(slider(c)){
            value=clamp(value,c.min,c.max);
            if(c.whole)value=M.scalar('Round',[value]);
            if(c.config.steps>1)value=Math.round(value*(c.config.steps-1))/(c.config.steps-1);
        }else if(c.options)value=clamp(Math.floor(value),0,Math.max(0,c.options.length-1));
        if(old===value)return;
        c.value=value;update(c);
        if(c.scroll&&!fromScroll&&notify)scrolling.setAxis(c.scroll,c.axis,value);
        if(notify)S.signal(c,'onValueChanged',[value]);
    }
    function hide(){
        if(!menu)return;
        const old=menu;menu=null;
        for(const n of old.rows)S.dispose(n);
    }
    function show(c){
        if(!usable(c)||!c.options.length)return;
        hide();
        const n=c.$node,r=n.rect,h=r[3],base=c.config.panel;
        menu={owner:c,rows:[]};
        for(let i=0;i<c.options.length;i++){
            const item=S.makeNode({name:'Option '+i,parent:n.id,layer:n.layer,p:[0,-h*(i+1),-.02],kind:'UI.Image',
                order:25000+i*2,rect:r.slice(),ui:{ray:true,base:n.ui.toolkit?[-.5,-.5,1,1]:undefined,control:{type:'UI.Option'}},
                parts:[{mesh:base,transparent:true,color:i===c.value?[.08,.35,.43,1]:[.1,.14,.2,1]}],
                label:{text:c.options[i],size:Math.abs(h)*.41,color:[1,1,1,1]}});
            hydrate(item);
            item.control.owner=c;item.control.index=i;menu.rows.push(item);
        }
    }
    function click(c){
        if(!usable(c))return;
        if(c.edit){
            if(navigation)navigation.select(c);
            else text.open(c);
        }
        else if(c.$type==='UI.Button'){
            // A derived OnPointerClick has already run via EventSystem. Its
            // base call controls if and when the ordinary onClick fires.
            if(S.doc.types?.[c.config.derived]?.OnPointerClick==null)S.signal(c,'onClick');
        }
        else if(c.$type==='UI.Toggle')set(c,!c.value);
        else if(c.options){if(menu&&menu.owner===c)hide();else show(c)}
        else if(c.owner){const owner=c.owner;hide();set(owner,c.index)}
    }
    // Build a dual basis from the actual surface. Inverting TRS from
    // lossyScale loses shear, and localScale.z may be zero on a valid UI quad.
    // Keep this snapshot only while all local and ancestor transforms match.
    function hitPlane(n,w){
        const cached=n.hitPlane;
        if(cached&&cached.world===w)return cached;
        let normal=rotate(w.q,v(0,0,1)),x,y;
        if(w.nonuniform){
            const a=S.project(n,v(1,0,0),false,true),b=S.project(n,v(0,1,0),false,true);
            const area=M.cross(a,b),squared=dot(area,area);
            if(!(squared>0))return n.hitPlane={world:w,empty:true};
            x=scale(M.cross(b,area),1/squared);
            y=scale(M.cross(area,a),1/squared);
            normal=scale(area,(dot(area,normal)<0?-1:1)/Math.sqrt(squared));
        }else{
            if(!w.s.x)return n.hitPlane={world:w,empty:true};
            x=rotate(w.q,v(1/w.s.x,0,0));y=rotate(w.q,v(0,1/w.s.y,0));
        }
        return n.hitPlane={world:w,normal,x,y};
    }
    function local(n,point){
        const w=S.world(n),plane=hitPlane(n,w);
        if(plane.empty)return v(Infinity,Infinity,0);
        const p=sub(point,w.p);
        return v(dot(p,plane.x),dot(p,plane.y),dot(p,plane.normal));
    }
    function project(n,ray,tip){
        const w=S.world(n),plane=hitPlane(n,w);
        if(plane.empty)return null;
        const normal=plane.normal;
        if(tip){
            const d=dot(normal,sub(w.p,tip));
            return {point:add(tip,scale(normal,d)),depth:Math.abs(d),signed:d,normal};
        }
        const denominator=dot(ray.direction,normal);
        if(denominator<=.00001)return null;
        const d=dot(normal,sub(w.p,ray.origin))/denominator;
        return d<0?null:{point:add(ray.origin,scale(ray.direction,d)),depth:d};
    }
    const panelOf=n=>(n.element||n.control?.owner?.$node.element)?.panel?.document;
    function trackedCanvas(n){
        const panel=panelOf(n);
        if(panel?.space&&S.doc.xr?.toolkit!==false&&panel.$node.target)return true;
        for(let t=n;t;t=at(t.parent)){
            if(t.ui&&t.ui.canvas){
                if(t.ui.screen)return false;
                if(t.raw.trackedRaycaster!==undefined)return t.raw.trackedRaycaster;
                if(t.raw.spatialCanvas)return true;
            }
        }
        return false;
    }
    function hit(ray,tip,range,mask,trackedOnly=false){
        return S.readSpace(()=>intersect(ray,tip,range,mask,trackedOnly));
    }
    function intersect(ray,tip,range,mask,trackedOnly){
        let best=null;
        const origin=tip||ray.origin,direction=ray?.direction;
        for(const n of rayTargets){
            if(!n.ui.ray||!n.visible||n.ui.cull||!(mask&(1<<n.layer)))continue;
            const w=S.world(n),plane=hitPlane(n,w);
            if(plane.empty)continue;
            const k=plane.normal;
            const denominator=tip?1:direction.x*k.x+direction.y*k.y+direction.z*k.z;
            if(denominator<=.00001)continue;
            const ox=origin.x-w.p.x,oy=origin.y-w.p.y,oz=origin.z-w.p.z;
            const d=-(ox*k.x+oy*k.y+oz*k.z)/denominator;
            if(!tip&&d<0)continue;
            const depth=tip?Math.abs(d):d;
            if(!Number.isFinite(depth)||depth>range+.00001||best&&depth>best.depth+.00001)continue;
            const axis=tip?k:direction;
            const px=ox+d*axis.x,py=oy+d*axis.y,pz=oz+d*axis.z;
            const r=n.rect,pad=n.ui.hitPadding;
            // Boundaries are inclusive. Allow only roundoff in local units.
            const x=plane.x,lx=x.x*px+x.y*py+x.z*pz,ex=1e-9*(1+Math.abs(r[2]));
            if(lx<r[0]+(pad?pad[0]:0)-ex||lx>r[0]+r[2]-(pad?pad[2]:0)+ex)continue;
            const y=plane.y,ly=y.x*px+y.y*py+y.z*pz,ey=1e-9*(1+Math.abs(r[3]));
            if(ly<r[1]+(pad?pad[1]:0)-ey||ly>r[1]+r[3]-(pad?pad[3]:0)+ey)continue;
            // Most graphics miss. Canvas groups, event ownership and nested
            // mask checks only affect a point inside the padded rectangle.
            if(!allowed(n,'blocks')||trackedOnly&&!trackedCanvas(n))continue;
            const filter=panelOf(n)?.space&&S.doc.panelInput;
            if(filter&&(!filter.enabled||!(filter.layers&(1<<n.layer))||depth>filter.range))continue;
            const point=v(w.p.x+px,w.p.y+py,w.p.z+pz);
            if(clipping&&!clipping.contains(n,point))continue;
            if(menu&&n.control?.owner!==menu.owner&&parentControl(n)!==menu.owner)continue;
            if(!best||depth<best.depth-.00001||Math.abs(depth-best.depth)<.00001&&n.ui.order>best.n.ui.order)
                best={n,depth,point,signed:tip?d:undefined,normal:tip?copy(k):undefined,control:parentControl(n)};
        }
        return best;
    }
    function drag(c,ray,tip){
        const track=at(c.track)||c.$node;
        const pos=project(track,ray,tip);if(!pos)return;
        const p=local(track,pos.point),axis=c.direction>=2?1:0,r=track.rect;
        let t=clamp(((axis?p.y:p.x)-r[axis])/Math.max(.00001,r[axis+2]));
        if(c.size)t=clamp((t-c.size*.5)/Math.max(.00001,1-c.size));
        if(c.direction&1)t=1-t;
        set(c,c.min+t*(c.max-c.min));
    }
    const gameObject=n=>S.component(n,'GameObject');
    // Enter/exit bubble through the ancestor chain. Down/up and drag are
    // captured by the nearest receiver, including non-Selectable graphics.
    function path(n){
        const list=[];
        for(let t=n;t;t=at(t.parent))list.push(t);
        return list;
    }
    function handler(nodes,name,control=false){
        return nodes.find(n=>control&&n.control||n.triggers?.some(c=>c.$enabled)||n.scripts.some(s=>s.$enabled&&S.doc.types?.[s.$type]?.[name]!==undefined))||null;
    }
    function route(n,name,data){if(n&&!n.dead)S.hook(n,name,[data])}
    function hoverPath(p,next){
        const old=p.path||[],data=p.data;
        if(old[0]===next[0])return;
        for(const n of old)if(!next.includes(n))route(n,'OnPointerExit',data);
        data.pointerEnter=gameObject(next[0]);
        for(const n of next)if(!old.includes(n))route(n,'OnPointerEnter',data);
        p.path=next;
    }
    function clearPress(p,canceled){
        const data=p.data;
        if(!data)return;
        if(canceled)data.eligibleForClick=0;
        if(p.scroll)scrolling.end(p,canceled);
        const press=p.press,drag=p.drag;
        p.press=p.drag=null;
        route(press,'OnPointerUp',data);
        if(data.dragging){
            if(!canceled)route(handler(p.path||[],'OnDrop'),'OnDrop',data);
            route(drag,'OnEndDrag',data);
        }
        data.pointerPress=data.rawPointerPress=data.pointerDrag=null;data.dragging=0;
    }
    function cancel(p){
        if(p.data){clearPress(p,true);hoverPath(p,[])}
        p.hit=p.hover=p.capture=p.prevTip=p.data=p.owner=p.armed=p.clickOwner=null;
        p.direct=p.held=p.poke=false;
    }
    function dispatchPointer(p,index,input,hit,down,up,ray,tip){
        const data=p.data||(p.data={$type:'EventSystems.PointerEventData',button:0,pointerId:index,
            pressPosition:v2(),scrollDelta:v2(),clickCount:0,clickTime:0,dragging:0,eligibleForClick:0,
            pointerEnter:null,pointerPress:null,pointerDrag:null,rawPointerPress:null,pointerClick:null,
            pointerPressRaycast:{gameObject:null,worldPosition:v(),worldNormal:v(),screenPosition:v2(),distance:0}});
        const next=path(hit?.n),cam=at(S.doc.camera),space=S.canvasSpace;
        const plane=hit?.n||p.drag;
        const point=hit?.point||space&&p.drag&&(ray||tip)&&project(p.drag,ray,tip)?.point;
        data.enterEventCamera=hit&&space?space.eventCamera(hit.n):null;
        const projected=point&&space?space.pointer(plane,point,hit?data.enterEventCamera:data.pressEventCamera):
            hit&&cam?S.call('Camera','WorldToScreenPoint',S.component(cam,'Camera'),[hit.point]):null;
        const xy=projected?v2(projected.x,projected.y):input.Viewport?
            v2(input.Viewport.x*S.call('Screen','get_width',null,[]),input.Viewport.y*S.call('Screen','get_height',null,[])):data.position||v2();
        data.delta=data.position?v2(xy.x-data.position.x,xy.y-data.position.y):v2();
        data.position=xy;data.used=0;
        data.pointerCurrentRaycast={gameObject:gameObject(hit?.n),worldPosition:hit?.point||v(),
            worldNormal:hit?rotate(S.world(hit.n).q,v(0,0,-1)):v(),distance:hit?.depth||0,screenPosition:xy};
        const scroll=p.owner?.uiScrollInput&&S.readers?S.readers.read(p.owner.uiScrollInput,'ReadValue'):null;
        const speed=S.doc.xr?.trackedScrollDeltaMultiplier??5;
        data.scrollDelta=scroll?v2(scroll.x*speed,scroll.y*speed):v2();
        hoverPath(p,next);
        if(data.scrollDelta.x||data.scrollDelta.y){
            const first=next.find(n=>scrolling?.ready(n.scroll)||handler([n],'OnScroll'));
            if(first){
                route(first,'OnScroll',data);
                if(first.scroll)scrolling.wheel(first.scroll,data.scrollDelta);
            }
        }
        if(down){
            const clickTarget=handler(next,'OnPointerClick',true);
            p.press=handler(next,'OnPointerDown',true)||clickTarget;
            p.clickOwner=clickTarget;p.drag=handler(next,'OnDrag');
            if(scrolling&&!(p.capture&&slider(p.capture))){
                const viewport=next.find(n=>n.scroll&&scrolling.ready(n.scroll));
                if(viewport&&(!p.drag||next.indexOf(viewport)<=next.indexOf(p.drag))){
                    scrolling.begin(p,viewport.scroll,ray,tip);
                    if(p.scroll)p.drag=viewport;
                }
            }
            data.clickCount=p.last===p.press&&S.time.unscaledTime-data.clickTime<.3?data.clickCount+1:1;
            p.last=p.press;data.clickTime=S.time.unscaledTime;
            data.pressPosition=xy;data.pointerPressRaycast=data.pointerCurrentRaycast;
            data.pressEventCamera=data.enterEventCamera;
            data.pointerPress=gameObject(p.press);data.pointerClick=gameObject(clickTarget);
            data.rawPointerPress=gameObject(next[0]);data.pointerDrag=gameObject(p.drag);
            data.useDragThreshold=1;data.dragging=0;data.eligibleForClick=1;
            if(navigation)navigation.press(next,data);
            route(p.press,'OnPointerDown',data);
            route(p.drag,'OnInitializePotentialDrag',data);
        }
        if(p.scroll&&p.scroll.c.$node!==p.drag)scrolling.end(p,true);
        if(p.drag&&!down&&(data.delta.x||data.delta.y||p.scroll)){
            if(!data.dragging&&(!data.useDragThreshold||M.len(sub(data.position,data.pressPosition))>=(navigation?.threshold()??5))){
                route(p.drag,'OnBeginDrag',data);
                data.dragging=1;
                if(p.press!==p.drag){route(p.press,'OnPointerUp',data);p.press=null;data.pointerPress=null;data.eligibleForClick=0}
                if(p.scroll){data.eligibleForClick=0;p.capture=null}
            }
            if(data.dragging){
                if(p.scroll)scrolling.drag(p,ray,tip);
                route(p.drag,'OnDrag',data);
            }
        }
        if(up){
            const owner=p.clickOwner;
            clearPress(p,false);
            const clicked=data.eligibleForClick&&owner===handler(next,'OnPointerClick',true);
            if(clicked)route(owner,'OnPointerClick',data);
            else p.capture=null;
            p.clickOwner=null;data.eligibleForClick=0;data.pointerClick=null;
        }
    }
    function sample(index,input){
        const p=slots[index];
        if(!input||!input.Tracked||input.Canceled){cancel(p);return}
        const pair=interactors.filter(x=>x&&x.config.source===index);
        const candidates=S.rig?S.rig.uiOrder(pair):pair;
        const active=candidates.filter(x=>S.active(x.$node)&&x.$enabled&&x.config.ui!==false&&
            (!x.config.nearFar||S.rig?.far(x)));
        if(candidates.length&&(!active.length||S.doc.xr?.uiInput===false||candidates.some(x=>x.selected&&!x.panelTarget&&x.config.blockUI!==false))){cancel(p);return}
        let ray=input.Ray;
        const joint=index&&S.spatial.pose(index,10);
        const tip=joint?joint.position:null;
        // A near hit wins over a ray for the same hand. The active pointer owns
        // the press until release, even if the fingertip leaves the button.
        let a=null,near=null;
        if(tip)for(const item of active){
            const cfg=item.config;
            // NearFarInteractor sends a UI ray. Only its sibling poke
            // interactor should press the canvas with a fingertip.
            if(cfg.nearFar||cfg.mode===2||(p.capture||p.scroll)&&p.owner!==item)continue;
            const h=hit(ray,tip,cfg.nativePoke?cfg.depth:cfg.radius??.035,cfg.mask??-5,!!cfg.nativePoke);
            if(h&&(!near||h.depth<near.depth)){a=item;near=h}
        }
        if(!candidates.length&&tip)near=hit(ray,tip,.035,-5);
        if(!a)a=(p.capture||p.scroll)&&active.includes(p.owner)?p.owner:active.find(x=>x.config.mode===0||x.config.mode===2)||active[0];
        if(a!==p.owner&&p.owner)cancel(p);
        p.owner=a;
        if(a&&S.rig&&(a.rayOrigin||a.assisted))ray=S.rig.slotFor(a)?.Ray||ray;
        const cfg=a?a.config:{},mask=cfg.mask??-5;
        let candidate=near||null;
        if(!near&&cfg.mode!==1&&cfg.mode!==3){
            const curve=cfg.lineType&&S.rig?S.rig.paths.path(a,ray):null;
            const boxes=curve?S.physics.all():null;
            const chords=curve?curve.segments:[{...ray,length:cfg.distance||12,index:1,start:0}];
            for(const chord of chords){
                if(chord.length<1e-7)continue;
                candidate=hit(chord,null,chord.length,mask);
                if(!candidate&&!curve)break;
                // Test each chord in order. A nearer wall blocks every later
                // segment. A UIDocument can own its own focus collider.
                const doc=candidate&&panelOf(candidate.n);
                const owner=doc?.space&&S.doc.xr?.toolkit!==false&&doc.$node.target?doc.$node:null;
                const span=candidate?candidate.depth-.0001:chord.length;
                const blocked=span>0&&(owner?S.physics.cast(chord,span,mask,2,false,-Infinity,Infinity,boxes).some(h=>h.collider.$node!==owner):
                    S.physics.raycast(chord,span,mask,2,boxes));
                if(blocked){candidate=null;break}
                if(candidate){
                    ray=chord;candidate.endpoint=chord.index;candidate.travel=chord.start+candidate.depth;
                    break;
                }
            }
        }
        const target=candidate&&candidate.control;
        let poke=!!(near&&(cfg.poke!==false||cfg.mode===3)&&near.depth<=(cfg.pokeRadius??.008)*(p.poke?1.45:1));
        if(cfg.nativePoke){
            // XRI's tracked raycaster uses a forward approach followed by
            // crossing 2.5 percent of the poke depth from the graphic plane.
            // A slider thumb moves under the finger during the drag. Track the
            // parent control across changes to its topmost graphic.
            const surface=near&&(near.control?.$node||near.n);
            if(!near||p.armed!==surface)p.armed=null;
            if(near&&p.prevTip&&dot(near.normal,sub(tip,p.prevTip))>1e-6&&
                dot(near.normal,sub(near.point,p.prevTip))>0)p.armed=surface;
            poke=!!(near&&p.armed===surface&&near.signed<cfg.depth*.025);
            if(p.poke&&!poke)p.armed=null;
        }
        if(p.scroll?.direct&&p.poke)poke=scrolling.contact(p,tip,cfg);
        p.prevTip=tip;
        const selection=a&&a.selectGesture?a.selectGesture.recognized:a?.buttons?.ui??input.Held;
        const held=!!(cfg.select!==false&&(poke||cfg.mode!==3&&selection));
        const down=cfg.select!==false&&!p.held&&(held||!a?.selectGesture&&(a?.buttons?.down??input.Down)&&cfg.mode!==3);
        const up=(p.held||down)&&!held;
        const owner=candidate&&panelOf(candidate.n);
        if(owner?.space&&owner.$node.target&&S.doc.xr?.toolkit!==false)candidate.panelTarget=owner.$node.target;
        p.hit=candidate;p.hover=usable(target)?target:null;p.direct=!!near||input.screenDirect;
        p.held=held;p.poke=poke||!!input.screenDirect&&held;
        if(down){
            if(text&&target)text.blurExcept(target);
            if(menu&&target!==menu.owner&&target?.owner!==menu.owner)hide();
            p.capture=p.hover;
        }
        if(p.capture&&!usable(p.capture))p.capture=null;
        if((down||held)&&p.capture&&slider(p.capture))drag(p.capture,ray,near?tip:null);
        // The XRI module synthesizes an immediate up after down for eligible
        // click controls. Sliders, scrollbars and drag handlers keep capture.
        const immediate=down&&cfg.clickDown&&p.capture&&
            ['UI.Button','UI.Toggle','UI.Dropdown','UI.Option','TMPro.TMP_Dropdown','UI.InputField','TMPro.TMP_InputField'].includes(p.capture.$type);
        const release=immediate||up;
        dispatchPointer(p,index,input,candidate,down,release,ray,near||p.scroll?.direct?tip:null);
        if(release){
            const prev=p.capture;p.capture=null;
            if(prev&&p.hover===prev)click(prev);
        }
    }
    function tick(){
        if(navigation)navigation.check(true);
        if(text)text.tick();
        if(!graphics.size){for(const p of slots)if(p.hit||p.capture||p.owner)cancel(p);return}
        if(menu&&!usable(menu.owner))hide();
        if(S.spatial)for(let i=0;i<3;i++)sample(i,S.spatial.slots[i]);
        else{
            const cam=at(S.doc.camera);
            if(cam||lastRay){
                const pos=S.input.point;
                const ray=lastRay||S.call('Camera','ViewportPointToRay',S.component(cam,'Camera'),[v(pos.x,pos.y,0)]);
                sample(0,{Tracked:true,Held:S.input.held,Down:S.input.down,Ray:ray});
            }
        }
    }
    const white=[1,1,1,1],fades=new Set();
    let paintPass=0;
    // Group opacity is independent of Graphic.color and of the renderer
    // tint. Share it between siblings for one read-only canvas refresh.
    function hierarchy(n){
        if(!n)return 1;
        if(n.paintPass===paintPass)return n.paintAlpha;
        const u=n.ui,group=u?.group,enabled=group&&n.components.CanvasGroup.$enabled;
        const parent=at(n.parent);
        let opacity=hierarchy(parent);
        if(clipping)n.clipAncestor=parent?.ui?.mask?.component.$enabled?parent:parent?.clipAncestor;
        if(opacity<0||u?.canvas&&!n.components.Canvas.$enabled)opacity=-1;
        else if(enabled)opacity=group.ignore?group.alpha:group.alpha*opacity;
        n.paintPass=paintPass;
        return n.paintAlpha=opacity;
    }
    function inherited(n){
        let value=1;
        for(let p=n;p;p=at(p.parent)){
            const g=p.ui?.group;
            if(g&&p.components.CanvasGroup.$enabled){
                value*=g.alpha;
                if(g.ignore)break;
            }
        }
        return value;
    }
    function animateTint(n){
        const u=n.ui,f=u.transition;
        if(!f||n.dead||!S.active(n)){
            fades.delete(n);u.transition=null;return;
        }
        if(f.frame===S.time.frameCount)return;
        f.frame=S.time.frameCount;
        f.elapsed+=f.unscaled?S.time.unscaledDeltaTime:S.time.deltaTime;
        const t=clamp(f.elapsed/f.duration);
        if(t>=1){u.tint=f.to;u.transition=null;fades.delete(n);return}
        u.tint=f.from.map((x,i)=>x+(f.to[i]-x)*t);
    }
    function fade(n,to,duration,unscaled){
        const u=n.ui,from=u.tint||white;
        if(!(duration>0)||!S.active(n)||from.every((v,i)=>v===to[i])){
            u.tint=to;u.transition=null;fades.delete(n);return;
        }
        u.transition={from,to,duration,elapsed:0,unscaled,frame:-1};
        fades.add(n);animateTint(n);
    }
    function tintGraphic(item,tint,alpha){
        const raw=item.color,prior=item.displayColor;
        const r=raw.r*tint[0],g=raw.g*tint[1],b=raw.b*tint[2],a=raw.a*alpha;
        if(!prior||prior.r!==r||prior.g!==g||prior.b!==b||prior.a!==a)item.displayColor=color(r,g,b,a);
    }
    function display(n){
        const u=n.ui,r=n.rect,base=u.base||r,tint=u.tint||white;
        const opacity=hierarchy(n);
        let alpha=u.checked===false||u.cull?0:tint[3]*Math.max(0,opacity);
        if(n.parts){
            const dx=u.fillMethod===0&&u.fillOrigin===1?r[2]*(1-u.fill):0;
            const dy=u.fillMethod===1&&u.fillOrigin===1?r[3]*(1-u.fill):0;
            const sx=r[2]*(u.fillMethod===0?u.fill:1)/(base[2]||1),sy=r[3]*(u.fillMethod===1?u.fill:1)/(base[3]||1);
            const d=u.draw||(u.draw=[]);
            d[0]=sx;d[1]=sy;d[2]=r[0]-base[0]*sx+dx;d[3]=r[1]-base[1]*sy+dy;d[4]=alpha;
        }
        if(clipping&&!clipping.display(n)){
            alpha=0;
            if(u.draw)u.draw[4]=0;
        }
        if(n.label)tintGraphic(n.label,tint,alpha);
        if(n.parts)for(const part of n.parts)tintGraphic(part,tint,alpha);
    }
    function refresh(){
        if(S.layout)S.layout.flush();
        if(navigation)navigation.check();
        if(text)text.check();
        if(scrolling)scrolling.layout();
        for(const c of controls){
            const n=at(c.target);
            if(!n||!n.ui||!c.config.colors)continue;
            const state=!usable(c)?3:slots.some(p=>p.capture===c)?2:navigation?.selected(c)&&c.config.colors[4]?4:slots.some(p=>p.hover===c)||text&&text.focused(c)?1:0;
            if(c.colorState===state&&c.tintTarget===n)continue;
            const prior=c.colorState;
            c.colorState=state;c.tintTarget=n;
            fade(n,c.config.colors[state],prior==null?0:c.config.fade,true);
        }
        for(const n of fades)animateTint(n);
        paintPass++;
        S.readSpace(displayAll);
    }
    function displayAll(){
        for(const n of graphics)if(n.visible)display(n);
    }
    function dispose(n){
        if(navigation)navigation.dispose(n);
        if(n.scroll){
            for(const p of slots)if(p.scroll?.c===n.scroll)cancel(p);
            scrolling.dispose(n.scroll);
        }
        if(n.control){
            if(text)text.dispose(n.control);
            controls.splice(controls.indexOf(n.control),1);
            if(menu&&menu.owner===n.control)hide();
            for(const p of slots)if(p.hover===n.control||p.capture===n.control)cancel(p);
        }
        graphics.delete(n);rayTargets.delete(n);fades.delete(n);
        const i=interactors.indexOf(n.pointer);if(i!==-1)interactors.splice(i,1);
    }
    function call(type,name,x,args){
        const n=x&&x.$node,u=n&&n.ui,c=n&&n.control,a=args[0];
        if(type==='CanvasRenderer'){
            const tint=u.tint||white;
            switch(name){
                case 'get_cull':return +!!u.cull;
                case 'set_cull':u.cull=!!a;return;
                case 'GetColor':return color(tint[0],tint[1],tint[2],tint[3]);
                case 'SetColor':u.tint=args.length===4?args.slice():M.ar(a);return;
                case 'GetAlpha':return tint[3];
                case 'SetAlpha':u.tint=[tint[0],tint[1],tint[2],a];return;
                case 'GetInheritedAlpha':return inherited(n);
            }
        }
        if(type==='UI.Graphic'||type==='UI.MaskableGraphic'){
            if(name==='get_canvasRenderer')return n.components.CanvasRenderer||null;
            if(name==='GetPixelAdjustedRect')return S.canvasSpace?S.canvasSpace.pixelRect(n):{x:n.rect[0],y:n.rect[1],width:n.rect[2],height:n.rect[3]};
            if(name==='CrossFadeColor'||name==='CrossFadeAlpha'){
                const current=u.tint||white,alpha=name==='CrossFadeAlpha'||args[3];
                const rgb=name==='CrossFadeColor'&&(args.length<5||args[4]);
                if(!alpha&&!rgb)return;
                const to=rgb?M.ar(a):current.slice();
                to[3]=alpha?(name==='CrossFadeAlpha'?a:a.a):current[3];
                fade(n,to,args[1],args[2]);
                return;
            }
            if(name==='get_canvas'){
                for(let p=n;p;p=at(p.parent))if(p.ui?.canvas&&p.components.Canvas.$enabled)return p.components.Canvas;
                return null;
            }
            if(name==='get_raycastTarget')return +!!u.ray;
            if(name==='set_raycastTarget')return target(n,a);
            if(name==='get_raycastPadding')return u.hitPadding?vec(u.hitPadding):M.q(0,0,0,0);
            if(name==='set_raycastPadding'){u.hitPadding=[a.x,a.y,a.z,a.w];return}
            if(name==='get_maskable')return +(u.maskable!==false);
            if(name==='set_maskable'){u.maskable=!!a;return}
        }
        if(type==='UI.ColorBlock'){
            if(name==='get_defaultColorBlock')return colorBlock(null);
            const key=name.slice(4);
            if(name.startsWith('get_'))return copy(x[key]);
            x[key]=copy(a);return;
        }
        if(name==='get_targetGraphic'||name==='get_image')return S.component(at(c.target),name==='get_image'?'UI.Image':'UI.Graphic');
        if(name==='get_colors')return colorBlock(c);
        if(name==='set_colors'){
            c.config.fade=a.fadeDuration;c.config.multiplier=a.colorMultiplier;
            c.config.colors=tints.map(key=>M.ar(a[key]).map(v=>v*a.colorMultiplier));
            c.colorState=null;return;
        }
        if(type==='UI.Button'&&name==='OnPointerClick'){
            if(c&&usable(c)&&!a?.button)S.signal(c,'onClick');
            return;
        }
        if(type==='UI.Image'&&name.endsWith('prite')){
            const key=name.slice(4);
            if(name.startsWith('get_'))return S.visual.sprites[u[key]??u.sprite]||null;
            u[key]=a?a.index:key==='sprite'?-1:null;
            image(n);return;
        }
        if(type==='UI.ScrollRect')return scrolling.call(x,name,a);
        if(type==='UI.RectMask2D'){
            if(name==='get_padding')return vec(u.mask.padding);
            u.mask.padding=[a.x,a.y,a.z,a.w];return;
        }
        if(type==='UI.Mask'){
            if(name==='get_showMaskGraphic')return +u.mask.show;
            u.mask.show=!!a;return;
        }
        if(type==='RectTransform'){
            const r=n.rect;
            if(name==='get_rect')return {x:r[0],y:r[1],width:r[2],height:r[3]};
            if(name==='get_pivot')return copy(u.pivot);
            if(name==='get_anchoredPosition')return v2(n.p.x-u.offset.x,n.p.y-u.offset.y);
            if(name==='get_sizeDelta')return copy(u.size);
            if(name==='set_anchoredPosition'){n.p.x=u.offset.x+a.x;n.p.y=u.offset.y+a.y;return}
            if(name==='set_sizeDelta'){
                resize(n,'x',r[2]+a.x-u.size.x);resize(n,'y',r[3]+a.y-u.size.y);
                u.size=copy(a);return;
            }
        }
        if(type==='CanvasGroup'){
            const key={alpha:'alpha',blocksRaycasts:'blocks',interactable:'interact',ignoreParentGroups:'ignore'}[name.slice(4)];
            if(name.startsWith('get_'))return +u.group[key];
            u.group[key]=key==='alpha'?clamp(a):!!a;return;
        }
        if(name==='get_rectTransform')return S.component(n,'Transform');
        if(navigation&&(name==='Select'||name==='ActivateInputField'))return navigation.select(c);
        if(c&&c.edit&&(type==='UI.InputField'||type==='TMPro.TMP_InputField'||name==='Select'))return text.call(c,name,a);
        if(name==='Select'){if(text&&c)text.blurExcept(c);return}
        if(name==='get_fillAmount')return u.fill;
        if(name==='set_fillAmount'){u.fill=clamp(a);return}
        if(name==='get_onClick'||name==='get_onValueChanged')return {signals:c.events,key:name.slice(4)};
        if(name==='get_interactable')return +c.interactable;
        if(name==='set_interactable'){c.interactable=!!a;if(navigation)navigation.check();if(text)text.check();return}
        if(name==='IsInteractable')return +usable(c);
        if(name==='get_isOn'||name==='get_value')return c.value;
        if(name==='get_normalizedValue')return normalized(c);
        if(name==='set_normalizedValue')return set(c,c.min+a*(c.max-c.min));
        if(name==='set_isOn'||name==='set_value')return set(c,a);
        if(name==='SetValueWithoutNotify'||name==='SetIsOnWithoutNotify')return set(c,a,false);
        if(name==='Show')return show(c);
        if(name==='Hide')return hide();
        if(name==='RefreshShownValue')return update(c);
        const field={minValue:'min',maxValue:'max',wholeNumbers:'whole',size:'size',direction:'direction'}[name.slice(4)];
        if(field){
            if(name.startsWith('get_'))return +c[field];
            c[field]=a;set(c,c.value);update(c);return;
        }
        throw Error('Unsupported Canvas API '+type+'.'+name);
    }
    return {attach,hydrate,tick,refresh,visibility,target,call,dispose,slots,hit,navigation,reset:()=>{slots.forEach(cancel);if(text)text.reset()},close:()=>{if(text)text.reset(true)},ray:data=>{lastRay=data}};
}
