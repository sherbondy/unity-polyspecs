// UI Toolkit view scrollers share the ScrollRect content transform and the
// existing slider/button capture path. One scroll offset owns both the
// visible rows and the thumb, including during an inertial hand drag.
function polyPanelScrollers(M,S,element,draw,dirty,enabled,emit,input){
    const {v,v2,color,clamp}=M,api='UIElements.';
    const axes=['horizontal','vertical'],watched=new Set();
    function setup(e,raw){
        if(raw.virtual)return;
        if(e.kind==='Scroller'){
            const make=(kind,name)=>element({type:api+kind,name},e);
            e.bar={direction:raw.directionAxis??1,scale:.2,lowButton:make('Button','unity-low-button'),
                highButton:make('Button','unity-high-button'),slider:make('Slider','unity-slider')};
            e.low=raw.low??0;e.high=raw.high??0;e.value=raw.value??e.low;
            const {slider,lowButton,highButton}=e.bar;
            slider.pageSize=20;
            slider.raw.vertical=e.bar.direction===1;
            slider.low=e.low;slider.high=e.high;slider.value=e.value;
            slider.ownerBar=lowButton.ownerBar=highButton.ownerBar=e;
            return;
        }
        if(!e.list&&e.kind!=='ScrollView')return;
        const view=e.list?element({type:api+'ScrollView',virtual:true},e):e;
        const viewport=element({type:api+'VisualElement',name:'unity-content-viewport'},view);
        const make=directionAxis=>{
            const z=element({type:api+'Scroller',directionAxis},view);
            z.fixedInView=true;z.bar.owner=e;
            return z;
        };
        viewport.fixedInView=true;
        if(e.list){view.scrollOwner=e;view.fixedInView=true}
        e.scrolling={view,viewport,bars:[make(0),make(1)],last:[0,0],gutter:0,
            horizontalScrollerVisibility:0,verticalScrollerVisibility:0,
            horizontalPageSize:-1,verticalPageSize:-1,mouseWheelScrollSize:18,
            nestedInteractionKind:0,touchScrollDirection:0,elasticAnimationIntervalMs:16,
            scrollDecelerationRate:.135,elasticity:.1,touchScrollBehavior:2,...raw.scroll};
    }
    function controls(e){
        const result=[];
        function add(z){
            result.push(z.bar.lowButton,z.bar.slider,z.bar.highButton);
        }
        if(e.scrolling){
            const {view,viewport,bars}=e.scrolling;
            if(view!==e)result.push(view);
            result.push(viewport);
            for(const bar of bars){result.push(bar);add(bar)}
        }
        if(e.bar)add(e);
        return result;
    }
    function attach(e){
        if(!e.bar&&!e.scrolling)return;
        if(e.scrolling)watched.add(e);
        for(const z of controls(e))z.panel=e.panel;
    }
    function detach(e){
        if(!e.bar&&!e.scrolling)return;
        watched.delete(e);
        for(const z of controls(e)){
            input.detach(z);
            z.panel=z.node=z.track=z.knob=null;
        }
    }
    function construct(e,[low,high,callback,direction]){
        if(low==null)return;
        e.low=low;e.high=high;e.value=clamp(0,Math.min(low,high),Math.max(low,high));
        e.bar.direction=direction??1;
        Object.assign(e.bar.slider,{low,high,value:e.value});
        e.bar.slider.raw.vertical=e.bar.direction===1;
        e.bar.valueChanged=callback;
    }
    function offset(e){
        if(!e.scrolled&&!e.pendingScroll&&e.raw.scrollOffset)return M.vec(e.raw.scrollOffset);
        return e.pendingScroll||v2(-e.body?.p.x||0,e.body?.p.y||0);
    }
    function set(e,n,notify=true,fromView=false){
        const bar=e.bar,owner=bar.owner,prev=e.value;
        const loose=owner&&owner.scrolling.touchScrollBehavior!==2;
        e.value=loose?n:clamp(n,Math.min(e.low,e.high),Math.max(e.low,e.high));
        bar.slider.low=e.low;bar.slider.high=e.high;
        bar.slider.value=e.value;
        if(e.value===prev)return;
        if(owner&&!fromView){
            const p=offset(owner);
            owner.pendingScroll=bar.direction?v2(p.x,e.value):v2(e.value,p.y);
            if(owner.node?.scroll)owner.node.scroll.velocity=v2();
        }
        if(!fromView)dirty(e);
        if(notify){
            if(e.panel)emit(bar.slider,'Change',{previousValue:prev,newValue:e.value},true);
            if(e.panel&&bar.valueChanged)S.broadcast(bar.valueChanged,[e.value]);
        }
    }
    function page(e,speed){
        set(e,e.value+Math.sign(e.high-e.low)*speed*e.bar.slider.pageSize);
    }
    function signal(z,event,args){
        const e=z.ownerBar;
        if(!enabled(z))return;
        if(event==='onValueChanged')set(e,args[0]);
        if(event==='onClick'){
            if(!z.clickEvent?.defaultPrevented)page(e,z===e.bar.lowButton?-1:1);
            input.activate(z);
        }
    }
    function box(e,parent,x,y,w,h,z,tint){
        const n=e.node||draw(e,parent.node);
        n.rect=[-w*.5,-h*.5,w,h];
        n.p=v(x+w*.5-parent.bounds.width*.5,parent.bounds.height*.5-y-h*.5,0);
        e.local={x,y,width:w,height:h};
        e.bounds={x:x+parent.bounds.x,y:y+parent.bounds.y,width:w,height:h};
        n.order=n.ui.order=z;
        n.parts[0].color=tint;
        if(n.control)n.control.interactable=enabled(e);
        S.enable(n,true);
        return n;
    }
    function paint(e,w,h,alpha,order){
        const b=e.bar,{slider,lowButton,highButton}=b;
        const vertical=b.direction!==0,extent=vertical?h:w,thickness=vertical?w:h;
        const arrow=Math.min(thickness,extent*.22),track=Math.max(0,extent-2*arrow);
        const grip=clamp(b.scale*track,Math.min(12,track),track);
        const pageSize=b.owner?.scrolling[axes[b.direction]+'PageSize'];
        if(Number.isFinite(pageSize))slider.pageSize=pageSize<0?grip*.9:pageSize;
        slider.low=e.low;slider.high=e.high;slider.value=e.value;
        slider.raw.vertical=vertical;
        const ink=enabled(e)?alpha:alpha*.52;
        const button=(z,at,text)=>{
            const n=box(z,e,vertical?0:at,vertical?at:0,vertical?w:arrow,vertical?arrow:h,
                order+1,color(.22,.32,.41,ink));
            n.label.size=arrow*.55;n.ui.alignment=4;
            n.label.text=text;n.label.color=color(.88,.95,1,ink);
        };
        button(lowButton,0,vertical?'▲':'◀');
        button(highButton,extent-arrow,vertical?'▼':'▶');
        const n=box(slider,e,vertical?0:arrow,vertical?arrow:0,vertical?w:track,vertical?track:h,
            order+1,color(.13,.2,.28,ink));
        const c=n.control,knob=slider.knob;
        c.direction=(vertical?3:0)^(e.low>e.high?1:0);
        c.min=Math.min(e.low,e.high);c.max=Math.max(e.low,e.high);c.value=e.value;
        c.size=track>0?grip/track:1;
        c.target=c.handle=knob.id;
        S.enable(slider.track,false);
        const cross=thickness*.68,d=e.high===e.low?0:(e.value-e.low)/(e.high-e.low);
        const position=(track-grip)*(clamp(d)-.5);
        knob.rect=vertical?[-cross*.5,-grip*.5,cross,grip]:[-grip*.5,-cross*.5,grip,cross];
        knob.p=vertical?v(0,-position):v(position,0);
        knob.order=knob.ui.order=order+2;
        knob.parts[0].color=color(.56,.83,.9,ink);
    }

    // Clip the moving content to the viewport, leaving the two scrollbars
    // stationary. The mask uses the same origin as the outer view.
    function clip(e){
        const vp=e.scrolling.viewport;
        vp.node=S.makeNode({name:vp.name,parent:e.node.id,rect:[0,0,1,1],ui:{toolkit:true,mask:{enabled:true}}});
        e.node.scroll.config.viewport=vp.node.id;
        return vp.node;
    }
    function visible(s,axis,overflow){
        const mode=s[axes[axis]+'ScrollerVisibility'];
        return mode===1||mode===0&&overflow>.01;
    }
    const breadth=(w,h)=>Math.max(0,Math.min(24,w*.2,h*.2));
    function gutter(e,w,h){
        return !e.scrolling.overlays?.[1]&&visible(e.scrolling,1,e.list.bodyHeight-h)?breadth(w,h):0;
    }
    function config(e){
        const s=e.scrolling,c=e.node?.scroll;
        if(!c)return;
        c.movementType=s.touchScrollBehavior;
        c.inertia=s.scrollDecelerationRate>0;
        c.decelerationRate=s.scrollDecelerationRate;
        c.elasticity=s.elasticity;
        c.scrollSensitivity=s.mouseWheelScrollSize;
    }
    function layout(e,w,h,cw,ch,alpha,order){
        const s=e.scrolling,c=e.node.scroll,{view,viewport,bars}=s;
        config(e);
        const rail=e.editGutter!=null?Math.min(w,e.editGutter):breadth(w,h);
        const overlay=s.overlays||[],show=[];
        let width=w,height=h;
        // A visible bar can cause overflow on the perpendicular axis.
        for(let i=0;i<2;i++){
            show[1]=visible(s,1,c.vertical?ch-height:0);
            width=w-(show[1]&&!overlay[1]?rail:0);
            show[0]=visible(s,0,c.horizontal?cw-width:0);
            height=h-(show[0]&&!overlay[0]?rail:0);
        }
        if(!c.horizontal)cw=width;
        if(!c.vertical)ch=height;
        const top=e.list?.top||0,shift=(e.bounds.height-h)*.5-top;
        if(view!==e){
            view.node=e.node;view.bounds={...e.bounds,y:e.bounds.y+top,height:h};
            view.local={x:0,y:top,width:w,height:h};
        }
        viewport.local={x:0,y:0,width,height};
        viewport.bounds={...view.bounds,width,height};
        viewport.node.p=v(0,shift);
        S.enable(viewport.node,h>0);
        viewport.node.rect=[-w*.5,h*.5-height,width,height];
        e.body.rect=[-w*.5,h*.5-ch,cw,ch];
        const p=e.pendingScroll||(!e.scrolled&&e.raw.scrollOffset?M.vec(e.raw.scrollOffset):offset(e));
        e.scrolled=true;e.pendingScroll=null;
        const dx=c.horizontal?Math.max(0,cw-width):0,dy=c.vertical?Math.max(0,ch-height):0;
        e.body.p=v(c.horizontal?-(c.movementType===2?clamp(p.x,0,dx):p.x):0,
            c.vertical?(c.movementType===2?clamp(p.y,0,dy):p.y):0);
        s.last[0]=-e.body.p.x;s.last[1]=e.body.p.y;
        for(let axis=0;axis<2;axis++){
            const z=bars[axis],b=z.bar;
            z.low=0;z.high=axis?dy:dx;z.enabled=z.high>0;
            b.scale=axis?height/(ch||1):width/(cw||1);
            const hidden=h<=0||!show[axis];
            z.raw.display=+hidden;
            set(z,s.last[axis],true,true);
            if(hidden){
                if(z.node)S.enable(z.node,false);
                z.bounds=z.local={x:0,y:0,width:0,height:0};
                continue;
            }
            const layout=overlay[axis];
            const resolve=(length,span)=>length?.unit===1?length.value*span/100:length||0;
            const distance=axis?height:width,across=axis?w:h;
            const thickness=Math.max(0,resolve(layout?.breadth,across))||rail;
            const start=resolve(layout?.start,distance),end=resolve(layout?.end,distance),offset=resolve(layout?.offset,across);
            const bw=axis?thickness:Math.max(0,width-start-end);
            const bh=axis?Math.max(0,height-start-end):thickness;
            box(z,view,axis?w-bw-offset:start,axis?start:h-bh-offset,bw,bh,order,color(.1,.17,.24,alpha));
            if(shift)z.node.p.y+=shift;
            paint(z,bw,bh,alpha,order+1);
        }
    }
    function tick(){
        for(const e of watched){
            if(!e.panel?.shown||!e.body)continue;
            const last=e.scrolling.last;
            if(last[0]!==-e.body.p.x||last[1]!==e.body.p.y)dirty(e);
        }
    }
    // Unity dispatches Wheel on the ScrollView during bubbling. An
    // observer inside the view can cancel it. A clamped edge can give
    // the same event to an enclosing view, without scrolling both.
    function wheel(e,event){
        if(!e.scrolling||event.defaultPrevented||event.immediate||!enabled(e))return;
        // Reserving the primary action key leaves the other modifier
        // available to applications. Lens player profiles are non-Mac.
        const platform=S.doc.host?.platform??39;
        if(platform===0||platform===1?event.commandKey||event.modifiers&8:event.ctrlKey||event.modifiers&2)return;
        const s=e.scrolling,[h,v]=s.bars,mode=e.mode??e.raw.mode??0;
        const canY=mode!==1&&v.high>v.low,canX=mode!==0&&h.high>h.low;
        const stop=s.nestedInteractionKind===1;
        const step=s.inlineWheel?s.mouseWheelScrollSize:(s.view.scrollStep??e.scrollStep??s.mouseWheelScrollSize);
        const delta=event.delta||v2();
        let dx=delta.x;
        if(canX&&!canY&&Math.abs(delta.y)>Math.abs(dx)){
            let parent=e.parent;
            while(parent&&!((parent.mode??parent.raw.mode??0)!==1&&parent.scrolling?.bars[1].high>0))parent=parent.parent;
            if(stop||!parent)dx=delta.y;
        }
        let moved=false;
        function apply(bar,by){
            const before=bar.value;
            set(bar,before+by*step*(bar.low<bar.high?1:-1));
            moved=moved||stop||Math.abs(bar.value-before)>1e-6*Math.max(Math.abs(bar.value),Math.abs(before));
        }
        if(canY)apply(v,delta.y);
        if(canX)apply(h,dx);
        if(moved){
            event.stopped=true;
            const scroll=e.node?.scroll;
            if(scroll){scroll.panelElapsed=0;scroll.panelSpring=null}
        }
    }

    // Inertia advances in the small time steps used by ScrollView.
    // The animation interval throttles scheduling, not its travel speed.
    const baseTime=.004167;
    function travel(c,dt,ranges){
        const e=c.$node.element,s=e.scrolling,body=e.body;
        if(!body)return;
        const v=c.velocity,dpi=e.panel?.density||1;
        const spring=c.panelSpring??(c.panelSpring=v2());
        const duration=S.i64?S.i64.value(s.elasticAnimationIntervalMs):s.elasticAnimationIntervalMs;
        let elapsed=(c.panelElapsed||0)+dt;
        if(elapsed*1000+.0001<duration){c.panelElapsed=elapsed;return}
        c.panelElapsed=0;
        const drag=c.decelerationRate;
        // A geometric sum avoids iterating through a potentially very
        // long suspension. The first step also receives the decay.
        const count=Math.ceil(elapsed/baseTime);
        const ratio=Math.pow(drag,baseTime),decay=Math.pow(ratio,count);
        const scale=ratio===1?count:ratio*(1-decay)/(1-ratio);
        for(let i=0;i<2;i++){
            const k=i?'y':'x',key=i?'vertical':'horizontal';
            if(!c[key]){v[k]=spring[k]=0;continue}
            const b=ranges(c,i),p=body.p;
            if(c.inertia&&v[k]){
                const dest=p[k]+v[k]*scale*baseTime;
                p[k]=c.movementType===2?clamp(dest,b.low,b.high):dest;
                v[k]*=decay;
                if(Math.abs(v[k])<=dpi*10||p[k]!==dest||c.movementType===1&&(p[k]<b.low||p[k]>b.high))v[k]=0;
            }else v[k]=0;
            const edge=clamp(p[k],b.low,b.high);
            if(c.movementType!==1||p[k]===edge){spring[k]=0;continue}
            const omega=2/Math.max(.0001,c.elasticity),n=omega*elapsed;
            const exp=1/(1+n+.48*n*n+.235*n*n*n);
            const change=p[k]-edge,step=(spring[k]+omega*change)*elapsed;
            spring[k]=(spring[k]-omega*step)*exp;
            const next=(change+step)*exp;
            if(change*next<0||Math.abs(spring[k])<dpi){p[k]=edge;spring[k]=0}
            else p[k]=edge+next;
        }
    }
    function glide(c,dt,ranges){
        if(!dt)return;
        if(!c.velocity.x&&!c.velocity.y&&!c.panelSpring&&c.movementType!==1){c.panelElapsed=0;return}
        travel(c,dt,ranges);
    }
    function request(e,p){
        if(!e.scrolled){
            e.pendingScroll=v2(p.x,p.y);
            dirty(e);return;
        }
        const [h,v]=e.scrolling.bars;
        if(e.node?.scroll)e.node.scroll.velocity=v2();
        set(h,p.x);set(v,p.y);
    }
    function viewCall(e,name,a){
        const s=e.scrolling,k=name.slice(4);
        switch(name){
            case 'get_verticalScroller':return s.bars[1];
            case 'get_horizontalScroller':return s.bars[0];
            case 'get_contentViewport':return s.viewport;
            case 'get_scrollOffset':return M.copy(offset(e));
            case 'set_scrollOffset':return request(e,a);
            case 'get_mode':return e.mode??e.raw.mode??0;
            case 'set_mode':e.mode=a;dirty(e);return;
            case 'get_showHorizontal':return +(s.horizontalScrollerVisibility===1);
            case 'get_showVertical':return +(s.verticalScrollerVisibility===1);
            case 'set_showHorizontal':s.horizontalScrollerVisibility=a?1:0;dirty(e);return;
            case 'set_showVertical':s.verticalScrollerVisibility=a?1:0;dirty(e);return;
        }
        if(name.startsWith('get_'))return s[k];
        if(name.startsWith('set_')){
            if(k==='elasticity'||k==='scrollDecelerationRate')a=Math.max(0,a);
            if(s[k]===a)return;
            if(k==='mouseWheelScrollSize')s.inlineWheel=true;
            s[k]=a;config(e);dirty(e);
            S.panelData?.changed(e,k);
        }
    }
    function barCall(e,name,a){
        const b=e.bar;
        switch(name){
            case 'get_value':return e.value;
            case 'set_value':return set(e,a);
            case 'get_lowValue':return e.low;
            case 'get_highValue':return e.high;
            case 'set_lowValue':case 'set_highValue':
                e[name==='set_lowValue'?'low':'high']=a;set(e,e.value);dirty(e);return;
            case 'set_direction':b.direction=a;b.slider.raw.vertical=a===1;dirty(e);return;
            case 'ScrollPageUp':return page(e,-(a??1));
            case 'ScrollPageDown':return page(e,a??1);
            case 'Adjust':b.scale=clamp(a);e.enabled=a<1;dirty(e);return;
            case 'add_valueChanged':case 'remove_valueChanged':
                b.valueChanged=S.combine(b.valueChanged,a,name==='remove_valueChanged');return;
            default:return b[name.slice(4)];
        }
    }
    return {setup,attach,detach,controls,construct,signal,paint,clip,layout,gutter,tick,request,viewCall,barCall,set,wheel,glide};
}
