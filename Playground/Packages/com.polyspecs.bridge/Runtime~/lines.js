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
            activeColor:d.activeColor!==false,lighting:!!d.lighting,revision:1};
        profile(n.line,d);
        n.line.samples=d.samples||0;
    }
    function profile(l,d,style){
        l.curve=style?.widths||!d.curve?null:S.curves.decode(d.curve);
        l.ramp=style?.colors||!d.ramp?null:S.curves.decode(d.ramp);
        l.samples=style?.colors?.length||0;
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
        n.parts=[{color:color(),lit:false}];n.kind='LineRenderer';n.visible=true;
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
        const points=l.points,first=name.includes('start'),t=first?0:1;
        switch(name){
            case 'get_useWorldSpace':return +l.world;
            case 'set_useWorldSpace':l.world=!!a;break;
            case 'get_loop':return +l.loop;
            case 'set_loop':l.loop=!!a;break;
            case 'get_widthMultiplier':return l.width;
            case 'set_widthMultiplier':l.width=a;break;
            case 'get_startWidth':case 'get_endWidth':return width(l,t)*l.width;
            case 'set_startWidth':case 'set_endWidth':{
                const keys=editableCurve(l).keys;
                if(!keys.length||!first&&keys.length===1)keys.push({$type:'Keyframe',time:t,value:0,
                    inTangent:0,outTangent:0,inWeight:0,outWeight:0,weightedMode:0});
                keys[first?0:keys.length-1].value=l.width?a/l.width:a;
                l.widths=[width(l,0),width(l,1)];break;
            }
            case 'get_startColor':case 'get_endColor':return tint(l,t);
            case 'set_startColor':case 'set_endColor':{
                const g=editableRamp(l);
                g.colorKeys[first?0:g.colorKeys.length-1].color=color(a.r,a.g,a.b);
                g.alphaKeys[first?0:g.alphaKeys.length-1].alpha=a.a;
                l.colors=[tint(l,0),tint(l,1)];break;
            }
            case 'get_widthCurve':return cloneCurve(editableCurve(l));
            case 'set_widthCurve':
                if(a.keys.length>limit)throw Error('Too many LineRenderer width keys');
                l.curve=cloneCurve(a);l.widths=[width(l,0),width(l,1)];break;
            case 'get_colorGradient':return cloneRamp(editableRamp(l));
            case 'set_colorGradient':l.ramp=cloneRamp(a);l.colors=[tint(l,0),tint(l,1)];break;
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
                if(!Number.isInteger(a)||a<0||a>=points.length)throw Error('LineRenderer point outside range');
                if(name==='GetPosition')return copy(points[a]);
                points[a]=copy(b);break;
            case 'GetPositions':case 'SetPositions':{
                const take=Math.min(points.length,a.length);
                const read=name==='GetPositions';
                for(let i=0;i<take;i++)if(read)a[i]=copy(points[i]);else points[i]=copy(a[i]);
                if(read)return take;
                break;
            }
            default:throw Error('Unsupported line operation '+name);
        }
        l.revision++;
    }
    const srgb=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
    const unorm=x=>Math.round(255*clamp(x))/255;
    function geometry(n,back,uv){
        const l=n.line;
        if(l.points.length<2||!l.width)return null;
        const w=S.world(n),qinv=inv(w.q);
        const toLocal=p=>div(rotate(qinv,sub(p,w.p)),w.s);
        const world=p=>add(w.p,rotate(w.q,mul(w.s,p)));
        const view=l.localZ?v(0,0,-1):back;
        const normal=l.localZ?view:unit(mul(rotate(qinv,view),w.s));
        let source=l.points;
        // XRI can attach a many-stop profile to a two-point ray.
        if(l.samples>2&&source.length===2){
            const [start,end]=source,axis=sub(end,start);
            source=Array.from({length:Math.min(l.samples,64)},(_,i)=>add(start,scale(axis,i/(l.samples-1))));
        }
        const points=[],distance=[],sides=[];
        let total=0;
        function append(p){
            if(!Number.isFinite(p.x+p.y+p.z))throw Error('Invalid line point');
            if(points.length){
                const delta=sub(p,points[points.length-1]),length=len(delta);
                if(length<1e-7)return;
                let side=cross(delta,view);
                if(len(side)<1e-7*length)side=sides[sides.length-1]||cross(delta,Math.abs(delta.y)<.98*length?v(0,1):v(1));
                sides.push(unit(side));
                total+=length;
            }
            distance.push(total);points.push(p);
        }
        for(const p of source)append(l.localZ?(l.world?toLocal(p):p):(l.world?p:world(p)));
        if(points.length<2)return null;
        if(l.loop)append(points[0]);
        const vertices=[],indices=[],last=points.length-1;
        const caps=l.loop?0:clamp(l.caps|0,0,256);
        const base=points.length*2+(caps?2*(caps+3):0);
        const joins=l.loop?last:last-1;
        const corners=clamp(l.corners|0,0,Math.min(256,Math.floor((65535-base)/(2*Math.max(joins,1)))));
        const convert=l.activeColor&&S.doc.linearLines;
        const channel=convert?x=>unorm(srgb(x)):unorm;
        const uvX=l.texScale[0]*(uv?uv[0]:1),uvY=l.texScale[1]*(uv?uv[1]:1);
        const offsetX=uv?uv[2]:0,offsetY=(uv?uv[3]:0)+.5*((uv?uv[1]:1)-uvY);
        let u,r,g,b,a,visible=false;
        function vertex(pt,t){
            const p=l.localZ?pt:toLocal(pt);
            vertices.push(p.x,p.y,-p.z,normal.x,normal.y,-normal.z,u,t*uvY+offsetY,r,g,b,a);
        }
        // Reflect Z at the buffer boundary, swapping triangle winding once.
        const tri=(i,j,k)=>indices.push(i,k,j);
        function cap(p,side,half,start){
            const center=vertices.length/12;
            const out=scale(cross(view,side),start?-1:1);
            vertex(p,.5);
            for(let j=0;j<=caps+1;j++){
                const t=j/(caps+1),theta=Math.PI*t;
                vertex(add(p,add(scale(side,half*Math.cos(theta)),scale(out,half*Math.sin(theta)))),t);
                if(j)tri(center,center+j+(start?1:0),center+j+(start?0:1));
            }
        }
        for(let i=0;i<=last;i++){
            const p=points[i];
            const t=l.mapping===2||l.mapping===3?i/last:distance[i]/total;
            u=(l.mapping===1||l.mapping===4?distance[i]:l.mapping===3?i:t)*uvX+offsetX;
            const ink=tint(l,t);
            r=channel(ink.r);g=channel(ink.g);b=channel(ink.b);a=unorm(ink.a);
            const half=Math.max(0,l.width*width(l,t))*.5;
            if(half>0)visible=true;
            const left=i?sides[i-1]:l.loop?sides[last-1]:sides[0];
            const right=i<last?sides[i]:l.loop?sides[0]:sides[last-1];
            if(caps&&!i)cap(p,right,half,true);
            const sum=add(left,right);
            const mid=len(sum)>1e-6?unit(sum):left;
            const tip=scale(mid,half/Math.max(1/3,dot(mid,left)));
            const k=vertices.length/12;
            if(i){tri(k-2,k-1,k);tri(k-1,k+1,k)}
            if(!corners||!l.loop&&(i===0||i===last)){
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
                    vertex(positive?edge:pivot,1);vertex(positive?pivot:edge,0);
                    if(i&&j){
                        if(positive)tri(at-2,at+1,at);else tri(at-1,at+1,at);
                    }
                }
            }
            if(caps&&i===last)cap(p,left,half,false);
        }
        return visible?{vertices,indices}:null;
    }
    return {load,serialize,profile,add:addLine,call,geometry,tint};
}
