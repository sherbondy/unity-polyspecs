// Unlit constant-topology ribbons. Points stay in Unity units up to the
// vertex buffer boundary. Both local and world lines inherit the stage once.
function polyLines(M,S){
    const {v,vec,ar,copy,add,sub,div,mul,inv,rotate,len,dot,cross,scale,unit,color,clamp}=M;
    const limit=16384;
    function count(k){
        if(!Number.isInteger(k)||k<0||k>limit)throw Error('LineRenderer supports 0 to '+limit+' points');
        return k;
    }
    function load(n,d){
        count(d.points.length);
        if(!d.widths.length||!d.colors.length||d.widths.length>64||d.colors.length>64)throw Error('Invalid line profile');
        n.line={points:d.points.map(p=>vec(p)),colors:d.colors.map(a=>color(...a)),widths:d.widths.slice(),
            world:!!d.world,loop:!!d.loop,width:d.width,localZ:!!d.localZ,tile:!!d.tile,revision:1};
    }
    function serialize(n){
        const l=n.line;
        return {...l,points:l.points.map(ar),colors:l.colors.map(ar),widths:l.widths.slice()};
    }
    function addLine(n){
        if(n.kind||n.line)throw Error('A renderer is already attached to '+n.name);
        n.parts=[{color:color(),lit:false}];n.kind='LineRenderer';n.visible=true;
        load(n,{points:[[0,0,0],[0,0,1]],world:true,width:1,widths:[1,1],colors:[[1,1,1,1],[1,1,1,1]]});
        return S.attach(n,n.kind);
    }
    function call(n,name,args){
        const l=n.line,[a,b]=args;
        const points=l.points,first=name.includes('start'),w=first?0:l.widths.length-1,k=first?0:l.colors.length-1;
        switch(name){
            case 'get_useWorldSpace':return +l.world;
            case 'set_useWorldSpace':l.world=!!a;break;
            case 'get_loop':return +l.loop;
            case 'set_loop':l.loop=!!a;break;
            case 'get_widthMultiplier':return l.width;
            case 'set_widthMultiplier':l.width=a;break;
            case 'get_startWidth':case 'get_endWidth':return l.widths[w]*l.width;
            case 'set_startWidth':case 'set_endWidth':{
                const start=l.widths[0]*l.width,end=l.widths[l.widths.length-1]*l.width;
                l.widths=first?[a,end]:[start,a];l.width=1;break;
            }
            case 'get_startColor':case 'get_endColor':return copy(l.colors[k]);
            case 'set_startColor':case 'set_endColor':l.colors[k]=copy(a);break;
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
        if(name==='set_startColor'||name==='set_endColor')l.revision++;
    }
    function sample(keys,t,mix){
        const s=clamp(t)*(keys.length-1),i=Math.floor(s);
        return mix(keys[i],keys[Math.min(i+1,keys.length-1)],s-i);
    }
    function tint(l,t){
        return sample(l.colors,t,(a,b,u)=>color(M.mix(a.r,b.r,u),M.mix(a.g,b.g,u),M.mix(a.b,b.b,u),M.mix(a.a,b.a,u)));
    }
    function geometry(n,eye){
        const l=n.line;
        if(l.points.length<2||!l.width||!l.widths.some(k=>k>0))return null;
        const w=S.world(n),qinv=inv(w.q);
        const toLocal=p=>div(rotate(qinv,sub(p,w.p)),w.s);
        const points=[],distance=[];
        let total=0;
        for(const p of l.points){
            const world=l.world?p:add(w.p,rotate(w.q,mul(w.s,p)));
            if(!Number.isFinite(world.x+world.y+world.z))throw Error('Invalid line point');
            if(points.length){
                const length=len(sub(world,points[points.length-1]));
                if(length<1e-7)continue;
                total+=length;
            }
            distance.push(total);points.push(world);
        }
        if(points.length<2)return null;
        if(l.loop&&points.length>2){
            const closing=len(sub(points[0],points[points.length-1]));
            if(closing>1e-7){total+=closing;points.push(points[0]);distance.push(total)}
        }
        const vertices=[],indices=[],last=points.length-1;
        let prevSide=null;
        for(let i=0;i<=last;i++){
            const p=points[i],u=distance[i]/total;
            const prev=i?points[i-1]:l.loop&&last>1?points[last-1]:p;
            const next=i<last?points[i+1]:l.loop&&last>1?points[1]:p;
            const a=unit(sub(p,prev)),b=unit(sub(next,p));
            let tangent=add(a,b);
            if(len(tangent)<1e-7)tangent=i<last?b:a;
            tangent=unit(tangent);
            const view=l.localZ?rotate(w.q,v(0,0,-1)):unit(sub(eye,p));
            let side=cross(tangent,view);
            if(len(side)<1e-6)side=cross(tangent,Math.abs(tangent.y)>.98?v(1):v(0,1));
            side=unit(side);
            if(prevSide&&dot(prevSide,side)<0)side=scale(side,-1);
            prevSide=side;
            const width=Math.max(0,l.width*sample(l.widths,u,M.mix))*.5;
            const normal=unit(rotate(qinv,cross(side,tangent)));
            for(const sign of [-1,1]){
                const point=toLocal(add(p,scale(side,width*sign)));
                vertices.push(point.x,point.y,-point.z,normal.x,normal.y,-normal.z,l.tile?distance[i]:u,(1+sign)*.5);
            }
            if(i){
                const k=i*2-2;
                indices.push(k,k+2,k+1,k+1,k+2,k+3);
            }
        }
        return {vertices,indices};
    }
    return {load,serialize,add:addLine,call,geometry,tint};
}
