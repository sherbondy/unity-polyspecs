// The sampled polyline is shared by the physical query, UI, line renderer
// and the C# API. RaycastHit.distance is relative to the intersected chord.
// A grab follows total length along the polyline, even when a hand moves.
function polyXRPaths(M,S,straight){
    const {v,add,sub,scale,dot,unit,len,copy,clamp,rotate}=M;
    function path(p,ray){
        const prior=p.linePath,c=p.config;
        if(prior&&prior.frame===S.time.frameCount&&prior.ray===ray&&prior.config===c)return prior;
        const origin=ray.origin,forward=unit(ray.direction),points=[copy(origin)],segments=[];
        const count=c.lineType?clamp(c.sampleFrequency||20,2,128)|0:2;
        const frame=p.referenceFrame?.$node;
        const w=frame&&!frame.dead?S.world(frame):null;
        const up=w?rotate(w.q,v(0,1)):v(0,1),ground=w?w.p:v();
        let extent=0;
        function next(position){
            const delta=sub(position,points[points.length-1]),d=len(delta);
            segments.push({origin:points[points.length-1],direction:unit(delta),length:d,start:extent,index:points.length});
            extent+=d;points.push(position);
        }
        if(c.lineType===1){
            const speed=c.velocity??16,g=Math.max(1e-5,c.acceleration??9.8);
            const h=Math.abs(dot(sub(ground,origin),up))+(c.additionalGroundHeight??.1);
            const rise=speed*dot(up,forward);
            const time=h<0?0:h===0?2*rise/g:(rise+Math.sqrt(rise*rise+2*g*h))/g;
            const dt=Math.max(0,time+(c.additionalFlightTime??.5))/(count-1);
            for(let i=1;i<count;i++){
                const t=i*dt;
                next(add(origin,add(scale(forward,speed*t),scale(up,-.5*g*t*t))));
            }
        }else if(c.lineType===2){
            const control=add(scale(forward,c.controlPointDistance??10),scale(up,c.controlPointHeight??5));
            const end=add(scale(forward,c.endPointDistance??30),scale(up,c.endPointHeight??-10));
            for(let i=1;i<count;i++){
                const t=i/(count-1);
                next(add(origin,add(scale(control,2*t*(1-t)),scale(end,t*t))));
            }
        }else next(add(origin,scale(forward,c.distance??12)));
        return p.linePath={ray,config:c,frame:S.time.frameCount,points,segments,extent};
    }
    function cast(p,ray,boxes,many=false){
        // A line stops at the first chord with hits. Keep the ordered hits
        // on that chord until target filtering and occlusion have run.
        const decorate=(hit,index,travel)=>{
            if(hit){hit.endpoint=index;hit.travel=travel+hit.distance}
            return hit;
        };
        if(!p.config.lineType){
            const result=straight(p,ray,boxes,p.config.distance,many);
            return many?result.map(hit=>decorate(hit,1,0)):decorate(result,1,0);
        }
        for(const chord of path(p,ray).segments){
            if(chord.length<1e-7)continue;
            const result=straight(p,chord,boxes,chord.length,many);
            if(many?result.length:result)return many?result.map(hit=>decorate(hit,chord.index,chord.start)):
                decorate(result,chord.index,chord.start);
        }
        return many?[]:null;
    }
    function at(curve,d){
        if(d<=0)return copy(curve.points[0]);
        for(const s of curve.segments)if(d<=s.start+s.length)return add(s.origin,scale(s.direction,d-s.start));
        return copy(curve.points[curve.points.length-1]);
    }
    function render(p,ray,cfg,aim){
        const curve=path(p,ray);
        const ui=p.uiTarget&&S.ui?.slots[p.config.source]?.hit;
        const limit=cfg.length||curve.extent;
        const near=ui?.travel??(p.selected?p.reach:p.currentHit?.travel)??curve.extent;
        const extent=Math.min(curve.extent,near,limit);
        const start=Math.max(0,cfg.start||0),end=extent-Math.max(0,cfg.end||0);
        if(end<=start)return [];
        const points=[at(curve,start)];
        for(const line of curve.segments)if(line.start>start&&line.start<end)points.push(copy(line.origin));
        points.push(aim&&end===near?copy(aim):at(curve,end));
        return points;
    }
    const aliases={maxRaycastDistance:'distance',raycastMask:'mask',raycastTriggerInteraction:'triggers',
        hitDetectionType:'cast',sphereCastRadius:'sphereRadius',raycastSnapVolumeInteraction:'snapVolumes'};
    const numeric=new Set(['lineType','sampleFrequency','velocity','acceleration','additionalGroundHeight','additionalFlightTime',
        'endPointDistance','endPointHeight','controlPointDistance','controlPointHeight','coneCastAngle',...Object.keys(aliases)]);
    function call(p,ray,name,args){
        const key=name.slice(4);
        if(numeric.has(key)){
            const prop=aliases[key]||key;
            if(name.startsWith('get_'))return p.config[prop]??0;
            p.config={...p.config,[prop]:key==='sampleFrequency'?clamp(args[0],2,128)|0:args[0]};return;
        }
        if(name==='get_referenceFrame')return p.referenceFrame||null;
        if(name==='set_referenceFrame'){p.referenceFrame=args[0];p.linePath=null;return}
        const hit=p.currentHit;
        if(name==='TryGetCurrent3DRaycastHit'){
            S.write(args[0],hit||{point:v(),normal:v(),distance:0,collider:null,rigidbody:null,transform:null});
            if(args[1])S.write(args[1],hit?.endpoint||0);
            return +!!hit;
        }
        if(name==='TryGetHitInfo'){
            const ui=p.uiTarget&&S.ui?.slots[p.config.source]?.hit,chosen=ui||hit;
            S.write(args[0],chosen?copy(chosen.point):v());
            S.write(args[1],chosen?copy(chosen.normal):v());
            S.write(args[2],chosen?.endpoint||(chosen?1:0));
            S.write(args[3],+!!(chosen&&(p.uiTarget||p.selected||p.hovered)));
            return +!!chosen;
        }
        if(name==='GetLineOriginAndDirection'){
            S.write(args[0],ray?copy(ray.origin):v());S.write(args[1],ray?copy(ray.direction):v(0,0,1));return;
        }
        if(name==='GetLinePoints'){
            if(!ray){S.write(args[1],0);return 0}
            const points=path(p,ray).points;
            const prior=S.get(args[0]),result=prior&&prior.length>=points.length?prior:new Array(points.length);
            for(let i=0;i<points.length;i++)result[i]=copy(points[i]);
            S.write(args[0],result);S.write(args[1],points.length);
            return 1;
        }
        throw Error('Unexpected ray method '+name);
    }
    function supports(name){
        return numeric.has(name.slice(4))||['get_referenceFrame','set_referenceFrame','TryGetCurrent3DRaycastHit',
            'TryGetHitInfo','GetLineOriginAndDirection','GetLinePoints'].includes(name);
    }
    return {path,cast,at,render,call,supports};
}
