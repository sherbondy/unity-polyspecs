// Trail samples are indexed in birth order. The submitted strip runs from
// the current head to a time-clipped tail, in world space. Shared renderer
// styling and vertex generation live in lines.js.
function polyTrails(M,S){
    const {v,ar,vec,copy,sub,add,len,scale,clamp}=M;
    const active=new Set(),limit=16383;
    const now=()=>S.time.time;
    const frame=()=>Math.max(0,S.time.deltaTime);
    const properties=['emitting','time','minVertexDistance','autodestruct'];
    function attach(n,d){
        const raw=d.trail;
        const t=n.trail={time:raw.time,emitting:!!raw.emitting,autodestruct:!!raw.autodestruct,
            minVertexDistance:raw.minVertexDistance,samples:[],stream:!!raw.stream,changed:true,
            anchor:null,head:null,clock:now(),ever:false};
        if(t.stream){
            // Play Mode owns emission, TTL and the target transform.
            const on=raw.on||[];
            for(let i=0;i<n.line.points.length;i++)
                append(t.samples,n.line.points[i],t.clock,on[i]!==false);
            t.streamTail=raw.tail&&vec(raw.tail);
        }
        active.add(n);
    }
    function create(n){
        if(n.kind||n.line)throw S.exception('A renderer is already attached to '+n.name);
        S.lines.add(n);delete n.components.LineRenderer;
        n.kind='TrailRenderer';
        n.line.points=[];
        attach(n,{trail:{time:5,emitting:true,minVertexDistance:.1,autodestruct:false}});
        n.trail.anchor=copy(S.world(n).p);
        return S.attach(n,n.kind);
    }
    function snapshot(n,d){
        const t=n.trail;
        d.points=[];
        d.trail=Object.fromEntries(properties.map(k=>[k,t[k]]));
        delete d.visibility;delete d.station;delete d.staticOffset;
        return d;
    }
    function trim(t){
        const a=t.samples;
        if(!a.length)return;
        let first=0;
        const cutoff=now()-t.time;
        // Retain the predecessor of the first live point. Its visible
        // position moves along the segment until the second point expires.
        while(first<a.length&&a[first].at<=cutoff+1e-9)first++;
        if(first===a.length){
            a.length=0;t.changed=true;
        }else if(first>1){
            a.splice(0,first-1);t.changed=true;
        }
    }
    // Static rendering offsets the whole strip by the distance travelled
    // at its head. Interior edits change the segment lengths, but must not
    // reset this odometer when the oldest visible sample expires.
    function append(a,p,at,on){
        const prior=a[a.length-1];
        const u=prior?prior.u-len(sub(p,prior.p)):0;
        a.push({p:copy(p),at,on,u});
    }
    function addAll(t,points,at=now(),earliest){
        if(!points.length)return;
        const a=t.samples;
        if(a.length+points.length>limit)throw S.exception('Split trails above '+limit+' samples');
        const start=earliest??(a.length?a[a.length-1].at:at-frame());
        for(let i=0;i<points.length;i++){
            const p=points[i];
            if(!p||!Number.isFinite(p.x+p.y+p.z))throw S.exception('Invalid trail position','System.ArgumentException');
            append(a,p,start+(at-start)*(i+1)/points.length,t.emitting);
        }
        t.changed=t.ever=true;
    }
    const equal=(a,b)=>a&&a.x===b.x&&a.y===b.y&&a.z===b.z;
    function move(n){
        const t=n.trail,p=S.world(n).p;
        if(!t.stream){
            trim(t);
            const before=t.anchor;
            if(!equal(before,p)){
                if(before&&n.visible&&S.active(n)){
                    const a=t.samples;
                    if(!a.length)addAll(t,[before],now(),now());
                    if(len(sub(p,a[a.length-1].p))>=t.minVertexDistance)addAll(t,[p]);
                }
                t.anchor=copy(p);
            }
        }
        if(!equal(t.head,p)){t.changed=true;t.head=copy(p)}
    }
    function strip(n){
        const t=n.trail,l=n.line,a=t.samples;
        const cutoff=now()-t.time;
        const fade=!t.stream&&a.length>1&&cutoff>a[0].at;
        if(!t.changed&&(!fade||t.clock===now()))return;
        t.changed=false;t.clock=now();
        const points=[],visibility=[],station=[];
        l.staticOffset=0;
        if(a.length){
            points.push(t.head);visibility.push(t.emitting);station.push(a[a.length-1].at);
            if(l.mapping===4)l.staticOffset=a[a.length-1].u-len(sub(t.head,a[a.length-1].p));
            for(let i=a.length-1;i>=0;i--){
                let p=a[i].p;
                if(!i){
                    if(fade){
                        const u=clamp((cutoff-a[0].at)/Math.max(1e-10,a[1].at-a[0].at));
                        p=add(p,scale(sub(a[1].p,p),u));
                    }else if(t.streamTail)p=t.streamTail;
                }
                points.push(p);visibility.push(a[i].on);station.push(a[i].at);
            }
        }
        l.points=points;l.visibility=visibility;l.station=station;l.revision++;
        bounds(n);
    }
    function bounds(n){
        const points=n.line.points;
        if(!points.length){n.bounds={center:[0,0,0],size:[0,0,0]};return}
        const low=v(Infinity,Infinity,Infinity),high=v(-Infinity,-Infinity,-Infinity);
        for(const p of points){
            const local=S.project(n,p,true);
            for(const k of ['x','y','z']){low[k]=Math.min(low[k],local[k]);high[k]=Math.max(high[k],local[k])}
        }
        const w=S.world(n),size=sub(high,low);
        const max=Math.max(0,...(n.line.curve?n.line.curve.keys.map(k=>k.value):n.line.widths))*Math.abs(n.line.width);
        for(const k of ['x','y','z'])size[k]+=max/(Math.abs(w.s[k])||1);
        n.bounds={center:ar(scale(add(high,low),.5)),size:ar(size)};
    }
    function refresh(n){
        move(n);strip(n);
    }
    function tick(){
        for(const n of active){
            const t=n.trail;
            if(n.dead){active.delete(n);continue}
            if(n.prefab||!S.active(n))continue;
            refresh(n);
            if(t.autodestruct&&t.ever&&!t.samples.length&&!t.stream)S.destroyObject(n.components.GameObject);
        }
    }
    function call(n,name,args){
        const t=n.trail,[x,y]=args,a=t.samples;
        if(x?.$buffer){
            if(name.startsWith('Get'))return S.buffers.exchange(x,arr=>call(n,name,[arr]));
            return call(n,name,[S.buffers.toArray(x)]);
        }
        const key=name.slice(4);
        if(properties.includes(key)){
            if(name.startsWith('get_'))return typeof t[key]==='boolean'?+t[key]:t[key];
            t[key]=key==='emitting'||key==='autodestruct'?!!x:Math.max(0,x);
            t.changed=true;return;
        }
        if(name==='Clear'){
            a.length=0;t.changed=true;t.ever=false;t.anchor=copy(S.world(n).p);strip(n);return;
        }
        if(name==='AddPosition'||name==='AddPositions'){addAll(t,name==='AddPosition'?[x]:x);return}
        move(n);
        switch(name){
            case 'get_positionCount':return a.length;
            case 'SetPosition':case 'GetPosition':
                if(!Number.isInteger(x)||x<0||x>=a.length)throw S.exception('Invalid position index','System.IndexOutOfRangeException');
                if(name==='GetPosition')return copy(a[x].p);
                a[x].p=copy(y);t.changed=true;return;
            case 'SetPositions':
                for(let i=0;i<a.length&&i<x.length;i++)a[i].p=copy(x[i]);
                t.changed=true;return;
            case 'GetPositions':case 'GetVisiblePositions':{
                let num=0;
                for(const sample of a){
                    if(num>=x.length)break;
                    if(sample.on||name==='GetPositions')x[num++]=copy(sample.p);
                }
                return num;
            }
            case 'BakeMesh':strip(n);return S.bakeRibbon(n,args);
            default:
                if(name.startsWith('set_'))t.changed=true;
                return S.lines.call(n,name,args);
        }
    }
    return {attach,create,call,tick,refresh,snapshot,release:n=>active.delete(n)};
}
