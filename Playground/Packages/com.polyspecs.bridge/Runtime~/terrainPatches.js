// A TerrainData shares its normalized height pyramid among all of its
// renderers. Only the display consults per-patch overrides. The public
// getters, height queries and colliders always use the source grid.
function polyTerrainPatches(M,S,{height,slope,hole,vertices,flags,fail,surface}){
    const {v,v2,clamp,copy}=M;
    const grids=new WeakMap(),visible=new Set();
    function create(t){
        let size=(t.n-1)>>4,total=0;
        const levels=[];
        for(;size;size>>=1){
            levels.push({side:size,offset:total});
            total+=size*size;
        }
        const g={levels,count:total,dirty:new Uint8Array(total),revision:0,
            low:new Uint16Array(total),high:new Uint16Array(total),errors:new Float32Array(total)};
        g.dirty.fill(3);
        grids.set(t,g);
        return g;
    }
    function grid(t){return grids.get(t)||create(t)}
    function restore(t,encoded){
        if(!encoded)return;
        const g=create(t),bytes=new Uint8Array(S.adapter.bytes(encoded));
        if(bytes.length!==g.count*8)fail('Invalid terrain patch table');
        const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
        for(let i=0;i<g.count;i++){
            g.low[i]=view.getUint16(8*i,true);
            g.high[i]=view.getUint16(8*i+2,true);
            g.errors[i]=view.getFloat32(8*i+4,true);
            if(g.low[i]>g.high[i]||g.high[i]>vertices||!(g.errors[i]>=0))
                fail('Invalid terrain patch measures');
        }
        g.dirty.fill(0);
    }
    function clone(dst,src){
        const g=grids.get(src);if(!g)return;
        const out=create(dst);
        for(const k of ['low','high','errors','dirty','heightsOverride','errorOverride'])
            if(g[k])out[k]=g[k].slice();
        // A cloned heightmap contains a complete copy of the edited samples.
        if(flags(src))out.dirty.fill(3);
    }
    function edit(t,x,z,w,h){
        const g=grids.get(t);
        if(!g||!w||!h)return;
        g.revision++;
        let x0=Math.max(0,x-2)>>4,z0=Math.max(0,z-2)>>4,x1=(x+w)>>4,z1=(z+h)>>4;
        for(const row of g.levels){
            const s=row.side;
            for(let j=z0;j<Math.min(s,z1+1);j++){
                const k=row.offset+j*s;
                g.dirty.fill(3,k+x0,k+Math.min(s,x1+1));
            }
            x0>>=1;z0>>=1;x1>>=1;z1>>=1;
        }
    }
    function synced(t){
        const g=grids.get(t);
        if(g){g.revision++;g.dirty.fill(3)}
    }
    // A renderable patch always spans 16 cells at the chosen detail level.
    // The error is measured at every omitted source sample against its
    // bilinear interpolation on that coarser grid, in normalized units.
    function residual(t,x0,z0,step){
        if(step===1)return 0;
        const h=t.heights,n=t.n,x1=x0+16*step,z1=z0+16*step;
        let error=0;
        for(let z=z0;z<=z1;z++){
            const dz=z%step,v=dz/step,a=(z-dz)*n,b=dz?a+step*n:a;
            for(let x=x0;x<=x1;x++){
                const dx=x%step;
                if(!(dx||dz))continue;
                const u=dx/step,i=x-dx,j=dx?i+step:i;
                const lo=h[a+i]+u*(h[a+j]-h[a+i]);
                const hi=h[b+i]+u*(h[b+j]-h[b+i]);
                error=Math.max(error,Math.abs(h[z*n+x]-(lo+v*(hi-lo))));
            }
        }
        return error/vertices;
    }
    function index(g,l,x,z){const r=g.levels[l];return r.offset+z*r.side+x}
    function span(t,g,l,x,z,k){
        if(!(g.dirty[k]&1))return;
        let min=vertices,max=0;
        if(!l){
            const h=t.heights;
            for(let j=z*16;j<=z*16+16;j++){
                const start=j*t.n+x*16;
                for(let p=start;p<=start+16;p++){
                    const y=h[p];if(y<min)min=y;if(y>max)max=y;
                }
            }
        }else{
            for(let i=0;i<4;i++){
                const a=x*2+(i&1),b=z*2+(i>>1),c=index(g,l-1,a,b);
                span(t,g,l-1,a,b,c);
                min=Math.min(min,g.low[c]);max=Math.max(max,g.high[c]);
            }
        }
        g.low[k]=min;g.high[k]=max;g.dirty[k]&=~1;
    }
    function pending(t,g,l,x,z){
        const mask=flags(t);
        if(!mask)return false;
        const width=g.levels[0].side;
        for(let j=z<<l;j<(z+1)<<l;j++){
            const begin=j*width+(x<<l);
            for(let i=begin;i<begin+(1<<l);i++)if(mask[i])return true;
        }
        return false;
    }
    function error(t,g,l,x,z,k){
        if(g.dirty[k]&2){
            const step=1<<l;
            g.errors[k]=pending(t,g,l,x,z)?Infinity:residual(t,x*16*step,z*16*step,step);
            g.dirty[k]&=~2;
        }
        return g.errors[k];
    }
    function read(t,extents){
        const g=grid(t),result=new Array(g.count);
        for(let l=0;l<g.levels.length;l++){
            const s=g.levels[l].side;
            for(let z=0;z<s;z++)for(let x=0;x<s;x++){
                const k=index(g,l,x,z);
                if(extents){
                    span(t,g,l,x,z,k);
                    result[k]={$struct:true,$type:'PatchExtents',m_min:Math.fround(g.low[k]/vertices),m_max:Math.fround(g.high[k]/vertices)};
                }else result[k]=error(t,g,l,x,z,k);
            }
        }
        return result;
    }
    function override(t,values,extents){
        const g=grid(t);
        if(values?.length!==g.count){
            S.call('Debug','LogError',null,['Expected '+g.count+' terrain patch '+(extents?'extents':'errors')]);
            return;
        }
        if(extents){
            const pairs=new Float32Array(g.count*2);
            for(let i=0;i<g.count;i++){
                pairs[2*i]=values[i].m_min??0;pairs[2*i+1]=values[i].m_max??0;
            }
            g.heightsOverride=pairs;
        }else g.errorOverride=new Float32Array(values);
        g.revision++;
    }

    // The highest-detail visible parts of a terrain share a single mesh
    // across views. Splits replace a parent with its four children. This
    // caps the tile at 64 patches, even for large or steep source maps.
    const budget=64;
    function views(primary,entries,count){
        const result=[];
        function add(eye,image,mask,planes,pixels){
            if(!eye||!image||!pixels)return;
            result.push({eye,mask,planes,ortho:image.ortho,
                focal:pixels/Math.max(1e-6,image.ortho?image.size:2*Math.tan(image.fov*.5))});
        }
        if(primary)add(primary.eye,primary.image,-1,null,primary.height||S.screen.height);
        for(let i=0;i<count;i++){
            const item=entries[i];
            if(!item?.used||item.info?.hud||item.info?.panelSettings)continue;
            add(item.pose?.p,item.image,item.mask??-1,item.planes,item.height||
                (item.info?S.cameras.pixels(item.info).height:S.screen.height));
        }
        return result;
    }
    function priority(c,g,w,images,t,x,z,l,k){
        if(!images.length)return Infinity;
        const settings=c.settings,low=g.heightsOverride,mag=settings.patchBoundsMultiplier;
        if(!low)span(t,g,l,x,z,k);
        const a=low?low[2*k]:g.low[k]/vertices,b=low?low[2*k+1]:g.high[k]/vertices;
        const side=g.levels[l].side,dx=t.size.x/side,dz=t.size.z/side;
        const py=t.size.y;
        const center=M.add(w.p,M.rotate(w.q,M.mul(w.s,v((x+.5)*dx,(a+b)*.5*py,(z+.5)*dz))));
        const hx=.5*Math.abs(dx*mag.x*w.s.x),hy=.5*Math.abs((b-a)*py*mag.y*w.s.y),hz=.5*Math.abs(dz*mag.z*w.s.z);
        let half=v(hx,hy,hz);
        if(w.q.x||w.q.y||w.q.z){
            const r=M.rotate(w.q,v(hx,0,0)),u=M.rotate(w.q,v(0,hy,0)),f=M.rotate(w.q,v(0,0,hz));
            half=v(Math.abs(r.x)+Math.abs(u.x)+Math.abs(f.x),
                Math.abs(r.y)+Math.abs(u.y)+Math.abs(f.y),Math.abs(r.z)+Math.abs(u.z)+Math.abs(f.z));
        }
        let px=-1;
        for(const view of images){
            if(!(view.mask&(1<<c.$node.layer)))continue;
            if(settings.enableHeightmapLODFrustumCulling&&view.planes&&
               !S.cameras.geometry('TestPlanesAABB',[view.planes,{center,extents:half}]))continue;
            if(view.ortho){px=Math.max(px,view.focal);continue}
            // A conservative distance keeps both eyes and near-plane
            // intersections at the finest detail requested by any view.
            const eye=view.eye;
            const ex=Math.max(0,Math.abs(eye.x-center.x)-half.x);
            const ey=Math.max(0,Math.abs(eye.y-center.y)-half.y);
            const ez=Math.max(0,Math.abs(eye.z-center.z)-half.z);
            px=Math.max(px,view.focal/Math.max(.001,Math.sqrt(ex*ex+ey*ey+ez*ez)));
        }
        if(px<0)return -1;
        if(g.cuts?.[k]===3)return Infinity;
        const e=g.errorOverride?g.errorOverride[k]:error(t,g,l,x,z,k);
        return e*Math.abs(py*w.s.y)*px;
    }

    // Mark mixed solid/hole patches so a flat field with a small cutout
    // is not simplified down to a single unbroken surface.
    function cuts(t,g){
        if(!t.holes.some(Boolean))return null;
        const map=new Uint8Array(g.count),pitch=(t.n-1)>>3;
        for(let l=0;l<g.levels.length;l++){
            const s=g.levels[l].side;
            for(let z=0;z<s;z++)for(let x=0;x<s;x++){
                let kind=0;
                if(l){
                    const i=index(g,l-1,x*2,z*2),j=i+2*s;
                    kind=map[i]|map[i+1]|map[j]|map[j+1];
                }else for(let j=0;j<16&&kind!==3;j++){
                    const i=(z*16+j)*pitch+2*x;
                    const value=t.holes[i]+256*t.holes[i+1];
                    kind|=value===0?1:value===65535?2:3;
                }
                map[index(g,l,x,z)]=kind;
            }
        }
        return map;
    }
    function plan(c,images){
        const t=c.data,g=grid(t),top=g.levels.length-1,leaves=[];
        const s=c.settings,q=S.host?.level;
        const tolerance=Math.max(0,(!s.ignoreQualitySettings&&q?.terrainQualityOverrides&1)?
            (q.terrainPixelError??s.heightmapPixelError):s.heightmapPixelError);
        const finest=clamp(s.heightmapMaximumLOD,0,top);
        const coarsest=Math.max(finest,top-s.heightmapMinimumLODSimplification);
        const w=S.world(c.$node);
        if(g.cuts===undefined)g.cuts=cuts(t,g);
        function append(x,z,l){
            const k=index(g,l,x,z);
            const cost=l<=finest?0:l>coarsest?Infinity:priority(c,g,w,images,t,x,z,l,k);
            const step=1<<l;
            leaves.push({x,z,l,k,step,a:x*16*step,b:z*16*step,cost});
        }
        append(0,0,top);
        while(leaves.length+3<=budget){
            let next=-1,best=tolerance;
            for(let i=0;i<leaves.length;i++){
                const v=leaves[i];
                if(v.cost>best||v.cost===Infinity&&next>=0&&v.l>leaves[next].l){
                    best=v.cost;next=i;
                }
            }
            if(next<0)break;
            const {x,z,l}=leaves[next];
            leaves[next]=leaves[leaves.length-1];leaves.pop();
            for(let j=0;j<4;j++)append(x*2+(j&1),z*2+(j>>1),l-1);
        }
        leaves.sort((a,b)=>a.k-b.k);
        return {g,leaves,key:leaves.map(p=>p.k).join(',')};
    }
    function edges(c,p){
        const side=c.data.n-1,links=[];
        for(let dir=0;dir<4;dir++){
            const n=S.map[c.neighbors[dir]]?.terrain,adj=n?.patchPlan;
            if(!adj||n.data?.n!==c.data.n)continue;
            for(const r of adj.leaves){
                if(r.step===1)continue;
                const end=r.step*16;
                if(dir===0&&r.a+end===side||dir===2&&r.a===0||
                   dir===1&&r.b===0||dir===3&&r.b+end===side)links.push([dir,r]);
            }
        }
        const signature=p.key+'|'+links.map(([d,r])=>d+':'+r.k).join(',');
        return {signature,links};
    }
    function build(c,p,links){
        const t=c.data,m=S.meshes.create(t.name),side=t.n-1,ids=new Map(),tri=m.parts[0].indices;
        const row=new Int32Array(17);
        for(const r of p.leaves){
            if(p.g.cuts?.[r.k]===2)continue;
            const step=r.step,mid=step>>1;
            for(let j=0;j<=16;j++){
                let prev,upLeft;
                for(let i=0;i<=16;i++){
                    const x=r.a+step*i,z=r.b+step*j,k=z*t.n+x;
                    let id=ids.get(k);
                    if(id===undefined){
                        id=m.vertices.length;ids.set(k,id);
                        m.vertices.push(v(x/side*t.size.x,height(t,x,z),z/side*t.size.z));
                        m.uv.push(v2(x/side,z/side));m.normals.push(slope(t,x,z));
                    }
                    const up=row[i];
                    if(i&&j&&!hole(t,x-step+mid,z-step+mid))tri.push(upLeft,prev,id,upLeft,id,up);
                    upLeft=up;prev=id;row[i]=id;
                }
            }
        }
        // Snap intermediate edge vertices onto the coarser line segment.
        // Leave the height field, physics grid and UV coordinates intact.
        // Process coarse edges last at a junction of three patch sizes.
        function line(x,z,dx,dz,step){
            for(let i=0;i<16;i++){
                const lo=height(t,x,z),hi=height(t,x+dx*step,z+dz*step);
                for(let j=1;j<step;j++){
                    const id=ids.get((z+j*dz)*t.n+x+j*dx);
                    if(id!==undefined)m.vertices[id].y=lo+(hi-lo)*j/step;
                }
                x+=dx*step;z+=dz*step;
            }
        }
        for(const {a,b,step} of p.leaves)if(step>1){
            line(a,b,1,0,step);line(a,b+step*16,1,0,step);
            line(a,b,0,1,step);line(a+step*16,b,0,1,step);
        }
        for(const [d,r] of links){
            if(d%2===0)line(d===0?0:side,r.b,0,1,r.step);
            else line(r.a,d===1?side:0,1,0,r.step);
        }
        m.vertexCount=m.vertices.length;
        S.meshes.measure(m);
        return m;
    }
    function dispose(c){
        const m=c.patchView?.mesh;
        c.patchView=c.patchPlan=null;
        if(m&&m!==c.data?.mesh&&!m.users.size)S.meshes.destroy(m);
    }
    function assign(c){
        const p=c.patchPlan,t=c.data;
        const {links,signature}=edges(c,p);
        const prior=c.patchView;
        if(prior?.signature===signature&&prior.g===p.g&&prior.revision===p.g.revision&&
           c.$node.drawMesh?.mesh===prior.mesh)return;
        const base=(t.n-1)/t.steps;
        const shared=p.leaves.every(r=>r.step===base)&&links.every(([,r])=>r.step<=base);
        const mesh=shared?surface(t):build(c,p,links);
        if(c.$node.drawMesh?.mesh!==mesh)S.meshes.assign(c.$node,mesh,false);
        c.patchView={signature,mesh,g:p.g,revision:p.g.revision};
        if(prior&&prior.mesh!==mesh&&prior.mesh!==t.mesh&&!prior.mesh.users.size)S.meshes.destroy(prior.mesh);
    }
    function prepare(primary,entries=[],count=entries.length){
        if(!visible.size)return;
        const images=views(primary,entries,count);
        for(const c of visible){
            const n=c.$node;
            c.patchPlan=(!n.dead&&!n.prefab&&c.$enabled&&n.visible&&c.data&&S.active(n))?plan(c,images):null;
        }
        for(const c of visible)if(c.patchPlan)assign(c);
    }
    function attach(c){
        dispose(c);
        if(c.data){visible.add(c);const g=grids.get(c.data);if(g){g.cuts=undefined;g.revision++}}
        else visible.delete(c);
    }
    function release(c){
        visible.delete(c);
        if(c.patchView&&c.$node.drawMesh?.mesh===c.patchView.mesh)S.meshes.assign(c.$node,null,false);
        dispose(c);
    }

    return {read,override,edit,restore,clone,synced,reset:t=>grids.delete(t),prepare:(...args)=>S.readSpace(()=>prepare(...args)),attach,release};
}
