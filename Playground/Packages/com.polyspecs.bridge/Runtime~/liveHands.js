// Device-side presentation for Play to Lens. This pass may write only the
// decorative nodes described by the XR exporter. It never runs an XRI event,
// drives an interactable, changes a collider, or predicts game state.
function polyLiveHands(M,S) {
    const {v,add,sub,scale,dot,len,unit,look,rotate,color}=M;
    const pointers=[],rigs=[],targets=new Map(),map=S.map;
    for(const node of S.nodes){
        if(node.raw.livePointer)pointers.push({node,d:node.raw.livePointer,size:0,grip:null});
        if(node.raw.liveHand)rigs.push({node,d:node.raw.liveHand});
        if(node.raw.interactable){
            for(const id of node.raw.interactable.colliders||[])targets.set(id,node);
        }
    }
    if(!pointers.length&&!rigs.length)return null;
    function tint(id,ink){
        const n=map[id];
        if(n&&n.parts&&n.parts.length&&ink)n.parts[0].color=color(...ink);
    }
    function on(id,show){if(map[id])S.enable(map[id],show)}
    function pose(id,pos,rotation,size){
        const n=map[id];if(!n)return;
        S.move(n,pos);S.turn(n,rotation);n.s=size;
    }
    function uniform(w){return v(w,w,w)}
    function joint(data,index){
        if(!data||data.cancel||!(data.mask&(1<<index))||!data.joints||data.joints.length!==182)return null;
        const i=index*7;
        return v(data.joints[i],data.joints[i+1],data.joints[i+2]);
    }
    function hand(item,data,facing){
        const {node,d}=item,settings=node.liveOptions;
        const enabled=S.active(node)&&data&&!data.cancel&&(data.mask&1)&&(!settings||settings[0]);
        const lines=settings?settings[1]:d.drawBones;
        const dots=settings?settings[2]:d.drawJoints;
        const inferred=settings?settings[3]:d.drawEstimates;
        const thickness=settings?settings[4]:d.width;
        const points=[];
        for(let i=0;i<26;i++){
            const estimate=enabled&&(data.estimated&(1<<i))!==0;
            points[i]=enabled&&(inferred||!estimate)?joint(data,i):null;
            on(d.joints[i],dots&&points[i]);
            if(points[i]&&dots)tint(d.joints[i],estimate?d.estimated:d.measured);
        }
        const palm=points[0]&&points[12]?len(sub(points[12],points[0])):.09;
        const w=Math.max(.0002,palm*.032)*thickness;
        function link(id,a,b,width){
            const start=points[a],end=points[b];
            const delta=lines&&start&&end?sub(end,start):null;
            const depth=delta?len(delta):0;
            on(id,depth>=.00001);
            if(depth>=.00001)pose(id,start,look(unit(delta)),v(width,width,depth));
        }
        for(let i=0;i<26;i++){
            if(points[i]&&dots)pose(d.joints[i],points[i],facing,uniform(w*(i>0&&i%5===0?2.9:1.95)));
            if(i>0)link(d.bones[i-1],i===1||i===2||i%5===1?0:i-1,i,w);
        }
        for(let i=0;i<3;i++)link(d.bones[25+i],7+5*i,12+5*i,w*.8);
    }
    function candidate(cfg,id){
        const n=targets.get(id),x=n&&n.raw.interactable;
        return x&&x.enabled!==false&&S.active(n)&&(x.layers&cfg.layers)?x:null;
    }
    function target(item,c,ray,tip,thumb,held,boxes){
        // Keep the initial distance during a far drag. Unity independently
        // decides selection and the final pose of the game object.
        const allowFar=c.mode===0||c.mode===2,allowNear=c.mode!==2;
        const pinch=thumb&&tip?scale(add(tip,thumb),.5):tip;
        const prior=item.grip;
        const latch=item.contact;
        item.contact=null;
        function touches(id,gap){
            return c.select!==false&&(c.poke||c.mode===3)&&gap<=c.pokeRadius*(latch===id?1.45:1);
        }
        if(held&&prior&&!prior.poke){
            if(!prior.direct)return {point:add(ray.origin,scale(ray.direction,prior.distance)),direct:false};
            if(pinch)return {point:pinch,direct:true};
        }
        item.grip=null;
        const canvas=c.ui!==false&&S.ui&&S.doc.xr&&S.doc.xr.uiInput!==false?S.ui:null;
        if(allowNear&&tip){
            const panel=canvas&&canvas.hit(ray,tip,c.radius,c.mask,true);
            if(panel){
                const poke=touches(panel.n.id,panel.depth);
                if(poke)item.contact=panel.n.id;
                return {direct:true,point:panel.point,distance:panel.depth,poke};
            }
            let result=null;
            for(const box of boxes){
                if(box.d2||!(c.mask&(1<<box.n.layer)))continue;
                const x=candidate(c,box.n.id);
                if(!x||c.mode===3&&x.grab)continue;
                const gap=len(sub(tip,S.physics.closest(box,tip)));
                if(gap>c.radius||result&&gap>=result.distance)continue;
                const poke=!x.grab&&touches(box.n.id,gap);
                result={point:poke?tip:pinch,direct:true,poke,distance:gap,id:box.n.id};
            }
            if(result){
                if(result.poke)item.contact=result.id;
                if(held)item.grip=result;
                return result;
            }
        }
        if(!allowFar)return null;
        const hit=S.physics.raycast(ray,c.distance,c.mask,2,boxes);
        const panel=canvas&&canvas.hit(ray,null,c.distance,c.mask,true);
        let dist;
        if(panel&&(!hit||panel.depth<=hit.distance+.0001))dist=panel.depth;
        else if(hit&&candidate(c,hit.collider.$node.id))dist=hit.distance;
        if(dist===undefined)return null;
        const result={point:add(ray.origin,scale(ray.direction,dist)),distance:dist,direct:false};
        if(held)item.grip=result;
        return result;
    }
    function pointer(item,data,boxes,dt){
        const {node,d}=item,settings=node.liveOptions,interactor=map[d.interactor];
        const c=interactor&&interactor.raw.interactor;
        const eye=map[d.view]||map[S.doc.camera];
        function hide(){on(d.art,false);item.size=0;item.grip=null;item.contact=null}
        if(!data||data.cancel||!data.ray||!eye||!c||c.enabled===false||settings&&!settings[0]||!S.active(interactor)||!S.active(node))return hide();
        const view=S.world(eye),forward=rotate(view.q,v(0,0,1));
        const a=joint(data,10),b=joint(data,5);
        const r=data.ray,ray={origin:v(r[0],r[1],r[2]),direction:unit(v(r[3],r[4],r[5]))};
        const held=!!(data.held&&c.select!==false);
        const hit=target(item,c,ray,a,b,held,boxes);
        const direct=hit?hit.direct:c.mode===1||c.mode===3;
        const pressed=held&&c.mode!==3||hit&&hit.poke;
        let point=hit&&hit.point;
        if(!point){
            if(direct){if(!a)return hide();point=a}
            else{
                const idle=settings?settings[6]:d.depth;
                const denom=dot(ray.direction,forward);
                const depth=denom>.00001?(idle-dot(sub(ray.origin,view.p),forward))/denom:-1;
                point=add(ray.origin,scale(ray.direction,depth>0?depth:idle));
            }
        }
        const direction=sub(point,view.p);
        if(dot(direction,forward)<.015)return hide();
        const dist=len(direction),center=sub(point,scale(direction,.0025));
        const goal=pressed?.69:(hit?1.23:1)-.22*(data.strength||0);
        const step=dt*6.5;
        item.size=item.size>0?item.size+Math.min(step,Math.max(-step,goal-item.size)):goal;
        const width=dist*(settings?settings[4]:d.diameter)*(direct?.73:1)*item.size;
        on(d.art,true);on(d.reticle,settings?settings[2]:d.drawRing);
        pose(d.reticle,center,view.q,uniform(width));
        tint(d.ring,pressed?d.pressed:hit?d.hover:d.idle);
        tint(d.dot,pressed?d.hover:hit?d.idle:d.hover);
        if(map[d.dot])map[d.dot].s=uniform(pressed?.49:hit?.245:.18);
        const tips=settings?settings[3]:d.drawTips;
        on(d.index,tips&&a&&!direct);on(d.thumb,tips&&b);
        if(a)pose(d.index,a,view.q,uniform(len(sub(a,view.p))*.0075));
        if(b)pose(d.thumb,b,view.q,uniform(len(sub(b,view.p))*.0075));
        const start=a&&b?scale(add(a,b),.5):a;
        const delta=start?sub(center,start):null;
        const length=delta?len(delta):0;
        const beam=(settings?settings[1]:d.drawBeam)&&!direct&&length>width;
        on(d.beam,beam);
        if(beam){
            const t=dist*(settings?settings[5]:d.width)*(hit?1.25:1);
            pose(d.beam,start,look(unit(delta)),v(t,t,length-width*.53));
            tint(d.beam,pressed?d.rayPressed:hit?d.rayHover:d.rayIdle);
        }
    }
    const latest=[null,null,null];
    let dirty=false;
    return {
        input(data){if(data.slot===1||data.slot===2){latest[data.slot]=data;dirty=true}},
        clear(){
            for(let i=1;i<=2;i++)if(latest[i]){latest[i]={slot:i,cancel:true};dirty=true}
        },
        draw(dt,changed=false){
            if(!dirty&&!changed)return false;
            dirty=false;
            let boxes=null;
            for(const item of pointers){
                const data=latest[item.d.hand];
                if(data)pointer(item,data,data.cancel?null:boxes||(boxes=S.physics.all()),dt);
            }
            const camera=map[S.doc.camera];
            for(const item of rigs){
                const data=latest[item.d.hand];
                if(data)hand(item,data,camera?S.world(camera).q:M.q());
            }
            return true;
        }
    };
}
