// Portable Cinemachine 3 camera rig. Targets and bounds are resolved after
// scene load so an instantiated player can replace the original follow target.
function polyCinema(M,S){
    const {v,vec,add,sub,dot,unit,scale,rotate,inv,copy,clamp,mix,product,slerp,axisAngle}=M;
    const brains=new Set(),cameras=new Set();
    let serial=0;
    const live=c=>!!(c&&c.$enabled&&S.active(c.$node));
    const target=t=>t?.$node&&!t.$node.dead?t.$node:null;
    const newer=c=>c.serial=++serial;
    function attach(n,raw){
        const group=n.cameraRig=Object.create(null);
        for(const key of Object.keys(raw.cameraRig)){
            const data=raw.cameraRig[key];
            const c=group[key]=S.attach(n,data.type);
            c.$enabled=data.enabled!==false;
            if(key==='virtual'){cameras.add(c);newer(c)}
            if(key==='brain')brains.add(c);
        }
    }
    function hydrate(n,remap){
        for(const key of Object.keys(n.cameraRig)){
            const c=n.cameraRig[key],data=n.raw.cameraRig[key];
            Object.assign(c,data);
            for(const k of ['Follow','LookAt','BoundingShape2D'])if(data[k])c[k]=S.decode(data[k],remap);
            for(const k of ['Damping','TargetOffset','FollowOffset'])if(Array.isArray(data[k]))c[k]=vec(data[k]);
            if(key==='virtual'){
                c.Priority={$struct:true,Value:c.priority};
                c.Lens={...data.Lens};
            }
        }
    }
    function release(n){
        const g=n.cameraRig;
        if(g.virtual)cameras.delete(g.virtual);
        if(g.brain)brains.delete(g.brain);
    }
    const damp=(error,duration,dt)=>duration>1e-5&&dt>=0?error*(1-Math.exp(-4.605170186*dt/duration)):error;
    const trim=(value,extent)=>value-clamp(value,-extent,extent);
    function predict(c,brain){
        const n=c.$node,g=n.cameraRig,w=S.world(n),t=target(c.Follow);
        const valid=c.PreviousStateIsValid,dt=valid?S.time.deltaTime:-1;
        let p=w.p,q=w.q;
        const lens=c.Lens,view=brain.$node.projection;
        const height=2*(view.ortho?lens.OrthographicSize:(g.composer?.CameraDistance||1)*Math.tan(lens.FieldOfView*M.rad*.5));
        const width=height*view.aspect;
        if(t){
            const aim=S.world(t);
            if(live(g.composer)){
                const a=g.composer,l=a.Composition;
                const point=add(aim.p,rotate(aim.q,a.TargetOffset));
                const error=rotate(inv(q),sub(point,p)),zone=l.DeadZone,limit=l.HardLimits;
                error.x-=l.ScreenPosition.x*width;
                error.y-=l.ScreenPosition.y*height;
                error.z-=a.CameraDistance;
                const movement=v();
                for(const k of ['x','y','z']){
                    const size=k==='x'?width:height;
                    const dead=k==='z'?a.DeadZoneDepth:zone.Enabled?zone.Size[k]*size:0;
                    movement[k]=damp(valid?trim(error[k],dead*.5):error[k],a.Damping[k],dt);
                    if(valid&&k!=='z'&&limit.Enabled){
                        const left=error[k]-movement[k]-(limit.Offset?.[k]||0)*size;
                        movement[k]+=trim(left,limit.Size[k]*size*.5);
                    }
                }
                p=add(p,rotate(q,movement));
            }else if(live(g.body)){
                const body=g.body,desired=add(aim.p,body.world?body.FollowOffset:rotate(aim.q,body.FollowOffset));
                const difference=sub(desired,p);
                for(const k of ['x','y','z'])difference[k]=damp(difference[k],body.Damping[k],dt);
                p=add(p,difference);
            }
        }
        if(live(g.aim)){
            const at=target(c.LookAt)||t;
            if(at){
                const w=S.world(at);
                const d=sub(add(w.p,rotate(w.q,g.aim.TargetOffset)),p);
                if(dot(d,d)>1e-8)q=M.look(d);
            }
        }
        if(live(g.confiner)&&target(g.confiner.BoundingShape2D)){
            const b=g.confiner.BoundingShape2D,shape=S.physics.shape(b.$node,b.shape);
            p=confine(p,q,shape,width*.5,height*.5);
        }
        S.move(n,p);S.turn(n,q);c.PreviousStateIsValid=true;
        const orientation=lens.Dutch?product(q,axisAngle(lens.Dutch,v(0,0,1))):q;
        return {p,q:orientation,size:lens.OrthographicSize,fov:lens.FieldOfView,near:lens.NearClipPlane,far:lens.FarClipPlane};
    }
    function confine(p,q,shape,hx,hy){
        // Shrink each convex boundary by the viewport's projected support.
        // For an irregular boundary clip the four corners against the
        // original path, without treating internal decomposition seams as walls.
        const x=rotate(q,v(hx,0)),y=rotate(q,v(0,hy));
        const extent=axis=>Math.abs(dot(x,axis))+Math.abs(dot(y,axis));
        const box=shape.tree?.parts?.length===1?shape.tree.parts[0]:null;
        let center=copy(p);
        if(box&&box.points.length>2){
            for(let j=0;j<5;j++)for(let i=0;i<box.points.length;i++){
                const a=box.points[i],normal=box.axes[i];
                const dir=dot(sub(box.center,a),normal)<0?scale(normal,-1):normal;
                const depth=extent(dir)-dot(sub(center,a),dir);
                if(depth>0)center=add(center,scale(dir,depth));
            }
        }else if(!shape.tree&&!shape.round){
            for(const k of [0,1]){
                const axis=shape.axis[k],r=Math.max(0,(k?shape.half.y:shape.half.x)-extent(axis));
                center=sub(center,scale(axis,trim(dot(sub(center,shape.center),axis),r)));
            }
        }else if(!shape.source.lines){
            for(let i=0;i<3;i++)for(const u of [-1,1])for(const v of [-1,1]){
                const point=add(center,add(scale(x,u),scale(y,v)));
                const hit=S.physics.closest(shape,point);
                center.x+=hit.x-point.x;center.y+=hit.y-point.y;
            }
        }
        if(shape.tree||shape.round){
            const ex=Math.abs(x.x)+Math.abs(y.x),ey=Math.abs(x.y)+Math.abs(y.y);
            center.x=shape.h.x<ex?shape.center.x:clamp(center.x,shape.min.x+ex,shape.max.x-ex);
            center.y=shape.h.y<ey?shape.center.y:clamp(center.y,shape.min.y+ey,shape.max.y-ey);
        }
        center.z=p.z;
        return center;
    }
    function drive(brain){
        const n=brain.$node;
        if(!live(brain)||!n.projection||!n.components.Camera.$enabled)return;
        let winner=null,priority=-Infinity;
        for(const c of cameras){
            if(!live(c)||!(brain.channels&c.channel))continue;
            const rank=c.Priority?.Value??c.priority;
            if(rank>priority||rank===priority&&(!winner||c.serial>winner.serial)){winner=c;priority=rank}
        }
        if(!winner){brain.active=null;brain.start=null;return}
        const view=n.projection;
        if(winner!==brain.active){
            brain.start=brain.active&&brain.blend!=='Cut'&&brain.duration>0?{...S.world(n),size:view.size,fov:view.fov,near:view.near,far:view.far}:null;
            brain.elapsed=0;brain.active=winner;
        }
        const pose=predict(winner,brain);
        if(brain.start){
            const from=brain.start;
            brain.elapsed+=S.time.deltaTime;
            let t=clamp(brain.elapsed/brain.duration);
            if(brain.blend==='EaseInOut')t=t*t*(3-2*t);
            else if(brain.blend==='EaseIn')t*=t;
            else if(brain.blend==='EaseOut')t=1-(1-t)*(1-t);
            pose.p=add(from.p,scale(sub(pose.p,from.p),t));
            pose.q=slerp(from.q,pose.q,t);
            for(const key of ['size','fov','near','far'])pose[key]=mix(from[key],pose[key],t);
            if(t>=1)brain.start=null;
        }
        S.move(n,pose.p);S.turn(n,pose.q);
        for(const key of ['size','fov','near','far'])view[key]=pose[key];
        if(n.id===S.doc.camera){
            if(view.ortho&&S.doc.ortho!==view.size&&S.toolkit)for(const panel of S.toolkit.panels)panel.dirty=true;
            S.doc.ortho=view.ortho?view.size:0;S.doc.fov=view.fov;
        }
    }
    function call(type,key,c,args){
        const [a,b]=args;
        switch(key){
            case 'get_Follow':return target(c.Follow)?c.Follow:null;
            case 'set_Follow':if(c.Follow!==a)c.PreviousStateIsValid=false;c.Follow=a;return;
            case 'get_LookAt':return target(c.LookAt)?c.LookAt:null;
            case 'set_LookAt':c.LookAt=a;return;
            case 'ForceCameraPosition':S.move(c.$node,a);S.turn(c.$node,b);c.PreviousStateIsValid=false;return;
            case 'OnTargetObjectWarped':if(c.Follow===a)S.move(c.$node,add(S.world(c.$node).p,b));return;
            case 'Prioritize':case 'MoveToTopOfPrioritySubqueue':newer(c);return;
            case 'get_Name':return c.$node.name;
            case 'get_IsValid':return +live(c);
            case 'get_VirtualCameraGameObject':return S.component(c.$node,'GameObject');
            case 'get_PreviousStateIsValid':return +!!c.PreviousStateIsValid;
            case 'set_PreviousStateIsValid':c.PreviousStateIsValid=!!a;return;
            case 'get_ActiveVirtualCamera':return c.active||null;
            case 'get_IsBlending':return +!!c.start;
            case 'get_OutputCamera':return S.component(c.$node,'Camera');
            case 'ManualUpdate':drive(c);return;
            case 'IsLive':return +(c.active===a);
            case 'get_Value':return c.Value;
            case 'set_Value':c.Value=a;return;
            case 'op_Implicit':return typeof a==='number'?{$struct:true,Value:a}:a.Value;
            case 'LensCacheIsValid':return +!!target(c.BoundingShape2D);
            case 'InvalidateLensCache':case 'InvalidateBoundingShapeCache':return;
            default:throw Error(type+'.'+key);
        }
    }
    return {attach,hydrate,release,call,tick(){for(const brain of brains)drive(brain)}};
}
