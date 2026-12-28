// Kept out of read-only builds. Editing a small region of a large map
// allocates only the touched 32x32 pages. For each TerrainData there is
// at most one lit color surface, even when several Terrains share it.
function polyTerrainPaint(M,S,{region,dim,weight,fail,changed}){
    const {v2,vec,color,copy,clamp,mix,gammaToLinear,linearToGamma}=M;
    const {limit,linear,colors}=S.doc.terrainPaint;
    const pending=new Set(),refs=new Map();
    const maps=['diffuseTexture','normalMapTexture','maskMapTexture'];
    const remap=['diffuseRemapMin','diffuseRemapMax','maskMapRemapMin','maskMapRemapMax'];
    const q8=x=>Math.round(Math.fround(clamp(x)*255));
    function layer(l){
        if(!l)l={$asset:true,$type:'TerrainLayer',$clone:true,name:'',specular:color(0,0,0,0),
            tileSize:v2(2,2),tileOffset:v2(),normalScale:1,metallic:0,smoothness:0,smoothnessSource:1};
        for(const k of maps)l[k]=S.visual.texture(l[k]);
        for(const k of remap)l[k]=vec(l[k]||(k.endsWith('Min')?[0,0,0,0]:[1,1,1,1]));
        return l;
    }
    function access(name,l,value){
        if(name==='.ctor')return layer();
        const k=name.slice(4);
        if(!Object.prototype.hasOwnProperty.call(l,k))fail('unknown layer field '+k);
        if(name.startsWith('get_'))return maps.includes(k)?l[k]:copy(l[k]);
        l[k]=maps.includes(k)?value:copy(value);
        if(k==='diffuseTexture'||k.startsWith('diffuseRemap')||k.startsWith('tile')){
            const users=refs.get(l);
            if(users)for(const t of users)dirty(t);
        }
    }
    function bind(t){
        for(const l of t.layers)if(l){
            if(!refs.has(l))refs.set(l,new Set());
            refs.get(l).add(t);
        }
    }
    function unlink(t){
        for(const l of t.layers){
            const users=refs.get(l);
            if(users&&users.delete(t)&&!users.size)refs.delete(l);
        }
    }
    function visible(t){
        if(t.dirty)pending.add(t);
    }
    function dirty(t,x=0,z=0,w=t.alpha,h=t.alpha){
        if(!w||!h)return;
        const b=t.dirty;
        if(!b)t.dirty={x,z,r:x+w,b:z+h};
        else{
            b.x=Math.min(x,b.x);b.z=Math.min(z,b.z);
            b.r=Math.max(x+w,b.r);b.b=Math.max(z+h,b.b);
        }
        if(t.users.size)visible(t);
    }
    function resize(t){if(t.layers.length)dirty(t)}
    function clearTextures(t){
        if(t.atlases)for(const a of t.atlases)if(a){
            a.$terrain=null;
            S.pixels.destroy(a);
        }
        t.atlases=null;
    }
    function dispose(t){
        unlink(t);
        clearTextures(t);
        pending.delete(t);
        S.pixels.destroy(t.output);
        t.dirty=t.output=t.edits=null;
    }
    function clone(t,source){
        t.atlases=t.output=t.dirty=null;
        // A clone never samples an owned render texture after its source dies.
        if(t.edits)t.edits=new Map(Array.from(t.edits,([key,page])=>[key,page.slice()]));
        if(source.output||source.dirty){t.texture=null;dirty(t)}
        bind(t);
    }
    function setLayers(t,layers){
        if(!Array.isArray(layers)||layers.some(l=>l&&l.$type!=='TerrainLayer'))fail('expected TerrainLayer[]');
        const n=t.layers.length,count=layers.length;
        if(n!==count){
            clearTextures(t);
            if(!n||!count){
                t.initial=true;t.channels=t.keep=0;
                t.pages=t.weights=t.cache=t.edits=t.weightMap=null;
            }else{
                t.channels??=n;t.keep=Math.min(t.keep??n,count);
                if(t.edits)for(const [key,page] of t.edits){
                    const next=new Uint8Array(1024*count);
                    for(let i=0;i<1024;i++)for(let k=0;k<Math.min(n,count);k++)next[i*count+k]=page[i*n+k];
                    t.edits.set(key,next);
                }
            }
        }
        unlink(t);t.layers=layers.slice();bind(t);
        dirty(t);
        changed(t,'alphamap',0,0,t.alpha,t.alpha,true);
    }
    function resolution(t,value){
        const n=clamp(value,16,2048);
        if(t.alpha===n)return;
        clearTextures(t);
        t.alpha=n;t.initial=true;
        t.channels=t.keep=0;
        t.pages=t.weights=t.cache=t.edits=t.weightMap=null;
        t.dirty=null;
        resize(t);
    }
    function writePage(t,x,z){
        const n=t.layers.length,key=(z>>5)*Math.ceil(t.alpha/32)+(x>>5);
        if(!t.edits)t.edits=new Map();
        if(t.edits.has(key))return t.edits.get(key);
        const bytes=new Uint8Array(1024*n),x0=x&~31,z0=z&~31;
        for(let y=z0;y<Math.min(t.alpha,z0+32);y++)for(let i=x0;i<Math.min(t.alpha,x0+32);i++)
            weight(t,i,y,bytes,((y&31)*32+(i&31))*n);
        t.edits.set(key,bytes);
        return bytes;
    }
    function set(t,x,z,values){
        if(!values||dim(values,2)!==t.layers.length)fail('alphamap layers do not match the supplied array');
        const w=dim(values,1),h=dim(values,0),count=t.layers.length;
        region(x,z,w,h,t.alpha);
        for(const y of values)if(!Number.isFinite(y))fail('non-finite layer weight');
        if(!count||!w||!h)return;
        if(t.atlases?.some(a=>a&&!a.$dead&&!a.data))fail('Cannot modify a discarded control texture');
        let p=0;
        for(let y=z;y<z+h;y++)for(let i=x;i<x+w;){
            const dst=writePage(t,i,y),end=Math.min(x+w,(i&~31)+32);
            let a=((y&31)*32+(i&31))*count;
            for(;i<end;i++)for(let k=0;k<count;k++)dst[a++]=q8(values[p++]);
        }
        if(t.atlases)t.atlases.forEach((a,k)=>{if(a&&!a.$dead)syncAtlas(t,a,k,x,z,w,h)});
        dirty(t,x,z,w,h);
        changed(t,'alphamap',x,z,w,h,true);
    }
    // Public RGBA control textures are materialized on demand. Reuse
    // existing objects so cached C# Texture2D references see later edits.
    function syncAtlas(t,a,index,x,z,w,h){
        const count=t.layers.length,tmp=new Uint8Array(count),offset=index*4;
        for(let y=z;y<z+h;y++)for(let i=x;i<x+w;i++){
            const start=(y*t.alpha+i)*4;
            weight(t,i,y,tmp,0);
            for(let k=0;k<4;k++)a.data[start+k]=tmp[offset+k]||0;
        }
        a.$terrain=null;
        try{S.pixels.apply(a,false,false)}
        finally{a.$terrain={tile:t,index}}
    }
    function atlas(t,index){
        if(!Number.isInteger(index)||index<0||index*4>=t.layers.length)fail('invalid alphamap texture index');
        const list=t.atlases||(t.atlases=[]);
        if(!list[index]||list[index].$dead){
            const a=S.pixels.make([t.alpha,t.alpha,4,false,true]);
            a.wrap=1;a.name='SplatAlpha '+index;
            syncAtlas(t,a,index,0,0,t.alpha,t.alpha);
            list[index]=a;
        }
        return list[index];
    }
    function applied(a,area=null){
        const {tile:t,index}=a.$terrain,offset=index*4,n=t.layers.length;
        if(t.$dead||a.width!==t.alpha||a.height!==t.alpha||a.format!==4)fail('cannot change control map format or size');
        const row=new Uint8Array(n);
        let left=t.alpha,top=t.alpha,right=0,bottom=0;
        const {x:x0,y:y0,width,height}=area||{x:0,y:0,width:t.alpha,height:t.alpha};
        for(let y=y0;y<y0+height;y++)for(let x=x0;x<x0+width;x++){
            const p=(y*t.alpha+x)*4;
            weight(t,x,y,row,0);
            for(let k=0;k<4&&offset+k<n;k++)if(row[offset+k]!==a.data[p+k]){
                writePage(t,x,y)[((y&31)*32+(x&31))*n+offset+k]=a.data[p+k];
                left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x+1);bottom=Math.max(bottom,y+1);
            }
        }
        if(right)dirty(t,left,top,right-left,bottom-top);
    }
    function call(name,t,[a,b,c]){
        switch(name){
            case 'SetAlphamaps':return set(t,a,b,c);
            case 'set_terrainLayers':return setLayers(t,a);
            case 'set_alphamapResolution':return resolution(t,a);
            case 'GetAlphamapTexture':return atlas(t,a);
            case 'get_alphamapTextures':return Array.from({length:Math.ceil(t.layers.length/4)},(_,i)=>atlas(t,i));
            case 'SetBaseMapDirty':return dirty(t);
        }
        fail('unsupported data operation '+name);
    }

    function plane(t,l){
        if(!l||l.$dead)return null;
        const tex=l.diffuseTexture,source=colors?.[tex?.id];
        let w=1,h=1,bytes=null;
        if(tex&&!tex.$dead){
            if(tex.data||!source&&tex.readable){
                S.pixels.prepare(tex);
                w=tex.levels[0].width;h=tex.levels[0].height;
                bytes=S.pixels.rgba(tex);
            }else if(source){
                w=source.width;h=source.height;
                bytes=S.pixels.unpack(source,4*w*h);
            }else if(tex.snapshot){
                w=tex.width;h=tex.height;bytes=tex.snapshot;
            }else fail('diffuse texture needs exported colors or readable pixels');
        }
        const a=l.diffuseRemapMin,b=l.diffuseRemapMax,du=w/Math.max(l.tileSize.x,.0001),dv=h/Math.max(l.tileSize.y,.0001);
        return {w,h,bytes,du:t.size.x*du,dv:t.size.z*dv,u:l.tileOffset.x*du,v:l.tileOffset.y*dv,
            r:a.x,g:a.y,b:a.z,dr:b.x-a.x,dg:b.y-a.y,db:b.z-a.z};
    }
    function ink(p,u,v,out){
        if(!p.bytes){out[0]=out[1]=out[2]=1;return}
        const a=p.bytes,w=p.w,h=p.h;
        const x=u*p.du+p.u,y=v*p.dv+p.v,i=Math.floor(x),j=Math.floor(y);
        const left=(i%w+w)%w,top=(j%h+h)%h;
        const right=left+1===w?0:left+1,bottom=top+1===h?0:top+1;
        let r=(top*w+left)*4,s=(top*w+right)*4,b=(bottom*w+left)*4,d=(bottom*w+right)*4;
        for(let k=0;k<3;k++){
            const c=mix(mix(a[r++],a[s++],x-i),mix(a[b++],a[d++],x-i),y-j)/255;
            out[k]=linear?gammaToLinear(c):c;
        }
    }
    // Match the editor's composite at texel centers. The extra sample
    // border covers both adjoining interpolation cells after a brush edit.
    function render(t){
        const n=t.layers.length;
        if(!n){S.pixels.destroy(t.output);t.output=null;t.texture=null;return}
        const planes=t.layers.map(l=>plane(t,l));
        const edge=limit,cells=t.alpha-1,scale=edge/cells;
        let x0=0,y0=0,x1=edge,y1=edge;
        if(t.output){
            const b=t.dirty;
            x0=Math.max(0,Math.floor((b.x-1)*scale));y0=Math.max(0,Math.floor((b.z-1)*scale));
            x1=Math.min(edge,Math.ceil(b.r*scale));y1=Math.min(edge,Math.ceil(b.b*scale));
        }else{
            t.output=S.pixels.make([edge,edge,4,false,false]);
            t.output.wrap=1;t.output.name=t.name+' albedo';
        }
        // Decode only the two current control rows. Even a highly tiled
        // terrain uses O(resolution * layerCount) additional working bytes.
        const start=Math.floor(x0/scale),end=Math.min(cells,Math.ceil(x1/scale));
        const rows=[new Uint8Array(t.alpha*n),new Uint8Array(t.alpha*n)];
        const last=[-1,-1],texel=new Float32Array(3),dst=t.output.data;
        for(let y=y0;y<y1;y++){
            const v=(y+.5)/edge,sy=v*cells,j=Math.floor(sy),b=sy-j;
            for(let z=j;z<=j+1;z++)if(last[z&1]!==z){
                for(let i=start;i<=end;i++)weight(t,i,z,rows[z&1],i*n);
                last[z&1]=z;
            }
            const above=rows[j&1],below=rows[1-(j&1)];
            let offset=4*(y*edge+x0);
            for(let x=x0;x<x1;x++){
                const u=(x+.5)/edge,sx=u*cells,i=Math.floor(sx),a=sx-i;
                let red=0,green=0,blue=0,sum=0;
                for(let k=0,l=i*n;k<n;k++,l++){
                    const p=planes[k];if(!p)continue;
                    const w=mix(mix(above[l],above[l+n],a),mix(below[l],below[l+n],a),b);
                    if(!w)continue;
                    ink(p,u,v,texel);
                    red+=w*(p.r+p.dr*texel[0]);green+=w*(p.g+p.dg*texel[1]);blue+=w*(p.b+p.db*texel[2]);
                    sum+=w;
                }
                if(!sum)red=green=blue=sum=1;
                dst[offset++]=q8(linear?linearToGamma(red/sum):red/sum);
                dst[offset++]=q8(linear?linearToGamma(green/sum):green/sum);
                dst[offset++]=q8(linear?linearToGamma(blue/sum):blue/sum);
                dst[offset++]=255;
            }
        }
        S.pixels.apply(t.output,false,false);
        t.texture=t.output.id;
    }
    function flush(t){
        if(!t.dirty)return;
        pending.delete(t);
        if(!Array.from(t.users).some(c=>c.$type==='Terrain'))return;
        render(t);t.dirty=null;
        for(const c of t.users)if(c.$type==='Terrain')c.$node.parts[0].texture=t.texture;
    }
    function finish(){for(const t of pending)flush(t)}
    return {call,layer,access,bind,dispose,clone,visible,resize,applied,finish,flush,atlas};
}
