// The generated vertices, panel collider and ray targets share a chain
// of element-local bends. Coordinates at the public mesh API are panel
// points in x and y, and world units in z on a world-space panel.
function polyPanelCurves(M,S,worldMatrix,write){
    const {v,copy,dot,sub,cross,scale,add,clamp}=M;
    const cache=new WeakMap(),f=Math.fround;
    const angle=(value=0,unit=0)=>({$type:'UIElements.Angle',$struct:true,value,unit});
    const curvature=(x,y,none=false)=>({$type:'UIElements.Curvature',$struct:true,
        m_X:x||angle(),m_Y:y||angle(),m_IsNone:+none});
    const unpack=value=>Array.isArray(value)?
        (value.length?curvature(angle(value[0],value[1]),angle(value[2],value[3])):curvature(null,null,true)):
        value?.keyword?curvature(null,null,true):value;
    function parse(list){
        if(!list.length||list.length>2)return;
        if(list.length===1&&list[0][1]==='none')return {unityCurvature:[]};
        const parts=[];
        for(const [kind,value,unit] of list){
            if(kind===3&&unit>=5&&unit<=8)parts.push(value,unit-5);
            else if(value===0&&(kind===2||kind===3))parts.push(0,0);
            else return;
        }
        if(parts.length===2)parts.push(0,0);
        return {unityCurvature:parts};
    }
    const resolved=e=>unpack(e.style.unityCurvature??e.raw.unityCurvature)??curvature(null,null,true);
    function style(e,get,computed,value){
        const k='unityCurvature';
        if(computed)return copy(resolved(e));
        if(get){
            const inline=Object.prototype.hasOwnProperty.call(e.style,k);
            const c=inline&&e.style[k];
            return {$type:'UIElements.StyleCurvature',$struct:true,
                m_Value:c&&!c.keyword?copy(unpack(c)):curvature(),m_Keyword:c?c.keyword||0:1};
        }
        const keyword=value.m_Keyword||0;
        return write(e,k,keyword?{keyword}:copy(value.m_Value||curvature()));
    }
    function radians(a){
        if(!a?.value||!Number.isFinite(a.value))return 0;
        return f(a.value*[Math.PI/180,Math.PI/200,1,2*Math.PI][a.unit||0]);
    }
    const matrix=(name,x,...args)=>S.values.call('Matrix4x4',name,x,args);
    const inverse=m=>matrix('get_inverse',m);
    const times=(a,b)=>matrix('op_Multiply',null,a,b);
    const point=(m,p)=>v(m.m00*p.x+m.m01*p.y+m.m02*p.z+m.m03,
        m.m10*p.x+m.m11*p.y+m.m12*p.z+m.m13,m.m20*p.x+m.m21*p.y+m.m22*p.z+m.m23);
    const segments=a=>Math.min(32,Math.max(1,Math.ceil(f(f(a*57.29578)/5))));
    function shape(e){
        const pixels=e?.panel?.document?.space?.pixels;
        if(!pixels||!e.node)return null;
        const {width:w,height:h}=e.bounds;
        if(!(w>0&&h>0))return null;
        let key,chain,base,current,spanX=0,spanY=0;
        for(let parent=e;parent;parent=parent.parent){
            const spec=unpack(parent.style.unityCurvature??parent.raw.unityCurvature);
            if(!spec||spec.m_IsNone)continue;
            const x=radians(spec.m_Y),y=radians(spec.m_X);
            if(x===0&&y===0)continue;
            const {width,height}=parent.bounds;
            if(!key){
                key=[w,h,pixels];chain=[];
                base=current=worldMatrix(e);
            }
            const m=parent===e?base:worldMatrix(parent);
            const into=parent===e?null:times(inverse(m),current);
            const offset=parent===e?null:times(inverse(m),base);
            spanX+=Math.abs(x)*(offset?Math.hypot(offset.m00,offset.m10,offset.m20):1)*w/(width||1);
            spanY+=Math.abs(y)*(offset?Math.hypot(offset.m01,offset.m11,offset.m21):1)*h/(height||1);
            key.push(width,height,x,y);
            if(into)key.push(into.m00,into.m01,into.m02,into.m03,into.m10,into.m11,into.m12,into.m13,
                into.m20,into.m21,into.m22,into.m23);
            chain.push({into,width,height,x,y});current=m;
        }
        if(!key)return null;
        const old=cache.get(e);
        if(old&&old.key.length===key.length&&key.every((n,i)=>n===old.key[i]))return old;
        const back=current===base?null:times(inverse(base),current);
        const item={key,w,h,pixels,back,chain,nx:segments(spanX),ny:segments(spanY)};
        cache.set(e,item);
        return item;
    }
    // A circular arc preserves the length along the surface. Unity's
    // renderer uses short polynomial approximations inside a quarter turn.
    function arc(value,extent,sweep,out){
        if(!sweep||!(extent>0)){out.sag=0;return value}
        const radius=f(extent/sweep),a=f(f(f(value/extent)-.5)*sweep),b=f(a*a);
        const wide=Math.abs(a)>Math.PI*.5-1e-6;
        const sin=wide?Math.sin(a):f(a*f(1+b*f(-1/6+b*f(1/120-b/5040))));
        const cos=wide?Math.cos(a):f(1+b*f(-.5+b*f(1/24-b/720)));
        out.sag=f(radius*f(1-cos));
        return f(extent*.5+radius*sin);
    }
    function bend(info,p){
        let depth=0;
        const tmp={};
        for(const a of info.chain){
            if(a.into)p=point(a.into,p);
            const x=arc(p.x,a.width,a.x,tmp),u=tmp.sag;
            const y=arc(p.y,a.height,a.y,tmp),vSag=tmp.sag;
            const sag=f((u*vSag<0?u+vSag:Math.sign(u+vSag)*Math.hypot(u,vSag))/info.pixels);
            depth=f(depth-sag);
            p=v(x,y,f(p.z-sag));
        }
        const flat=info.back?point(info.back,p):p;
        return v(f(flat.x),f(flat.y),depth);
    }
    function grid(info){
        if(info.points)return info.points;
        const nx=Math.min(12,info.nx),ny=Math.min(12,info.ny),points=[];
        for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
            const p=bend(info,v(info.w*i/nx,info.h*j/ny));
            points.push(v(p.x-info.w*.5,info.h*.5-p.y,p.z*info.pixels));
        }
        return info.points=points;
    }
    function pick(n,origin,direction,touch){
        const e=n.element,info=shape(e);
        if(!info)return;
        const points=grid(info),nx=Math.min(12,info.nx),ny=Math.min(12,info.ny);
        const o=S.project(n,origin,true),dir=S.project(n,direction,true,true);
        let best=Infinity,selected;
        function test(i,j,k){
            const a=points[i],u=sub(points[j],a),vEdge=sub(points[k],a);
            const p=cross(dir,vEdge),det=dot(u,p);
            if(Math.abs(det)<1e-8)return;
            const offset=sub(o,a),s=dot(offset,p)/det;
            if(s< -1e-7||s>1.0000001)return;
            const q=cross(offset,u),t=dot(dir,q)/det;
            if(t< -1e-7||s+t>1.0000001)return;
            const distance=dot(vEdge,q)/det;
            if((!touch&&distance<0)||Math.abs(distance)>=best)return;
            const x=z=>z%(nx+1),y=z=>Math.floor(z/(nx+1));
            const weight=g=>g(i)*(1-s-t)+g(j)*s+g(k)*t;
            const lx=(weight(x)/nx-.5)*info.w,ly=(.5-weight(y)/ny)*info.h;
            best=Math.abs(distance);
            selected={lx,ly,signed:distance,depth:best,
                flat:S.project(n,v(lx,ly,0)),point:add(origin,scale(direction,distance))};
        }
        for(let row=0;row<ny;row++)for(let col=0;col<nx;col++){
            const k=row*(nx+1)+col;
            test(k,k+1,k+nx+2);
            test(k,k+nx+2,k+nx+1);
        }
        return selected||null;
    }
    // The automatic modifier runs before user callbacks. The callback
    // sees ordinary NativeSlices, including the expanded triangle order.
    function deform(ctx,info,allocate,replace,all,interpolate){
        const {get,put}=S.buffers;
        const span=Math.max(info.nx,info.ny);
        for(const draw of ctx.entries){
            const verts=draw.vertices,count=verts.size;
            let loose=false;
            for(let i=0;i<count;i++){
                if(Math.abs(get(verts,i).position.z)>1e-5){loose=true;break}
            }
            if(loose)continue;
            draw.bendPixels=info.pixels;
            const size=Math.floor(draw.indices.size/3)*3;
            const surface=draw.renderType===0||draw.renderType===1&&(draw.phase===0||draw.phase===1);
            let level=surface&&size&&span>1?Math.min(4,Math.ceil(Math.log2(span))):0;
            while(level&&size*4**level>65535)level--;
            if(!level){
                for(let i=0;i<count;i++){
                    const vertex=get(verts,i);
                    vertex.position=bend(info,vertex.position);
                    put(verts,i,vertex);
                }
                continue;
            }
            const total=size*4**level,mesh=allocate(ctx,0,total,total);
            let at=0;
            function emit(item){
                put(mesh.vertices,at,{...item,position:bend(info,item.position)});
                put(mesh.indices,at,at);at++;
            }
            function split(a,b,c,depth){
                if(!depth){emit(a);emit(b);emit(c);return}
                const ab=interpolate([a,b,.5],false),bc=interpolate([b,c,.5],false),ca=interpolate([c,a,.5],false);
                split(a,ab,ca,depth-1);split(ab,b,bc,depth-1);
                split(ca,bc,c,depth-1);split(ab,bc,ca,depth-1);
            }
            const read=i=>get(verts,get(draw.indices,i));
            for(let i=0;i<size;i+=3)split(read(i),read(i+1),read(i+2),level);
            replace(ctx,draw,mesh,all);
        }
    }
    return {shape,bend,style,grid,pick,deform,parse};
}
