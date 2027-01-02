// Read alpha from the CPU base mip. Merge identical runs on adjacent
// scanlines and triangulate exactly once per rectangle. Shared boundaries
// disappear from the physics outline, including holes and disjoint islands.
function polySpriteOutline(S,texture,r,extrude,wantPhysics,cutoff=1,sample=null,strict=false){
    const [x,y,w,h]=r,W=texture.sourceWidth??texture.width,H=texture.sourceHeight??texture.height;
    const full=()=>({rects:[[0,0,w,h]],paths:wantPhysics?[[0,0,0,h,w,h,w,0]]:[]});
    if(!w||!h)return {rects:full().rects,paths:[]};
    if(!sample&&!S.pixels?.readable(texture)||!r.every(Number.isInteger)||x<0||y<0||x+w>W||y+h>H){
        if(strict)throw S.exception('Sprite collision requires a pixel-aligned rect within its texture');
        return full();
    }
    // Decode only the selected region. Scanning a packed icon must not
    // allocate or transcode an entire 4K atlas.
    const pixel=sample?null:S.pixels.prepare(texture),base=pixel?.levels[0],{data,format}=pixel||{};
    const alpha=sample||(i=>format===4||format===14?data[base.offset+4*i+3]:format===5?data[base.offset+4*i]:
        format===1?data[base.offset+i]:S.pixels.fmt.q8(S.pixels.fmt.read(pixel,base,i).a));
    let faint=false;
    const rects=[];
    // A difference array dilates runs without a second copy of the texture.
    const radius=Math.min(Math.max(0,extrude|0),Math.max(w,h));
    const span=new Int32Array(w+1);
    function scan(j,by){
        if(j<0||j>=h)return;
        for(let i=0,k=(y+j)*W+x;i<w;i++,k++){
            const a=alpha(k);
            if(!a)continue;
            if(a<cutoff){faint=true;continue}
            span[Math.max(0,i-radius)]+=by;
            span[Math.min(w,i+1+radius)]-=by;
        }
    }
    for(let i=0;i<radius;i++)scan(i,1);
    let old=new Map();
    for(let j=0;j<h;j++){
        scan(j+radius,1);scan(j-radius-1,-1);
        let n=0,left=0;
        const row=new Map();
        for(let i=0;i<=w;i++){
            const prev=n;n+=span[i];
            if(n&&!prev)left=i;
            if(n||!prev)continue;
            const key=left*(w+1)+i;
            let rect=old.get(key);
            if(rect)rect[3]=j+1;
            else{
                if(rects.length>=16383){
                    if(strict)throw S.exception('Sprite silhouette exceeds 16383 scan rectangles');
                    return full();
                }
                rect=[left,j,i,j+1];rects.push(rect);
            }
            row.set(key,rect);
        }
        old=row;
    }
    if(!rects.length)return {rects:full().rects,paths:[],faint};
    if(!wantPhysics)return {rects,paths:[]};
    // Split collinear edges at all endpoints before cancellation, avoiding
    // a quadratic Boolean union for pixel art with many narrow scanlines.
    const lines=[new Map(),new Map()],width=w+1;
    function edge(axis,c,a,b){
        let m=lines[axis].get(c);
        if(!m){m=new Map();lines[axis].set(c,m)}
        m.set(a,(m.get(a)||0)+1);m.set(b,(m.get(b)||0)-1);
    }
    for(const [l,b,r,t] of rects){
        edge(0,t,l,r);edge(0,b,r,l);edge(1,l,b,t);edge(1,r,t,b);
    }
    const next=new Map();
    for(let axis=0;axis<2;axis++){
        for(const [c,delta] of lines[axis]){
            let prev,sign=0;
            for(const u of Array.from(delta.keys()).sort((a,b)=>a-b)){
                const point=axis?u*width+c:c*width+u;
                if(sign){
                    const a=sign>0?prev:point,b=sign>0?point:prev;
                    const targets=next.get(a);
                    if(targets)targets.push(b);
                    else next.set(a,[b]);
                }
                sign+=delta.get(u);prev=point;
            }
        }
    }
    const paths=[];
    for(const start of next.keys()){
        const path=[];
        let at=start,last=null;
        do{
            const targets=next.get(at);
            if(!targets?.length)throw S.exception('Open edge in generated sprite outline');
            // At a shared corner follow the right-hand turn. Two diagonally
            // touching pixels belong to separate contours.
            let i=0;
            if(targets.length>1&&last!==null){
                const dx=at%width-last%width,dy=Math.floor(at/width)-Math.floor(last/width);
                const right=targets.findIndex(t=>dx*(Math.floor(t/width)-Math.floor(at/width))-
                    dy*(t%width-at%width)<0);
                if(right>=0)i=right;
            }
            const to=targets[i];
            if(targets.length===1)next.delete(at);else targets.splice(i,1);
            if(last===null||Math.sign(at-last)!==Math.sign(to-at)||(Math.abs(at-last)>=width)!==(Math.abs(to-at)>=width))
                path.push(at%width,Math.floor(at/width));
            last=at;at=to;
        }while(at!==start);
        if(path.length>=6)paths.push(path);
        if(next.has(start)){const left=next.get(start);next.delete(start);next.set(start,left)}
    }
    return {rects,paths,faint};
}

// Most tight sprites have a few nearly convex islands. Build a separate
// monotone hull for each. The original texture clips transparent texels,
// including holes. Fall back to disjoint strips for deep concavities or
// overlapping hull bounds so translucent pixels are never drawn twice.
function polySpriteHulls(paths){
    if(!paths.length||paths.length>128)return null;
    const points=[],indices=[],boxes=[];
    const turn=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
    const extend=(chain,p)=>{
        while(chain.length>1&&turn(chain[chain.length-2],chain[chain.length-1],p)<=0)
            chain.pop();
        chain.push(p);
    };
    for(const path of paths){
        let area=0;
        for(let i=0,j=path.length-2;i<path.length;j=i,i+=2)
            area+=path[j]*path[i+1]-path[i]*path[j+1];
        if(area>=0)continue;
        const vertices=[];
        let bottom=Infinity,top=-Infinity;
        for(let i=0;i<path.length;i+=2){
            const y=path[i+1];
            vertices.push({x:path[i],y});
            bottom=Math.min(bottom,y);top=Math.max(top,y);
        }
        vertices.sort((a,b)=>a.x-b.x||a.y-b.y);
        const last=vertices.length-1,left=vertices[0].x,right=vertices[last].x;
        if(boxes.some(b=>bottom<b.top&&top>b.bottom&&left<b.right&&right>b.left))return null;
        boxes.push({left,right,top,bottom});
        const a=[],b=[];
        for(let i=0;i<=last;i++){
            extend(a,vertices[i]);
            extend(b,vertices[last-i]);
        }
        a.pop();b.pop();
        const hull=a.concat(b);
        let extent=0;
        for(let j=2;j<hull.length;j++)extent+=turn(hull[0],hull[j-1],hull[j]);
        if(!extent||extent>1.4*-area||points.length/2+hull.length>65535)return null;
        const offset=points.length/2;
        for(const p of hull)points.push(p.x,p.y);
        for(let j=2;j<hull.length;j++)indices.push(offset,offset+j,offset+j-1);
    }
    return indices.length?{points,indices}:null;
}

// The runtime and imported sprite tables share the same handle space.
// Keep render and UI geometry separate. One is in pivot-relative metres,
// the other is normalized to the widget rectangle.
function polySpriteAssets(M,S){
    const {sprites,texture}=S.visual;
    const meshes=S.doc.meshes||(S.doc.meshes=Object.create(null));
    const callbacks=new WeakMap(),unique=new WeakMap(),records=new WeakMap();
    let serial=0;
    const fail=(message,type='System.ArgumentException')=>{throw S.exception(message,type)};
    const valid=x=>x&&!x.$dead?x:null;
    const required=(x,what)=>x??fail(what,'System.ArgumentNullException');
    const f=Math.fround;
    const rect=([x,y,width,height])=>({x,y,width,height});
    function points(flat){
        const out=[];
        for(let i=0;i<flat.length;i+=2)out.push(S.fv2(flat[i],flat[i+1]));
        return out;
    }
    function flatten(list){
        const out=[];
        for(const p of list){
            if(!Number.isFinite(p?.x)||!Number.isFinite(p.y))fail('Non-finite sprite vertex');
            out.push(f(p.x),f(p.y));
        }
        return out;
    }
    function local(s,p){
        return p.map((x,i)=>f((x-s.pivot[i&1])/s.ppu));
    }
    function simplifyMask(p,tolerance){
        // Split a closed path at its farthest point, then simplify each
        // chain separately. Keep winding and discard no complete island.
        const n=p.length/2;
        if(n<=4||tolerance<=0)return p;
        const x=i=>p[i%n*2],y=i=>p[i%n*2+1];
        let far=0,peak=0;
        for(let i=1;i<n;i++){
            const d=(x(i)-x(0))**2+(y(i)-y(0))**2;
            if(d>peak){peak=d;far=i}
        }
        if(!far)return p;
        const stack=[0,far,far,n],keep=new Uint8Array(n);
        keep[0]=keep[far]=1;
        let visits=0;
        while(stack.length){
            const b=stack.pop(),a=stack.pop(),u=x(a),v=y(a),dx=x(b)-u,dy=y(b)-v;
            const scale=dx*dx+dy*dy;
            let index=0,best=tolerance*tolerance;
            for(let j=a+1;j<b;j++){
                if(++visits>1000000)return p;
                const h=x(j)-u,k=y(j)-v;
                const t=scale?Math.max(0,Math.min(1,(dx*h+dy*k)/scale)):0;
                const d=(h-t*dx)**2+(k-t*dy)**2;
                if(d>best){index=j;best=d}
            }
            if(index){keep[index]=1;stack.push(a,index,index,b)}
        }
        const out=[];
        for(let i=0;i<n;i++)if(keep[i])out.push(x(i),y(i));
        return out.length>=6?out:p;
    }
    function colliderPaths(s,detail=.25,tolerance=200,holes=true,useOutlines=true){
        required(valid(s),'Sprite');
        if(useOutlines&&s.outlines?.length)return s.outlines.map(p=>p.slice());
        const tex=required(valid(texture(s.texture)),'Sprite texture');
        if(!Number.isFinite(detail))fail('Invalid sprite detail');
        let sample,source=tex;
        const alpha=tex.spriteAlpha;
        if(alpha&&!tex.data){
            source={sourceWidth:alpha.width,sourceHeight:alpha.height};
            if(alpha.block){
                const block=S.doc.pixelBlocks?.[alpha.block];
                if(!block)fail('Missing sprite alpha block');
                let bytes=new Uint8Array(S.adapter.bytes(block));
                const n=alpha.width*alpha.height;
                if(bytes.length!==n)bytes=polyInflate(bytes,n);
                sample=i=>bytes[i];
            }else sample=()=>alpha.fill;
        }else if(!S.pixels?.readable(tex)){
            fail('Sprite outline generation requires an exported alpha mask or readable pixels','UnityException');
        }
        const cutoff=Math.max(1,Math.min(255,tolerance+1));
        const outline=polySpriteOutline(S,source,s.rect,0,true,cutoff,sample,true);
        const paths=[],error=(1-Math.min(1,Math.max(0,detail)))*Math.min(2,Math.max(s.rect[2],s.rect[3])/48);
        function area(path){
            let sum=0;
            for(let j=0,k=path.length-2;j<path.length;k=j,j+=2)
                sum+=path[k]*path[j+1]-path[k+1]*path[j];
            return sum;
        }
        function contains(path,x,y){
            let inside=false;
            for(let j=0,k=path.length-2;j<path.length;k=j,j+=2){
                const a=path[k+1],b=path[j+1];
                if((a>y)!==(b>y)&&x<path[k]+(y-a)/(b-a)*(path[j]-path[k]))inside=!inside;
            }
            return inside;
        }
        function append(contour){
            const path=simplifyMask(contour,error),p=[];
            for(let j=path.length-2;j>=0;j-=2)p.push(path[j],path[j+1]);
            paths.push(local(s,p));
        }
        const inner=[];
        for(const contour of outline.paths){
            if(area(contour)<0)append(contour);
            else if(holes)inner.push(contour);
        }
        // Unity's inner silhouette follows the inside of the transparent
        // border pixels. Dilate opaque runs one texel, and keep only holes
        // that were already enclosed. Closing a narrow gap must not cut a
        // new, spurious island out of the polygon.
        if(inner.length){
            const inset=polySpriteOutline(S,source,s.rect,1,true,cutoff,sample,true);
            for(const path of inset.paths){
                if(area(path)<=0)continue;
                let left=Infinity,right=-Infinity,low=Infinity,high=-Infinity;
                for(let i=0;i<path.length;i+=2){
                    left=Math.min(left,path[i]);right=Math.max(right,path[i]);
                    low=Math.min(low,path[i+1]);high=Math.max(high,path[i+1]);
                }
                if(right-left<2||high-low<2)continue;
                if(inner.some(p=>contains(p,path[0],path[1])))append(path);
            }
        }
        return paths;
    }
    function geometry(s){
        const def=meshes[s.mesh];
        if(!def)fail('Missing sprite mesh','UnityException');
        return def.runtime||polyDecode(def,S.adapter.bytes);
    }
    function vertices(s,uv){
        const exact=uv?s.uvPoints:s.vertexPoints;
        if(exact)return points(exact);
        const {vertices:data}=geometry(s),out=[];
        for(let i=uv?6:0;i<data.length;i+=8)out.push(S.fv2(data[i],data[i+1]));
        return out;
    }
    function users(s,remove){
        for(const n of S.nodes){
            if(n.dead)continue;
            if(n.sprite===s)S.visual.sprite(n,remove?-1:s.index);
            if(n.kind==='UI.Image'&&n.ui){
                const u=n.ui;
                if(u.sprite===s.index||u.overrideSprite===s.index){
                    if(remove&&u.sprite===s.index)S.ui?.pictures?.assign(n,null,false);
                    if(remove&&u.overrideSprite===s.index)S.ui?.pictures?.assign(n,null,true);
                    u.rebuild=true;
                }
            }
        }
    }
    function retire(s){
        if(!s.runtimeMesh)return;
        delete meshes[s.mesh];
        if(s.quad)delete meshes[s.quad];
        delete s.runtimeMesh;
    }
    function install(s,runtime,quad){
        const id=':runtime-sprite:'+(++serial);
        retire(s);
        s.mesh=id;s.quad=id+'-ui';s.runtimeMesh=true;
        meshes[id]={runtime};
        meshes[s.quad]={runtime:{vertices:quad,indices:runtime.indices}};
        delete s.vertexPoints;delete s.uvPoints;delete s.streams;delete s.incomplete;
        delete s.joints;delete s.boneNames;delete s.originJoint;
    }
    function place(s,xy,indices,uvs){
        if(xy.length<6||xy.length>131070||xy.length%2||!indices.length||indices.length%3||
            indices.some(j=>!Number.isInteger(j)||j<0||2*j>=xy.length))fail('Bad sprite geometry');
        const [rx,ry,w,h]=s.rect,tex=valid(texture(s.texture)),ppu=s.ppu;
        if(!tex&&(!s.geometrySprite||s.texture))fail('Missing sprite texture','UnityException');
        const tw=tex?.sourceWidth??tex?.width??(w||1),th=tex?.sourceHeight??tex?.height??(h||1);
        const vertices=[],quad=[];
        let l=Infinity,b=Infinity,r=-Infinity,t=-Infinity;
        for(let i=0;i<xy.length;i+=2){
            const x=xy[i],y=xy[i+1];
            // Geometry-only sprites have no texel space. Unity exposes
            // zero UVs until the caller supplies an explicit stream.
            const u=uvs?uvs[i]:tex?f((rx+x)/tw):0,v=uvs?uvs[i+1]:tex?f((ry+y)/th):0;
            const xx=f((x-s.pivot[0])/ppu),yy=f((y-s.pivot[1])/ppu);
            vertices.push(xx,yy,0,0,0,1,u,v);
            quad.push(w?f(x/w-.5):0,h?f(y/h-.5):0,0,0,0,1,u,v);
            l=Math.min(l,xx);r=Math.max(r,xx);b=Math.min(b,yy);t=Math.max(t,yy);
        }
        S.spriteStreams?.release(s);
        install(s,{vertices,indices},quad);
        s.center=[f((l+r)*.5),f((b+t)*.5),0];s.size=[f(r-l),f(t-b),f(.2)];
    }
    // The internal Rect overload takes a canvas in pixels. An optional
    // texture supplies paint data and can be much smaller than the canvas.
    // Unity supplies the geometry and explicit atlas UVs after construction.
    function createGeometry([area,pivot,ppu,texture]){
        const {x,y,width:w,height:h}=area;
        if(![x,y,w,h,pivot.x,pivot.y,ppu].every(Number.isFinite)||w<0||h<0)fail('Invalid sprite rectangle');
        if(ppu<=0)fail('pixelsPerUnit must be positive');
        const s={$type:'Sprite',name:'',texture:valid(texture)?.id??null,runtimeSprite:true,geometrySprite:true,
            rect:[x,y,w,h],pivot:[f(pivot.x*w),f(pivot.y*h)],ppu,uv:[1,1,0,0],outer:[0,0,1,1]};
        place(s,[0,h,w,h,0,0,w,0],[0,1,2,2,1,3]);
        return S.visual.addSprite(s);
    }
    function create(args){
        const [tex,area,pivot,ppu=100,extrude=0,mode=1,border,fallback,extra]=args;
        if(!valid(tex))return null;
        const W=tex.sourceWidth??tex.width,H=tex.sourceHeight??tex.height;
        const {x,y,width:w,height:h}=area;
        if(![x,y,w,h,pivot.x,pivot.y,ppu,W,H].every(Number.isFinite)||
            x+w>W||y+h>H)fail('Sprite rectangle must be inside the texture');
        if(ppu<=0)fail('pixelsPerUnit must be positive');
        const edges=border?[border.x,border.y,border.z,border.w]:[0,0,0,0];
        if(!edges.every(Number.isFinite))fail('Invalid sprite border');
        const s={$type:'Sprite',name:'',texture:tex.id,runtimeSprite:true,
            rect:[x,y,w,h],pivot:[f(pivot.x*w),f(pivot.y*h)],ppu,uv:[f(w/W),f(h/H),f(x/W),f(y/H)]};
        const invW=f(1/W),invH=f(1/H);
        s.outer=[f(x*invW),f(y*invH),f(f(x+w)*invW),f(f(y+h)*invH)];
        if(edges.some(z=>z!==0)){
            s.border=edges;
            s.inner=[f(f(x+edges[0])*invW),f(f(y+edges[1])*invH),f(f(f(x+w)-edges[2])*invW),f(f(f(y+h)-edges[3])*invH)];
        }
        if(extra){
            s.secondary=extra.map(item=>{
                if(item?.texture===tex)fail('A secondary texture must differ from the sprite texture');
                if(item?.name==='_MaskTex')s.mask=item.texture?.id;
                if(item?.name==='_NormalMap')s.normal=item.texture?.id;
                return [item?.name||'',item?.texture?.id||null];
            });
        }
        const tight=mode===1&&w>=32&&h>=32&&!edges.some(Boolean);
        // Texture filtering can sample beyond the visible texel. Keep a
        // margin inside the sprite rect and handle physics independently
        // of mesh extrusion. Very faint pixels can still tint the image.
        let outline=null;
        if(fallback&&w>0&&h>0){
            outline=polySpriteOutline(S,tex,s.rect,2,true,201);
            s.outlines=outline.paths.map(path=>{
                const p=[];
                for(let i=path.length-2;i>=0;i-=2)p.push(path[i],path[i+1]);
                return local(s,p);
            });
        }
        const radius=Math.max(2,extrude+1);
        if(tight&&(!outline||outline.faint||radius!==2))
            outline=polySpriteOutline(S,tex,s.rect,radius,true);
        const hull=tight&&polySpriteHulls(outline.paths);
        if(hull)place(s,hull.points,hull.indices);
        else{
            const coords=[],indices=[];
            for(const [l,b,r,t] of tight?outline.rects:[[0,0,w,h]]){
                const i=coords.length/2;
                coords.push(l,t,r,t,l,b,r,b);indices.push(i,i+1,i+2,i+2,i+1,i+3);
            }
            place(s,coords,indices);
        }
        // Sprite bounds span the source rectangle even for a tight mesh.
        s.center=[f((w*.5-s.pivot[0])/ppu),f((h*.5-s.pivot[1])/ppu),0];
        s.size=[f(w/ppu),f(h/ppu),f(.2)];
        return S.visual.addSprite(s);
    }
    function attachments(s){
        if(records.has(s))return records.get(s);
        const a=(s.objects||[]).map(ref=>ref?S.decode(ref):null);
        records.set(s,a);return a;
    }
    function copy(out,items,convert){
        required(out,'Output array required');
        const count=Math.min(out.length,items.length);
        for(let j=0;j<count;j++)out[j]=convert(items[j]);
        return count;
    }
    function clone(s,instantiate=true){
        const next={...s,sourceIndex:s.sourceIndex??s.index,runtimeSprite:true};
        if(instantiate)next.name=s.name+'(Clone)';
        delete next.runtimeMesh;
        if(s.runtimeMesh){
            const id=':runtime-sprite:'+(++serial);
            next.mesh=id;next.runtimeMesh=true;
            if(s.quad){
                next.quad=id+'-ui';
                meshes[next.quad]=meshes[s.quad];
            }
            // The backing arrays are immutable. An override installs new
            // references and retires only the modified sprite's handles.
            meshes[next.mesh]=meshes[s.mesh];
        }
        S.spriteStreams?.clone(s,next);
        records.set(next,attachments(s).slice());
        return S.visual.addSprite(next);
    }
    function dispose(s,unload=false){
        if(!s||s.$dead||s.$type!=='Sprite')return;
        if(!s.runtimeSprite&&!unload)fail('Cannot destroy an imported Sprite','UnityException');
        retire(s);
        if(sprites[s.index]===s)delete sprites[s.index];
        S.spriteBlend?.release(s);
        S.spriteStreams?.release(s);
        records.delete(s);s.$dead=true;
        users(s,true);
    }
    function observe(name,x,fn){
        if(!fn)return;
        const set=S.combine(callbacks.get(x),fn,name==='UnregisterSpriteChangeCallback');
        if(set)callbacks.set(x,set);
        else callbacks.delete(x);
    }
    function change(n){
        const component=n.components?.SpriteRenderer;
        if(component){
            const listeners=callbacks.get(component);
            if(listeners)S.broadcast(listeners,[component]);
        }
    }
    function secondary(name,x,args){
        const a=x||args[0],b=x?args[0]:args[1];
        if(name==='GetHashCode'){
            let value=0;
            const key=a?.name||'';
            for(let i=0;i<key.length;i++)value=(Math.imul(value,31)+key.charCodeAt(i))|0;
            const t=valid(a?.texture);
            if(t&&!unique.has(t))unique.set(t,++serial);
            return value^(t?unique.get(t):0);
        }
        const equal=!!a&&!!b&&a.name===b.name&&valid(a.texture)===valid(b.texture);
        return +(name==='op_Inequality'?!equal:equal);
    }
    function call(name,s,args){
        const [a,b]=args;
        switch(name){
            case 'Create':return create(args);
            case 'GetBlendShapeBuffer':case 'get_blendShapeCount':case 'GetBlendShapeIndex':case 'GetBlendShapeName':
            case 'GetBlendShapeFrameCount':case 'GetBlendShapeFrameWeight':case 'GetBlendShapeFrameVertexCount':
            case 'GetBlendShapeFrame':case 'AddBlendShape':case 'AddBlendShapeFrame':
            case 'UpdateBlendShapeFrame':case 'ClearBlendShapes':
                return S.spriteBlend.call(name,s,args);
            case 'GetPadding':return M.q(...(s.padding||[0,0,0,0]));
            case 'GetInnerUVs':case 'GetOuterUVs':{
                const [du,dv,u,w]=s.uv||[1,1,0,0];
                const value=name==='GetInnerUVs'?s.inner||s.outer:s.outer;
                return value?M.q(...value):M.q(u,w,f(u+du),f(w+dv));
            }
            case 'get_textureRect':
                if(s.packed&&!s.packingMode)fail('Tightly packed sprite has no rectangular region','UnityException');
                return rect(s.textureRect||s.rect);
            case 'get_textureRectOffset':return S.fv2(...(s.textureOffset||[0,0]));
            case 'get_packed':return +!!s.packed;
            case 'get_packingMode':return s.packingMode??0;
            case 'get_packingRotation':return s.packingRotation??0;
            case 'get_spriteAtlasTextureScale':return s.atlasScale??1;
            case 'get_associatedAlphaSplitTexture':return valid(texture(s.alphaSplit));
            case 'get_vertices':return S.spriteStreams?S.spriteStreams.read(s,0):vertices(s,false);
            case 'get_uv':return S.spriteStreams?S.spriteStreams.read(s,4):vertices(s,true);
            case 'get_triangles':return S.spriteStreams?S.spriteStreams.read(s,'indices'):Array.from(geometry(s).indices);
            case 'OverrideGeometry':{
                const xy=flatten(required(a,'Sprite vertices'));
                const ids=Array.from(required(b,'Sprite triangles'));
                place(s,xy,ids);
                S.spriteBlend?.geometryChanged(s,xy.length/2);
                users(s,false);return;
            }
            case 'GetPhysicsOutlineCount':case 'GetPhysicsShapeCount':return s.outlines?.length||0;
            case 'GetPhysicsOutline':case 'GetPhysicsShape':
            case 'GetPhysicsOutlinePointCount':case 'GetPhysicsShapePointCount':{
                const path=s.outlines?.[a];
                if(!path)fail('Invalid sprite shape index','System.IndexOutOfRangeException');
                if(name.endsWith('PointCount'))return path.length/2;
                if(args.length===1&&name==='GetPhysicsOutline')
                    return S.spans('System.ReadOnlySpan`1','.ctor',null,[points(path)],'Vector2');
                required(b,'Sprite shape destination');
                b.length=0;b.$version=(b.$version||0)+1;
                for(let k=0;k<path.length;k+=2)b.push(S.fv2(path[k],path[k+1]));
                return b.length;
            }
            case 'OverridePhysicsOutline':case 'OverridePhysicsShape':{
                const paths=required(a,'Sprite shape paths').map(row=>{
                    required(row,'Sprite shape');
                    if(row.length<3)fail('Each physics shape needs at least three points');
                    // Override accepts Sprite.rect pixels. Both List<T>
                    // and span reads return pivot-relative sprite units.
                    return local(s,flatten(row));
                });
                s.outlines=paths;
                delete s.collision;delete s.collisionDelaunay;
                return;
            }
            case 'GetSecondaryTextureCount':return s.secondary?.length||0;
            case 'GetSecondaryTextures':return copy(a,s.secondary||[],([name,id])=>({
                $type:'SecondarySpriteTexture',name,texture:valid(texture(id))}));
            case 'GetScriptableObjectsCount':return attachments(s).length;
            case 'GetScriptableObjects':return copy(a,attachments(s),valid);
            case 'AddScriptableObject':{
                const objects=attachments(s);
                required(valid(a),'ScriptableObject');
                if(objects.includes(a))return 0;
                objects.push(a);return 1;
            }
            case 'RemoveScriptableObjectAt':{
                const objects=attachments(s);
                if(a<0||a>=objects.length)return 0;
                objects.splice(a,1);return 1;
            }
            case 'SetScriptableObjectAt':{
                const objects=attachments(s);
                required(valid(a),'ScriptableObject');
                if(b<0||b>=objects.length||objects.some((o,i)=>o===a&&i!==b))return 0;
                objects[b]=a;return 1;
            }
            default:throw S.exception('Unknown sprite operation '+name);
        }
    }
    let defaultMaterial;
    function addRenderer(n){
        if(n.components.SpriteRenderer||n.kind&&n.components[n.kind]&&S.component(n,'Renderer'))
            fail("This GameObject already has a renderer",'UnityEngine.UnityException');
        if(!defaultMaterial||defaultMaterial.$dead)
            defaultMaterial=S.visual.asset({name:'Sprites-Default',transparent:true,color:[1,1,1,1]});
        const renderer=S.attach(n,'SpriteRenderer');
        n.kind='SpriteRenderer';n.visible=true;
        n.sprite=null;n.flipX=false;n.flipY=false;n.sortPivot=false;
        n.order=n.sortLayer=0;n.renderingLayerMask=1;
        n.bounds={center:[0,0,0],size:[0,0,0]};
        n.parts=[{color:M.color(1,1,1,1),transparent:true}];
        // Sprite tint, sprite texture and material tint have independent lifetimes.
        n.paint={layout:'sprite'};n.paintParts=[n.paint];
        S.visual.setMaterial(n.paint,defaultMaterial,false);
        return renderer;
    }
    // Preserve one object per imported atlas, even if it is reached via
    // serialized fields, named locations and an untyped object handle.
    const atlases=[];
    function atlas(index){
        const raw=S.doc.spriteAtlases?.[index];
        if(!raw)return null;
        if(!atlases[index])atlases[index]={$type:'U2D.SpriteAtlas',name:raw.name,tag:raw.tag,
            variant:raw.variant,ids:raw.sprites,members:new Set(raw.sprites)};
        return atlases[index];
    }
    function atlasCall(name,x,args){
        const [a,b]=args;
        if(name==='.ctor')return {$type:'U2D.SpriteAtlas',name:'',tag:'',ids:[],members:new Set()};
        if(!x||x.$dead)fail('SpriteAtlas is missing','MissingReferenceException');
        switch(name){
            case 'get_isVariant':return +!!x.variant;
            case 'get_spriteCount':return x.ids.length;
            case 'get_tag':return x.tag;
            case 'CanBindTo':return +(!!a&&!a.$dead&&a.$type==='Sprite'&&x.members.has(a.sourceIndex??a.index));
            case 'GetSprite':
                for(const id of x.ids)if(sprites[id]?.name===a)return clone(sprites[id],false);
                return null;
            case 'GetSprites':{
                required(a,'Output array required');
                let count=0;
                for(const id of x.ids){
                    if(count===a.length)break;
                    const item=sprites[id];
                    if(item&&(b==null||item.name===b))a[count++]=clone(item,false);
                }
                return count;
            }
        }
        throw Error('Unknown SpriteAtlas call '+name);
    }
    return {call,createGeometry,clone,atlas,atlasCall,dispose,observe,change,secondary,geometry,install,users,colliderPaths,addRenderer};
}
