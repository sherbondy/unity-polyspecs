// Unity-space line strips. TransformZ extrudes before local scaling.
// View extrudes after it, against the render camera's projection plane.
function polyLines(M,S){
    const {v,v2,vec,ar,copy,add,sub,div,mul,inv,rotate,len,dot,cross,scale,unit,color,clamp}=M;
    const limit=16384;
    function count(k){
        if(!Number.isInteger(k)||k<0||k>limit)throw Error('LineRenderer supports 0 to '+limit+' points');
        return k;
    }
    function cloneCurve(curve){
        return {...curve,keys:curve.keys.map(copy)};
    }
    function cloneRamp(ramp){
        return {...ramp,colorKeys:ramp.colorKeys.map(copy),alphaKeys:ramp.alphaKeys.map(copy)};
    }
    function load(n,d){
        count(d.points.length);
        if(!d.widths.length||!d.colors.length||d.widths.length>64||d.colors.length>64||
            d.curve&&(!Array.isArray(d.curve.$curve)||d.curve.$curve.length>limit)||
            d.ramp&&(!d.ramp.$gradient?.length||d.ramp.$gradient.length>8||!d.ramp.alpha?.length||d.ramp.alpha.length>8))
            throw Error('Invalid line profile');
        n.line={points:d.points.map(p=>v(p[0],p[1],p[2])),colors:d.colors.map(a=>color(a[0],a[1],a[2],a[3])),widths:d.widths.slice(),
            world:!!d.world,loop:!!d.loop,width:d.width,localZ:!!d.localZ,mapping:d.mapping??(d.tile?1:0),
            texScale:d.texScale?d.texScale.slice():[1,1],caps:d.caps||0,corners:d.corners||0,
            shadowBias:d.shadowBias??.5,activeColor:d.activeColor!==false,lighting:!!d.lighting,revision:1};
        profile(n.line,d);
        n.line.samples=d.samples||0;
        if(d.trail)S.trails.attach(n,d);
    }
    // Point animation does not invalidate sampled width or color keys.
    // Do not retain disposed lines or serialize per-render caches.
    const endpoints=new WeakMap();
    function profile(l,d,style){
        endpoints.delete(l);
        l.curve=style?.widths||!d.curve?null:S.curves.decode(d.curve);
        l.ramp=style?.colors||!d.ramp?null:S.curves.decode(d.ramp);
        l.samples=style?.colors?.length||0;
    }
    function snapshot(l){
        return {...l,points:l.points.map(copy),colors:l.colors.map(copy),widths:l.widths.slice(),
            texScale:l.texScale.slice(),curve:l.curve&&cloneCurve(l.curve),ramp:l.ramp&&cloneRamp(l.ramp)};
    }
    function serialize(n){
        const l=n.line,c=l.curve,g=l.ramp;
        return {...l,points:l.points.map(ar),colors:l.colors.map(ar),widths:l.widths.slice(),texScale:l.texScale.slice(),
            curve:c&&{$curve:c.keys.map(k=>[k.time,k.value,k.inTangent,k.outTangent,k.weightedMode,k.inWeight,k.outWeight]),
                pre:c.preWrapMode,post:c.postWrapMode},
            ramp:g&&{$gradient:g.colorKeys.map(k=>[k.time,k.color.r,k.color.g,k.color.b]),
                alpha:g.alphaKeys.map(k=>[k.time,k.alpha]),mode:g.mode,space:g.colorSpace}};
    }
    function addLine(n){
        if(n.kind||n.line)throw Error('A renderer is already attached to '+n.name);
        n.parts=[{color:color(),lit:false,layout:S.doc.spriteShaders?'batch':undefined}];n.kind='LineRenderer';n.visible=true;
        load(n,{points:[[0,0,0],[0,0,1]],world:true,width:1,widths:[1,1],colors:[[1,1,1,1],[1,1,1,1]],
            curve:{$curve:[[0,1,0,0]]}});
        return S.attach(n,n.kind);
    }
    function simplify(l,tolerance){
        const pts=l.points,last=pts.length-1;
        if(last<2||!(tolerance>=0))return;
        // Iterative Ramer-Douglas-Peucker so an adversarial zigzag does
        // not overflow the Lens JS stack.
        const keep=new Uint8Array(last+1),pending=[0,last];
        keep[0]=keep[last]=1;
        while(pending.length){
            const end=pending.pop(),start=pending.pop();
            const a=pts[start],ab=sub(pts[end],a),den=dot(ab,ab);
            let max=tolerance*tolerance,chosen=-1;
            for(let i=start+1;i<end;i++){
                const ap=sub(pts[i],a),t=den?clamp(dot(ap,ab)/den):0;
                const d=sub(ap,scale(ab,t)),sq=dot(d,d);
                if(sq>max){max=sq;chosen=i}
            }
            if(chosen>=0){keep[chosen]=1;pending.push(start,chosen,chosen,end)}
        }
        l.points=pts.filter((p,i)=>keep[i]);
    }
    function sample(keys,t,mix){
        const s=clamp(t)*(keys.length-1),i=Math.floor(s);
        return mix(keys[i],keys[Math.min(i+1,keys.length-1)],s-i);
    }
    function tint(l,t){
        if(l.ramp)return S.curves.gradient(l.ramp,t);
        return sample(l.colors,t,(a,b,u)=>color(M.mix(a.r,b.r,u),M.mix(a.g,b.g,u),M.mix(a.b,b.b,u),M.mix(a.a,b.a,u)));
    }
    // LineRenderer and TrailRenderer expose packed RGBA8 endpoints.
    // A Gradient itself retains floating point keys, including HDR values.
    const channel=x=>Math.fround(Math.round(Math.fround(clamp(x)*255))/255);
    const endpoint=c=>color(channel(c.r),channel(c.g),channel(c.b),channel(c.a));
    const width=(l,t)=>l.curve?S.curves.evaluate(l.curve,t):sample(l.widths,t,M.mix);
    const times=(a,i)=>i/Math.max(1,a.length-1);
    function editableCurve(l){
        if(!l.curve)l.curve=S.curves.decode({$curve:l.widths.map((w,i,a)=>[times(a,i),w,0,0])});
        return l.curve;
    }
    function editableRamp(l){
        if(!l.ramp)l.ramp=S.curves.decode({$gradient:l.colors.map((c,i,a)=>[times(a,i),c.r,c.g,c.b]),
            alpha:l.colors.map((c,i,a)=>[times(a,i),c.a])});
        return l.ramp;
    }
    function call(n,name,args){
        const l=n.line,[a,b]=args;
        if(a?.$buffer){
            if(name==='GetPositions')return S.buffers.exchange(a,arr=>call(n,name,[arr]));
            if(name==='SetPositions')return call(n,name,[S.buffers.toArray(a)]);
        }
        const points=l.points,first=name.includes('start'),t=first?0:1;
        switch(name){
            case 'BakeMesh':return S.bakeRibbon(n,args);
            case 'get_shadowBias':return l.shadowBias;
            case 'set_shadowBias':l.shadowBias=a;break;
            case 'get_useWorldSpace':return +l.world;
            case 'set_useWorldSpace':l.world=!!a;break;
            case 'get_loop':return +l.loop;
            case 'set_loop':l.loop=!!a;break;
            case 'get_widthMultiplier':return l.width;
            case 'set_widthMultiplier':l.width=a;break;
            case 'get_startWidth':case 'get_endWidth':return width(l,t)*l.width;
            case 'set_startWidth':case 'set_endWidth':{
                endpoints.delete(l);
                const keys=editableCurve(l).keys;
                if(!keys.length||!first&&keys.length===1)keys.push({$type:'Keyframe',time:t,value:0,
                    inTangent:0,outTangent:0,inWeight:0,outWeight:0,weightedMode:0});
                keys[first?0:keys.length-1].value=l.width?a/l.width:a;
                l.widths=[width(l,0),width(l,1)];break;
            }
            case 'get_startColor':case 'get_endColor':return endpoint(tint(l,t));
            case 'set_startColor':case 'set_endColor':{
                const next=endpoint(a),old=endpoint(tint(l,t));
                if(next.r===old.r&&next.g===old.g&&next.b===old.b&&next.a===old.a)return;
                endpoints.delete(l);
                const g=editableRamp(l);
                g.colorKeys[first?0:g.colorKeys.length-1].color=color(next.r,next.g,next.b);
                g.alphaKeys[first?0:g.alphaKeys.length-1].alpha=next.a;
                l.colors=[tint(l,0),tint(l,1)];break;
            }
            case 'get_widthCurve':return cloneCurve(editableCurve(l));
            case 'set_widthCurve':
                if(a.keys.length>limit)throw Error('Too many LineRenderer width keys');
                endpoints.delete(l);l.curve=cloneCurve(a);l.widths=[width(l,0),width(l,1)];break;
            case 'get_colorGradient':return cloneRamp(editableRamp(l));
            case 'set_colorGradient':endpoints.delete(l);l.ramp=cloneRamp(a);l.colors=[tint(l,0),tint(l,1)];break;
            case 'get_alignment':return +l.localZ;
            case 'set_alignment':l.localZ=a===1;break;
            case 'get_textureMode':return l.mapping;
            case 'set_textureMode':l.mapping=a;break;
            case 'get_textureScale':return v2(l.texScale[0],l.texScale[1]);
            case 'set_textureScale':l.texScale=[a.x,a.y];break;
            case 'get_applyActiveColorSpace':return +l.activeColor;
            case 'set_applyActiveColorSpace':l.activeColor=!!a;break;
            case 'get_generateLightingData':return +l.lighting;
            case 'set_generateLightingData':l.lighting=!!a;break;
            case 'get_numCornerVertices':return l.corners;
            case 'set_numCornerVertices':l.corners=Math.max(0,a);break;
            case 'get_numCapVertices':return l.caps;
            case 'set_numCapVertices':l.caps=Math.max(0,a);break;
            case 'get_maskInteraction':case 'set_maskInteraction':return S.spriteMasks.call(n,name,null,a);
            case 'Simplify':simplify(l,a);break;
            case 'get_positionCount':return points.length;
            case 'set_positionCount':
                count(a);
                while(points.length<a)points.push(v());
                points.length=a;break;
            case 'SetPosition':case 'GetPosition':
                if(!Number.isInteger(a)||a<0||a>=points.length)throw S.exception('LineRenderer point outside range','System.IndexOutOfRangeException');
                if(name==='GetPosition')return copy(points[a]);
                if(points[a].x===b.x&&points[a].y===b.y&&points[a].z===b.z)return;
                points[a]=copy(b);break;
            case 'GetPositions':case 'SetPositions':{
                const take=Math.min(points.length,a.length);
                const read=name==='GetPositions';
                let changed=false;
                for(let i=0;i<take;i++){
                    const p=points[i],t=a[i];
                    if(read)a[i]=copy(p);
                    else if(p.x!==t.x||p.y!==t.y||p.z!==t.z){points[i]=copy(t);changed=true}
                }
                if(read)return take;
                if(!changed)return;
                break;
            }
            default:throw Error('Unsupported line operation '+name);
        }
        l.revision++;
    }
    const srgb=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
    const unorm=x=>Math.round(255*clamp(x))/255;
    // A common joint link or straight pointer is just two end sections.
    // Avoid creating a polyline, cumulative distances, joins and arc sectors
    // for every bone, while using the same gradient and curve evaluators.
    function segment(l,normal,view,toLocal,world,uv){
        const local=l.localZ;
        let start=l.points[0],end=l.points[1];
        if(local&&l.world){start=toLocal(start);end=toLocal(end)}
        if(!local&&!l.world){start=world(start);end=world(end)}
        if(!Number.isFinite(start.x+start.y+start.z)||!Number.isFinite(end.x+end.y+end.z))
            throw Error('Invalid line point');
        const delta=sub(end,start),length=len(delta);
        if(length<1e-7)return null;
        let side=cross(delta,view);
        if(len(side)<1e-7*length)side=cross(delta,Math.abs(delta.y)<.98*length?v(0,1):v(1));
        side=unit(side);
        const convert=l.activeColor&&S.doc.linearLines;
        let style=endpoints.get(l);
        if(!style||style.convert!==convert||style.widths!==l.widths||style.colors!==l.colors){
            const ink=t=>{
                const c=tint(l,t);
                return [unorm(convert?srgb(c.r):c.r),unorm(convert?srgb(c.g):c.g),unorm(convert?srgb(c.b):c.b),unorm(c.a)];
            };
            style={convert,widths:l.widths,colors:l.colors,first:width(l,0),last:width(l,1),start:ink(0),end:ink(1)};
            endpoints.set(l,style);
        }
        const h0=.5*Math.max(0,l.width*style.first),h1=.5*Math.max(0,l.width*style.last);
        if(!h0&&!h1)return null;
        const tiled=l.mapping===1||l.mapping===4;
        const ux=l.texScale[0]*(uv?uv[0]:1)*(tiled?len(sub(l.points[1],l.points[0])):1);
        const uy=l.texScale[1]*(uv?uv[1]:1);
        const ox=uv?uv[2]:0,oy=(uv?uv[3]:0)+.5*((uv?uv[1]:1)-uy);
        const vertices=[];
        for(let i=0;i<2;i++){
            const ink=i?style.end:style.start,u=ox+ux*i;
            const r=ink[0],g=ink[1],b=ink[2],a=ink[3];
            const center=i?end:start,offset=scale(side,i?h1:h0);
            const low=sub(center,offset),high=add(center,offset);
            const p=local?low:toLocal(low),q=local?high:toLocal(high);
            vertices.push(p.x,p.y,-p.z,normal.x,normal.y,-normal.z,u,uy+oy,r,g,b,a,
                q.x,q.y,-q.z,normal.x,normal.y,-normal.z,u,oy,r,g,b,a);
        }
        return {vertices,indices:[0,2,1,1,2,3]};
    }
    function geometry(n,back,uv,pose,baking=false,eye=null){
        const l=n.line;
        if(l.points.length<2||!l.width&&!baking)return null;
        const w=pose||S.world(n),qinv=inv(w.q);
        const toLocal=p=>div(rotate(qinv,sub(p,w.p)),w.s);
        const world=p=>add(w.p,rotate(w.q,mul(w.s,p)));
        const view=l.localZ?v(0,0,-1):back;
        const normal=l.localZ?view:unit(mul(rotate(qinv,view),w.s));
        if(l.points.length===2&&!l.loop&&!l.caps&&!(l.samples>2)&&!n.trail&&!baking)
            return segment(l,normal,view,toLocal,world,uv);
        let source=l.points;
        // XRI can attach a many-stop profile to a two-point ray.
        if(l.samples>2&&source.length===2){
            const [start,end]=source,axis=sub(end,start);
            source=Array.from({length:Math.min(l.samples,64)},(_,i)=>add(start,scale(axis,i/(l.samples-1))));
        }
        const points=[],distance=[],sides=[];
        let total=0,previous;
        // Distance and UVs are measured in the coordinate system of
        // SetPositions. View-facing extrusion may use a different space.
        function append(p,position){
            if(!Number.isFinite(p.x+p.y+p.z))throw Error('Invalid line point');
            if(points.length){
                const delta=sub(p,points[points.length-1]),length=len(delta);
                if(length<1e-7){
                    if(!n.trail)return;
                    sides.push(null);distance.push(total);points.push(p);return;
                }
                let axis=delta;
                if(eye&&!l.localZ){
                    // BakeMesh projects each segment from the near-plane
                    // origin. Keep the strip in the camera-facing plane.
                    const a=sub(points[points.length-1],eye),b=sub(p,eye);
                    axis=sub(scale(a,dot(b,view)),scale(b,dot(a,view)));
                    if(len(axis)<1e-8)axis=delta;
                }
                let side=cross(axis,view);
                if(len(side)<1e-7*length)side=sides[sides.length-1]||cross(delta,Math.abs(delta.y)<.98*length?v(0,1):v(1));
                sides.push(unit(side));
                total+=p===position?length:len(sub(position,previous));
            }
            previous=position;distance.push(total);points.push(p);
        }
        for(const p of source)append(l.localZ?(l.world?toLocal(p):p):(l.world?p:world(p)),p);
        if(points.length<2)return null;
        if(n.trail){
            // The head may deliberately coincide with the newest sample.
            // Preserve its separate width/visibility and its vertex indices.
            const first=sides.find(side=>side);
            if(!first&&!baking)return null;
            for(let i=0;i<sides.length;i++)if(!sides[i])sides[i]=sides[i-1]||first||v();
        }
        if(l.loop)append(points[0],source[0]);
        const vertices=[],indices=[],last=points.length-1;
        const caps=l.loop?0:clamp(l.caps|0,0,256);
        const base=points.length*2+(caps?2*(caps+3):0);
        const joins=l.loop?last:last-1;
        const corners=clamp(l.corners|0,0,Math.min(256,Math.floor((65535-base)/(2*Math.max(joins,1)))));
        const convert=l.activeColor&&S.doc.linearLines;
        const channel=convert?x=>unorm(srgb(x)):unorm;
        const uvX=l.texScale[0]*(uv?uv[0]:1),uvY=l.texScale[1]*(uv?uv[1]:1);
        const offsetX=uv?uv[2]:0,offsetY=(uv?uv[3]:0)+.5*((uv?uv[1]:1)-uvY);
        // UVs are constant on a cap and across each corner fan. The
        // lighting frame comes from the swept edge, not its UV derivative.
        const tangents=baking&&l.lighting?[]:null;
        let u,r,g,b,a,visible=false,tangent;
        function heading(side,width=1){
            if(tangents)tangent=scale(unit(cross(view,side)),width);
        }
        function vertex(pt,t){
            const p=l.localZ?pt:toLocal(pt);
            vertices.push(p.x,p.y,-p.z,normal.x,normal.y,-normal.z,u,t*uvY+offsetY,r,g,b,a);
            if(tangents)tangents.push(tangent);
        }
        // Reflect Z at the buffer boundary, swapping triangle winding once.
        const tri=(i,j,k)=>indices.push(i,k,j);
        function cap(p,side,half,start){
            const center=vertices.length/12;
            const out=scale(cross(view,side),start?-1:1);
            heading(side);
            vertex(p,.5);
            for(let j=0;j<=caps+1;j++){
                const t=j/(caps+1),theta=Math.PI*t;
                vertex(add(p,add(scale(side,half*Math.cos(theta)),scale(out,half*Math.sin(theta)))),t);
                if(j)tri(center,center+j+(start?1:0),center+j+(start?0:1));
            }
        }
        for(let i=0;i<=last;i++){
            const p=points[i];
            const t=l.mapping===2||l.mapping===3?i/last:distance[i]/(total||1);
            const baseUV=l.mapping===4?distance[i]+(baking?0:l.staticOffset||0):
                l.mapping===1?distance[i]:l.mapping===3?i:t;
            u=baseUV*uvX+offsetX;
            const ink=tint(l,t);
            r=channel(ink.r);g=channel(ink.g);b=channel(ink.b);a=unorm(ink.a);
            const half=l.visibility&&!l.visibility[i]?0:Math.max(0,l.width*width(l,t))*.5;
            if(half>0)visible=true;
            const left=i?sides[i-1]:l.loop?sides[last-1]:sides[0];
            const right=i<last?sides[i]:l.loop?sides[0]:sides[last-1];
            if(caps&&!i)cap(p,right,half,true);
            const sum=add(left,right);
            const mid=len(sum)>1e-6?unit(sum):left;
            const tip=scale(mid,half/Math.max(1/3,dot(mid,left)));
            const k=vertices.length/12;
            if(i){
                tri(k-2,k-1,k);
                tri(k-1,k+1,k);
            }
            if(!corners||!l.loop&&(i===0||i===last)){
                heading(right);
                vertex(sub(p,tip),1);vertex(add(p,tip),0);
            }else{
                // The inside miter stays fixed, the opposite side sweeps
                // around it. Emit only one triangle for each arc sector.
                const positive=dot(cross(left,right),view)<=0;
                const sign=positive?1:-1;
                const pivot=add(p,scale(tip,sign));
                const arc=Math.acos(clamp(dot(left,right),-1,1))*sign;
                const perpendicular=cross(left,view);
                for(let j=i?0:corners;j<=corners;j++){
                    const angle=arc*j/corners;
                    const radial=add(scale(left,Math.cos(angle)),scale(perpendicular,Math.sin(angle)));
                    const edge=add(pivot,scale(radial,-sign*half*2));
                    const at=vertices.length/12;
                    heading(radial,half*2);
                    vertex(positive?edge:pivot,1);vertex(positive?pivot:edge,0);
                    if(i&&j){
                        if(positive)tri(at-2,at+1,at);else tri(at-1,at+1,at);
                    }
                }
            }
            if(caps&&i===last)cap(p,left,half,false);
        }
        return visible||baking?{vertices,indices,tangents}:null;
    }
    return {load,serialize,snapshot,profile,add:addLine,call,geometry,tint};
}
