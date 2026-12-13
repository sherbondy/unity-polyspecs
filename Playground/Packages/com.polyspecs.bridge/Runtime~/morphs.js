// Sparse, multi-frame blend shapes in mesh-local space, before GPU skinning.
// A decoded frame is shared. Current weights always belong to the renderer.
function polyMorphs(M,S){
    const cache=new WeakMap(),meshes=new Map();
    function attach(n,data){
        const info=data.mesh,id=info.id??info;
        if(!meshes.has(id))meshes.set(id,{$type:'Mesh',...info});
        n.morph={mesh:meshes.get(id),weights:data.weights.slice(),version:1};
    }
    function set(n,index,value){
        const m=n.morph;
        if(!m||!Number.isInteger(index)||index<0||index>=m.weights.length||!Number.isFinite(value))return;
        if(m.weights[index]===value)return;
        m.weights[index]=value;m.version++;
    }
    function read(frame,count,decode){
        const buffer=frame.delta?decode(frame.delta):new Uint8Array();
        const bytes=new DataView(buffer.buffer,buffer.byteOffset,buffer.byteLength);
        const stride=2+(frame.p>0?6:0)+(frame.n>0?6:0);
        if(buffer.length%stride||!Number.isFinite(frame.weight)||![frame.p,frame.n].every(k=>Number.isFinite(k)&&k>=0))
            throw Error('Invalid blend shape header');
        const indices=new Uint16Array(buffer.length/stride),delta=new Float32Array(indices.length*6);
        let at=0;
        for(let i=0;i<indices.length;i++){
            const k=indices[i]=bytes.getUint16(at,true);at+=2;
            if(k>=count||i&&k<=indices[i-1])throw Error('Invalid blend shape vertex');
            if(frame.p>0)for(let j=0;j<3;j++,at+=2)delta[i*6+j]=bytes.getInt16(at,true)*frame.p/32767;
            if(frame.n>0)for(let j=3;j<6;j++,at+=2)delta[i*6+j]=bytes.getInt16(at,true)*frame.n/32767;
        }
        return {indices,delta,weight:frame.weight};
    }
    function prepare(def,count,decode){
        if(!cache.has(def)){
            const list=def.sets.map(items=>{
                const frames=items.map(f=>read(f,count,decode));
                if(!frames.some(f=>f.weight===0))frames.push({weight:0});
                frames.sort((a,b)=>a.weight-b.weight);
                for(let i=1;i<frames.length;i++)if(frames[i].weight===frames[i-1].weight)throw Error('Duplicate blend shape weight');
                return frames;
            });
            cache.set(def,list);
        }
        return cache.get(def);
    }
    function add(vertices,frame,multiplier){
        if(!frame?.indices||!multiplier)return;
        for(let i=0;i<frame.indices.length;i++){
            const base=frame.indices[i]*8;
            for(let j=0;j<6;j++)vertices[base+j]+=frame.delta[i*6+j]*multiplier;
        }
    }
    function deform(dst,source,sets,weights){
        for(let i=0;i<source.length;i++)dst[i]=source[i];
        for(let k=0;k<weights.length;k++){
            const frames=sets[k],w=weights[k];
            if(!frames?.length)continue;
            if(frames.length===1){add(dst,frames[0],1);continue}
            let lo=0;
            while(lo<frames.length-2&&w>frames[lo+1].weight)lo++;
            const a=frames[lo],b=frames[lo+1];
            const t=(w-a.weight)/(b.weight-a.weight);
            // Unity extrapolates from the outer frame alone. A weight above
            // the final key does not subtract the previous frame's deltas.
            add(dst,a,b.indices?Math.max(0,1-t):1-t);
            add(dst,b,a.indices?Math.max(0,t):t);
        }
        for(let i=3;i<dst.length;i+=8){
            const l=Math.hypot(dst[i],dst[i+1],dst[i+2]);
            if(l>1e-8){dst[i]/=l;dst[i+1]/=l;dst[i+2]/=l}
        }
        return dst;
    }
    return {attach,set,prepare,deform};
}
