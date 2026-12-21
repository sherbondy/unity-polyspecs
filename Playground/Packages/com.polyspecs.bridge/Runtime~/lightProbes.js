// Store inverse edge vectors once. Every frame uses signed distances to
// walk from the last cell to the target instead of testing the entire field.
function polyProbeCells(positions,corners){
    const point=p=>[Math.fround(p.x),Math.fround(p.y),Math.fround(p.z)];
    const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
    const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
    const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
    const scale=(a,s)=>[a[0]*s,a[1]*s,a[2]*s];
    const sum=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
    const len2=d=>dot(d,d);
    const dist2=(a,b)=>len2(sub(a,b));
    const points=positions.map(point);
    const n=points.length;
    const faces=[[1,2,3],[0,3,2],[0,1,3],[0,2,1]];
    const key=face=>face.slice().sort((a,b)=>a-b).join('.');
    const face=(ids,j)=>faces[j].map(i=>ids[i]);
    function basis(vertices,ids,sphere){
        const [a,b,c,d]=ids.map(i=>vertices[i]);
        const x=sub(b,a),y=sub(c,a),z=sub(d,a);
        const normal=cross(y,z),det=dot(x,normal),power=len2(x)*len2(y)*len2(z);
        if(!power||det*det<=power*1e-22)return null;
        const ix=scale(normal,1/det),iy=scale(cross(z,x),1/det),iz=scale(cross(x,y),1/det);
        if(!sphere)return {a,ix,iy,iz,ids,adjacent:[-1,-1,-1,-1]};
        const radius=sum(sum(scale(ix,.5*len2(x)),scale(iy,.5*len2(y))),scale(iz,.5*len2(z)));
        return {center:sum(a,radius),r:len2(radius),ids};
    }
    function triangulate(){
        if(n<4)return [];
        const lo=points[0].slice(),hi=lo.slice();
        for(const p of points)for(let j=0;j<3;j++){lo[j]=Math.min(lo[j],p[j]);hi[j]=Math.max(hi[j],p[j])}
        const width=Math.max(...sub(hi,lo));
        if(!width)return [];
        const middle=scale(sum(hi,lo),.5);
        const vertices=points.map(p=>scale(sub(p,middle),1/width));
        vertices.push([-64,-64,-64],[64,64,-64],[64,-64,64],[-64,64,64]);
        let cells=[basis(vertices,[n,n+1,n+2,n+3],true)];
        const seen=new Set();
        for(let i=0;i<n;i++){
            const p=vertices[i],id=points[i].join(',');
            if(seen.has(id))continue;
            seen.add(id);
            const surface=new Map(),next=[];
            for(const cell of cells){
                if(dist2(p,cell.center)>cell.r*(1+1e-11)){next.push(cell);continue}
                for(let j=0;j<4;j++){
                    const tri=face(cell.ids,j),k=key(tri);
                    if(!surface.delete(k))surface.set(k,tri);
                }
            }
            for(const tri of surface.values()){
                const t=basis(vertices,tri.concat(i),true);
                if(t)next.push(t);
            }
            cells=next;
        }
        return cells.filter(c=>c.ids.every(i=>i<n)).map(c=>c.ids);
    }
    const indices=[];
    if(corners){
        for(let i=0;i<corners.length;i+=4)indices.push(corners.slice(i,i+4));
    }
    const cells=[],surface=new Map();
    for(const ids of corners?indices:triangulate()){
        const t=basis(points,ids,false);
        if(!t)continue;
        const row=cells.length;
        cells.push(t);
        for(let j=0;j<4;j++){
            const tri=face(ids,j),k=key(tri),other=surface.get(k);
            if(other){
                cells[other.row].adjacent[other.j]=row;
                t.adjacent[j]=other.row;
                surface.delete(k);
            }else surface.set(k,{row,j,tri});
        }
    }
    function weights(t,p){
        const delta=sub(p,t.a),b=dot(delta,t.ix),c=dot(delta,t.iy),d=dot(delta,t.iz);
        return [1-b-c-d,b,c,d];
    }
    function locate(position,seed=0){
        const p=point(position);
        if(!cells.length||p.some((v,j)=>v<low[j]||v>high[j]))return null;
        let i=seed>=0&&seed<cells.length?seed:0;
        for(let step=0;step<cells.length&&i>=0;step++){
            const t=cells[i],w=weights(t,p);
            let outside=-1;
            for(let j=0;j<4;j++)if(w[j]<(outside<0?-1e-7:w[outside]))outside=j;
            if(outside<0)return {ids:t.ids,w,cell:i};
            i=t.adjacent[outside];
        }
        return exterior(p);
    }
    const normals=Array.from({length:n},()=>[0,0,0]);
    function unit(d){return scale(d,1/Math.max(1e-35,Math.sqrt(len2(d))))}
    const low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity];
    for(const p of points)for(let i=0;i<3;i++){low[i]=Math.min(low[i],p[i]);high[i]=Math.max(high[i],p[i])}
    // Bounds are stored as a float32 center and extents. Reconstruct the
    // endpoints before testing, including Unity's rounding at the boundary.
    for(let i=0;i<3;i++){
        const c=Math.fround(.5*(high[i]+low[i])),e=Math.fround(.5*(high[i]-low[i]));
        low[i]=Math.fround(c-e);high[i]=Math.fround(c+e);
    }
    const span=Math.sqrt(dist2(high,low));
    for(const f of surface.values()){
        const [a,b,c]=f.tri.map(i=>points[i]);
        const inside=points[cells[f.row].ids[f.j]];
        let normal=unit(cross(sub(b,a),sub(c,a)));
        if(dot(sub(inside,a),normal)>0)normal=scale(normal,-1);
        f.normal=normal;
        // Weight by corner angle, so splitting one planar surface into
        // several triangles cannot tilt the outward direction at a vertex.
        for(let k=0;k<3;k++){
            const id=f.tri[k],p=points[id];
            const u=unit(sub(points[f.tri[(k+1)%3]],p)),v=unit(sub(points[f.tri[(k+2)%3]],p));
            const angle=Math.acos(Math.max(-1,Math.min(1,dot(u,v))));
            normals[id]=sum(normals[id],scale(normal,angle));
        }
    }
    for(let i=0;i<n;i++)normals[i]=unit(normals[i]);
    function exterior(p){
        // Extrude each visible hull triangle along its three vertex normals.
        // Solve for the section containing the sample. Barycentric coordinates
        // on that section also interpolate the corresponding probe values.
        for(const f of surface.values()){
            const [a,b,c]=f.tri.map(i=>points[i]),da=sub(p,a);
            if(dot(da,f.normal)<-span*1e-7)continue;
            const [va,vb,vc]=f.tri.map(i=>normals[i]);
            const ab=sub(b,a),ac=sub(c,a);
            const db=sub(vb,va),dc=sub(vc,va);
            function height(t){return dot(cross(sum(ab,scale(db,t)),sum(ac,scale(dc,t))),sub(da,scale(va,t)))}
            const sign=dot(cross(ab,ac),f.normal)>0?1:-1;
            let min=0,max=span;
            for(let k=0;k<8&&sign*height(max)>0;k++)max*=2;
            if(sign*height(max)>0)continue;
            for(let k=0;k<26;k++){
                const mid=(min+max)*.5;
                if(sign*height(mid)>0)min=mid;else max=mid;
            }
            const t=(min+max)*.5,x=sum(ab,scale(db,t)),y=sum(ac,scale(dc,t)),delta=sub(da,scale(va,t));
            const normal=cross(x,y),denom=len2(normal);
            if(denom<=0)continue;
            const u=dot(normal,cross(delta,y))/denom,v=dot(normal,cross(x,delta))/denom;
            const w=1-u-v;
            if(w>=-1e-6&&u>=-1e-6&&v>=-1e-6)return {ids:f.tri,w:[w,u,v],cell:f.row};
        }
        return null;
    }
    return {locate,count:cells.length+surface.size};
}
// All scenes and registered volumes contribute to the same interpolation
// field. Keep the per-asset data available independently of that field.
function polyLightProbes(M,S){
    const sh=S.harmonics;
    const events=Object.create(null),registrations=new Map(),scenes=new Map(),cache=new WeakMap();
    const copy=x=>M.copy(x),f=Math.fround;
    let main=null,joined=null,async=false,version=0;
    const notify=k=>S.broadcast(events[k],[]);
    function changed(){
        notify('lightProbesUpdated');
        notify('needsRetetrahedralization');
    }
    function make(count){
        if(!Number.isSafeInteger(count)||count<0||count>1000000)
            throw S.exception('Invalid light probe count','System.ArgumentOutOfRangeException');
        return {$type:'LightProbes',name:'',p:Array.from({length:count},()=>M.v()),
            sh:Array.from({length:count},()=>sh.empty()),mask:null,corners:null};
    }
    function importField(src){
        const field=make(0);
        field.name=src.name;
        field.p=src.samples.map(x=>M.v(...x.p));
        field.sh=src.samples.map(x=>sh.empty(x.sh));
        field.mask=src.samples.map(x=>x.mask||null);
        field.corners=src.cells||null;
        return field;
    }
    function duplicate(src){
        const field=make(0);
        field.name=src.name+' (Clone)';
        field.p=src.p.map(copy);
        field.sh=src.sh.map(copy);field.mask=src.mask;field.corners=src.corners;
        return field;
    }
    function count(v){return registrations.get(v)||0}
    function add(v){
        if(!v||v.$dead)throw S.exception('lightProbes','System.ArgumentNullException');
        registrations.set(v,count(v)+1);
    }
    function remove(v){
        const left=count(v);
        if(left<=1)registrations.delete(v);
        else registrations.set(v,left-1);
    }
    function use(v){
        if(main===v)return;
        if(main)remove(main);
        main=v;
        if(v)add(v);
    }
    function rebuild(signal){
        const p=[],light=[],mask=[],fields=[];
        for(const field of registrations.keys()){
            if(!field.p.length||field.$dead)continue;
            fields.push(field);
            for(let i=0;i<field.p.length;i++){
                p.push(field.p[i]);light.push(field.sh[i]);mask.push(field.mask?.[i]);
            }
        }
        const corners=fields.length===1?fields[0].corners:null;
        joined=p.length?{p,light,mask,mesh:polyProbeCells(p,corners)}:null;
        ++version;
        if(signal)notify('tetrahedralizationCompleted');
    }
    function load(scene){
        if(scene?.entry?.runtime)return;
        const source=scene?.entry?.illumination||(!scene||scene.entry===S.doc.scenes?.[0]?S.doc.illumination:null);
        if(!source?.lightProbes)return;
        const field=importField(source.lightProbes);
        if(scene)scenes.set(scene.handle,field);
        if(!main)use(field);else add(field);
        rebuild(false);
        if(scene&&scenes.size>1)changed();
    }
    function unload(scene){
        const field=scenes.get(scene.handle);
        if(!field)return;
        scenes.delete(scene.handle);
        remove(field);
        if(main===field)main=scenes.values().next().value||null;
        rebuild(false);
        changed();
    }
    function sample(p,seed=0){
        const loc=joined?.mesh.locate(p,seed);
        if(!loc)return null;
        const light=sh.empty(),mask=[0,0,0,0];
        for(let i=0;i<loc.ids.length;i++){
            const id=loc.ids[i],w=loc.w[i],x=joined.light[id],y=joined.mask[id];
            for(const k of sh.keys)light[k]+=x[k]*w;
            for(let j=0;j<4;j++)mask[j]+=(y?y[j]:1)*w;
        }
        for(const k of sh.keys)light[k]=f(light[k]);
        return {light,mask:M.q(...mask.map(f)),cell:loc.cell};
    }
    function ambient(){return sh.setting('get_ambientProbe')}
    function anchor(n){
        if(n.probeAnchor!==undefined)return n.probeAnchor?.dead?null:n.probeAnchor;
        const node=S.map[n.raw?.probeAnchor];
        return !node||node.dead?null:node;
    }
    function binding(n){
        if(!joined||!n||((n.renderFlags||n.raw?.renderFlags)?.[3]??1)!==1)return null;
        const target=anchor(n);
        const position=target?S.world(target).p:S.rendererBounds(n)?.center;
        if(!position)return null;
        let last=cache.get(n);
        const sky=sh.sky;
        if(last&&last.revision===version&&last.sky===sky&&last.x===position.x&&last.y===position.y&&last.z===position.z)return last.value;
        const result=sample(position,last?.cell||0);
        if(!last)cache.set(n,last={});
        last.x=position.x;last.y=position.y;last.z=position.z;
        last.revision=version;last.sky=sky;
        last.cell=result?.cell||0;
        last.value=result?sh.packed(result.light,sky?.[6]?.[3]??1):null;
        return last.value;
    }
    function requireInput(array,label){
        if(!array)throw S.exception(label,'System.ArgumentNullException');
        return array;
    }
    function batch(positions,lighting,visibility,list){
        requireInput(positions,'positions');
        if(!lighting&&!visibility)throw S.exception('No output probes specified','System.ArgumentException');
        for(const out of [lighting,visibility])if(out){
            if(list)out.length=positions.length;
            else if(out.length<positions.length)throw S.exception('Too few output values','System.ArgumentException');
        }
        let cell=0;
        for(let i=0;i<positions.length;i++){
            const r=sample(positions[i],cell);
            if(r)cell=r.cell;
            if(lighting)lighting[i]=r?.light||ambient();
            if(visibility)visibility[i]=r?.mask||M.q(1,1,1,1);
        }
    }
    function setSelf(t,values,positions,unique){
        requireInput(values,positions?'positions':'coefficients');
        if(values.length!==t.p.length)return 0;
        if(positions){
            if(unique){
                const seen=new Set();
                for(const v of values){
                    const id=[v.x,v.y,v.z].join(',');
                    if(seen.has(id))return 0;
                    seen.add(id);
                }
            }
            t.p=values.map(copy);t.corners=null;
        }else t.sh=values.map(copy);
        changed();
        return 1;
    }
    function replaceSH(t,values){
        const all=t===main&&joined;
        const current=all?joined.light:t.sh;
        if(requireInput(values,'value').length!==current.length)
            throw S.exception('Coefficient count must equal probe count','System.ArgumentException');
        if(all){
            let k=0;
            for(const v of registrations.keys())for(let i=0;i<v.sh.length;i++,k++){
                if(k>=values.length)break;
                v.sh[i]=current[k]=copy(values[k]);
            }
        }else t.sh=values.map(copy);
        version++;
        notify('lightProbesUpdated');
    }
    function call(name,t,args,param){
        const [a,b,c]=args;
        const all=t&&t===main&&joined;
        if(name.startsWith('add_')||name.startsWith('remove_')){
            const id=name.slice(name.indexOf('_')+1);
            events[id]=S.combine(events[id],a,name.startsWith('remove_'));
            return;
        }
        switch(name){
            case '.ctor':return make(a);
            case 'get_lightProbes':return main;
            case 'set_lightProbes':use(a);rebuild(false);return;
            case 'get_countSelf':return t.p.length;
            case 'get_count':return all?joined.p.length:t.p.length;
            case 'get_cellCountSelf':return t.cellCountSelf||0;
            case 'get_cellCount':return all?joined.mesh.count:t.cellCountSelf||0;
            case 'get_positions':return (all?joined.p:t.p).map(copy);
            case 'get_bakedProbes':return (all?joined.light:t.sh).map(copy);
            case 'set_bakedProbes':return replaceSH(t,a);
            case 'GetPositionsSelf':return t.p.map(copy);
            case 'SetPositionsSelf':return setSelf(t,a,true,b);
            case 'GetSHCoefficientsSelf':return t.sh.map(copy);
            case 'SetSHCoefficientsSelf':return setSelf(t,a,false,false);
            case 'GetSharedLightProbesForScene':return scenes.get(a.handle)||null;
            case 'GetInstantiatedLightProbesForScene':{
                const v=scenes.get(a.handle);
                if(!v||v.private)return v||null;
                const clone=duplicate(v);
                clone.private=true;
                scenes.set(a.handle,clone);
                if(main===v)use(clone);
                else {remove(v);add(clone)}
                rebuild(false);
                return clone;
            }
            case 'IsActive':return +(count(a)>0);
            case 'GetReferenceCount':return count(a);
            case 'Append':{
                const ref=count(a);
                add(a);
                if(!ref&&main)notify('needsRetetrahedralization');
                return;
            }
            case 'Remove':{
                const ref=count(a);
                remove(a);
                if(ref===1&&main)notify('needsRetetrahedralization');
                return;
            }
            case 'Tetrahedralize':async=false;rebuild(true);return;
            case 'TetrahedralizeAsync':async=true;return;
            case 'GetInterpolatedProbe':S.write(c,sample(a)?.light||ambient());return;
            case 'CalculateInterpolatedLightAndOcclusionProbes':return batch(a,b,c,param?.startsWith('System.Collections.Generic.List'));
        }
        throw Error('Unsupported LightProbes operation '+name);
    }
    const pending=new Set();
    function release(t){
        if(!t||t.$dead)return;
        t.$dead=true;
        for(const [id,probe] of scenes)if(probe===t)scenes.delete(id);
        if(main===t)main=null;
        if(registrations.delete(t))rebuild(false);
        t.p=[];t.sh=[];t.mask=t.corners=null;
    }
    function destroy(t,immediate){
        if(immediate)release(t);else pending.add(t);
    }
    function tick(){
        for(const t of pending)release(t);
        pending.clear();
        if(async){async=false;rebuild(true)}
    }
    if(!S.doc.scenes)load(null);
    return {call,load,unload,anchor,binding,duplicate,destroy,tick};
}
