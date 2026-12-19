// Use the same planes and render order as the camera. Keep the caller's
// sphere array live between frames and publish all changes before callbacks.
function polyCullingGroups(M,S){
    const groups=new Set();
    const visible=128,mask=127;
    function group(){
        const g={$type:'CullingGroup',enabled:1,callback:null,camera:null,point:M.v(),anchor:null,
            count:0,spheres:null,distances:null,state:new Uint8Array(0)};
        groups.add(g);
        return g;
    }
    function matches(g,camera){return g.enabled&&g.count&&(!g.camera||g.camera===camera)}
    function wants(camera){
        for(const g of groups)if(matches(g,camera))return true;
        return false;
    }
    function band(position,radius,origin,limits){
        if(!limits?.length)return 0;
        const x=position.x-origin.x,y=position.y-origin.y,z=position.z-origin.z;
        const distance=Math.max(0,Math.fround(Math.sqrt(x*x+y*y+z*z))-radius);
        let low=0,high=limits.length;
        while(low<high){
            const mid=(low+high)>>>1;
            if(distance>limits[mid])low=mid+1;
            else high=mid;
        }
        return low;
    }
    function inside(center,radius,planes){
        for(let j=0;j<6;j++){
            const p=planes[j];
            if(M.dot(center,p.normal)+p.distance< -radius)return false;
        }
        return true;
    }
    function update(camera,planes){
        // Multiple cameras may share the same world-space records. A callback
        // can dispose a group or submit another one for a later render.
        const ready=[];
        for(const g of groups){
            if(!matches(g,camera))continue;
            const anchor=g.anchor?.$node;
            const point=anchor&&!anchor.dead?S.world(anchor).p:g.point;
            const ranges=g.distances,limit=ranges?.length||0;
            for(let i=0;i<g.count;i++){
                const sphere=g.spheres[i],radius=sphere.radius,p=sphere.position;
                const distance=band(p,radius,point,ranges);
                const seen=!!g.camera&&(!limit||distance<limit)&&inside(p,radius,planes);
                const before=g.state[i],current=distance|(seen?visible:0);
                if(before===current)continue;
                g.state[i]=current;
                if(g.callback)ready.push([g,{$type:'CullingGroupEvent',$struct:true,index:i,before,current}]);
            }
        }
        for(const [g,event] of ready)if(g.callback){
            try{S.broadcast(g.callback,[event])}
            catch(error){S.reportCallback(error,'CullingGroup.onStateChanged')}
        }
    }
    function event(name,x){
        const current=x.current||0,before=x.before||0;
        switch(name){
            case 'get_index':return x.index||0;
            case 'get_isVisible':return current>>>7;
            case 'get_wasVisible':return before>>>7;
            case 'get_hasBecomeVisible':return +(current>=visible&&before<visible);
            case 'get_hasBecomeInvisible':return +(current<visible&&before>=visible);
            case 'get_currentDistance':return current&mask;
            case 'get_previousDistance':return before&mask;
        }
        throw Error('Unknown CullingGroupEvent member '+name);
    }
    function fail(message){throw S.exception(message,'System.ArgumentException')}
    function index(i,count){
        if(!(i>=0&&i<count))throw S.exception('Invalid bounding sphere index','System.IndexOutOfRangeException');
    }
    function query(g,args,param){
        const both=args.length===4,byVisibility=both||param==='System.Boolean';
        const filter=both?args[1]:byVisibility?null:args[0];
        const output=args[args.length-2],first=args[args.length-1];
        if(!output)throw S.exception('Missing result buffer','System.ArgumentNullException');
        if(first<0)fail('Negative starting index');
        // The output length limits the number examined. Sparse pages do
        // not pull matching spheres forward from a later page.
        const end=Math.min(g.count,first+output.length);
        let n=0;
        for(let i=first;i<end;i++){
            const key=g.state[i];
            if(byVisibility&&!!args[0]!==!!(key&visible))continue;
            if(filter!=null&&(key&mask)!==filter)continue;
            output[n++]=i;
        }
        return n;
    }
    function call(type,name,target,args,param){
        const x=S.get(target),[a,b,c]=args;
        if(type==='CullingGroupEvent')return event(name,x);
        if(type==='BoundingSphere'){
            const value={$type:type,$struct:true,position:M.v(a.x,a.y,a.z),radius:args.length>1?b:a.w};
            if(target?.$ref)S.write(target,value);
            else if(x)Object.assign(x,value);
            return value;
        }
        if(name==='.ctor')return group();
        if(name==='EraseSwapBack'&&args.length===3){
            const length=S.get(c);
            index(a,length);
            if(!b||b.length<length)fail('Insufficient array capacity');
            b[a]=M.copy(b[length-1]);S.write(c,length-1);
            return;
        }
        if(name==='Dispose'){
            groups.delete(x);
            x.spheres=x.state=x.anchor=x.camera=x.callback=x.distances=null;x.count=0;
            return;
        }
        if(!groups.has(x))throw S.exception('CullingGroup is disposed','System.ObjectDisposedException');
        switch(name){
            case 'set_enabled':x.enabled=+!!a;return;
            case 'get_enabled':return x.enabled;
            case 'get_targetCamera':return x.camera;
            case 'set_targetCamera':x.camera=a;return;
            case 'get_onStateChanged':return x.callback;
            case 'set_onStateChanged':x.callback=a;return;
            case 'SetBoundingSpheres':{
                const size=a?.length||0;
                const state=new Uint8Array(size);
                state.set(x.state.subarray(0,size));
                x.spheres=a;x.count=size;x.state=state;
                return;
            }
            case 'SetBoundingSphereCount':
                if(a<0||a>x.state.length)fail('Bounding sphere count exceeds capacity');
                if(a<x.count)x.state.fill(0,a,x.count);
                x.count=a;
                return;
            case 'SetBoundingDistances':{
                if(a?.length>mask)fail('At most 127 distance bands are supported');
                for(let i=0;i<a?.length;i++)if(!(a[i]>=0)||i&&a[i]<a[i-1])fail('Use ascending non-negative distances');
                x.distances=a?.length?Array.from(a):null;
                return;
            }
            case 'SetDistanceReferencePoint':
                x.anchor=a?.$node?a:null;
                x.point=x.anchor||!a?M.v():M.copy(a);
                return;
            case 'EraseSwapBack':{
                index(a,x.count);
                const last=--x.count;
                x.spheres[a]=M.copy(x.spheres[last]);
                x.state[a]=x.state[last];
                return;
            }
            case 'IsVisible':index(a,x.count);return x.state[a]>>>7;
            case 'GetDistance':index(a,x.count);return x.state[a]&mask;
            case 'QueryIndices':return query(x,args,param);
        }
        throw Error('Unknown CullingGroup member '+name);
    }
    return {call,update,wants,count:()=>groups.size};
}
