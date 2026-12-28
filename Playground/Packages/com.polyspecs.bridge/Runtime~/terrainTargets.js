// Terrain height, hole and control maps are game textures. There is
// no implicit screen source. Copy only the active render texture.
function polyTerrainTargets(M,S,{paint,region,changed,markLod,patch,invalidate,hole,foliage,vertices}){
    const profile=S.doc.terrainTargets;
    const states=new WeakMap();
    const fail=(message,type='ArgumentException')=>{throw S.exception(message,'System.'+type)};
    function planes(t){
        let images=states.get(t);
        if(!images){images={};states.set(t,images)}
        return images;
    }
    function release(image){
        if(image?.target)S.targets.release(image,true);
        else if(image)S.pixels.destroy(image);
    }
    function dispose(t){
        const s=states.get(t);
        if(!s)return;
        release(s.heightmap);release(s.holes);
        states.delete(t);
    }
    function discard(t){
        const s=states.get(t);
        if(!s)return;
        s.alphamapPending=false;
    }
    function checked(r,n,h=n){
        if(!r||r.width<=0||r.height<=0||r.x<0||r.y<0||r.x+r.width>n||r.y+r.height>h)
            fail('Invalid terrain texture region','ArgumentOutOfRangeException');
        region(r.x,r.y,r.width,r.height,n,h);
        return r;
    }
    function dimensions(t,name,index=0){
        if(!name)fail('A texture name is required','ArgumentNullException');
        if(name!=='alphamap'&&name!=='holes')fail('Unknown terrain texture '+name);
        if(!Number.isInteger(index)||index<0||index>=(name==='holes'?1:Math.ceil(t.layers.length/4)))
            fail('Control map index is out of bounds','ArgumentOutOfRangeException');
        return name==='holes'?t.n-1:t.alpha;
    }
    function pending(s,key,r){
        const a=s[key];
        if(!a){s[key]={...r};return}
        const right=Math.max(a.x+a.width,r.x+r.width),top=Math.max(a.y+a.height,r.y+r.height);
        a.x=Math.min(a.x,r.x);a.y=Math.min(a.y,r.y);
        a.width=right-a.x;a.height=top-a.y;
    }
    function plane(t,holes){
        const s=planes(t),name=holes?'holes':'heightmap',n=holes?t.n-1:t.n;
        if(s[name]&&!s[name].$dead&&(!s[name].target||s[name].created))return s[name];
        if(n>1024)fail('Terrain texture transfers require at most 1024 samples per edge','NotSupportedException');
        if(holes&&t.compressHoles){
            // Keep the storage private, just as for an imported GPU-only
            // texture. This is an R8 sampling surface, not a BC4 bitstream.
            const a=S.pixels.make([n,n,63,false,true]);
            a.name=t.name+' holes';a.wrap=1;a.filter=0;
            s[name]=a;
        }else{
            const format=holes?profile.holesRenderTextureFormat:profile.heightmapRenderTextureFormat;
            const a=s[name]=S.targets.make([n,n,0,format,1]);
            if(a.graphicsFormat!==(holes?5:21)){
                release(a);s[name]=null;
                fail('Terrain surfaces need R8 and R16 UNorm render targets','NotSupportedException');
            }
            a.name=t.name+' '+name;a.wrap=1;a.filter=holes?0:1;
        }
        update(t,holes,0,0,n,n);
        return s[name];
    }
    function update(t,holes,x,z,w,h){
        const s=states.get(t),a=s?.[holes?'holes':'heightmap'];
        if(!a||a.$dead)return;
        const n=holes?t.n-1:t.n;
        if(holes&&!a.target){
            const values=a.data||new Uint8Array(n*n);
            for(let j=0;j<n;j++)for(let i=0;i<n;i++)values[j*n+i]=hole(t,i,j)?0:255;
            if(a.data)S.pixels.apply(a,false,true);
            else S.pixels.install(a,S.pixels.fmt.plan(n,n,63,1,false),values,true);
            return;
        }
        const values=a.channel||(holes?new Uint8Array(n*n):new Uint16Array(n*n));
        for(let j=z;j<z+h;j++)for(let i=x;i<x+w;i++){
            values[j*n+i]=holes?hole(t,i,j)?0:255:t.heights[j*n+i];
        }
        S.targets.uploaded(a,null,values);
    }
    function active(r){
        const a=S.targets.active;
        if(!a)fail('No active RenderTexture','InvalidOperationException');
        checked(r,a.width,a.height);
        return {texture:a,data:S.targets.data(a)};
    }
    function transfer(t,key,source,dest,holes){
        const n=t.n-(holes?1:0),a=plane(t,holes);
        if(!a.target)fail('Disable holes texture compression before GPU painting','InvalidOperationException');
        if(a===source.texture)fail('Cannot copy a terrain texture to itself');
        const r=source.rect,v=a.channel.slice();
        for(let j=0;j<r.height;j++)for(let i=0;i<r.width;i++){
            const offset=(j+r.y)*source.texture.width+r.x+i;
            const b=(j+dest.y)*n+dest.x+i;
            const channel=source.texture.channel;
            const red=channel?channel[offset]/(channel.BYTES_PER_ELEMENT===2?65535:255):source.data[offset*4]/255;
            v[b]=holes?Math.round(red*255):Math.round(red*65535);
        }
        S.targets.uploaded(planes(t)[key],null,v);
    }
    function commit(t,key,notify){
        const s=states.get(t),r=s?.[key+'Pending'];
        if(!r)return;
        const {x,y,width:w,height:h}=r;
        s[key+'Pending']=null;
        if(key==='alphamap'){
            if(t.atlases)for(const a of t.atlases)if(a){
                const src=a.uploaded||a.data;
                if(!a.data)fail('Cannot synchronize a discarded alphamap');
                for(let j=y;j<y+h;j++){
                    const i=(j*t.alpha+x)*4;
                    a.data.set(src.subarray(i,i+w*4),i);
                }
                paint.applied(a,r);
            }
        }else{
            const a=s[key],holes=key==='holes',n=holes?t.n-1:t.n;
            if(!a?.target)fail('Expected a writable terrain texture','InvalidOperationException');
            const bytes=S.targets.data(a);
            for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++){
                const k=j*n+i;
                if(holes){
                    const mask=1<<(k&7);
                    if(bytes[k*4])t.holes[k>>3]&=~mask;
                    else t.holes[k>>3]|=mask;
                }else t.heights[k]=Math.min(vertices,a.channel?.[k]??bytes[k*4]*257);
            }
            if(holes)invalidate(t);
            else patch(t,x,y,w,h);
            foliage?.refresh(t,true);
        }
        if(notify)changed(t,key==='heightmap'?null:key,x,y,w,h,true);
    }
    function queue(t,key,r,delay){
        const heights=key==='heightmap';
        pending(planes(t),key+'Pending',r);
        if(heights?delay!==0:!delay)commit(t,key,false);
        if(heights)markLod(t,r.x,r.y,r.width,r.height,delay!==2);
        changed(t,heights?null:key,r.x,r.y,r.width,r.height,heights?delay===2:!delay);
    }
    function copy(t,key,index,r,dest,delay){
        const height=key==='heightmap',edge=height?t.n:dimensions(t,key,index);
        const src=active(r),area=checked({x:dest.x,y:dest.y,width:r.width,height:r.height},edge);
        if(key==='alphamap'){
            const dst=paint.atlas(t,index);
            const bytes=new Uint8Array(r.width*r.height*4);
            for(let j=0;j<r.height;j++){
                const start=((j+r.y)*src.texture.width+r.x)*4;
                bytes.set(src.data.subarray(start,start+r.width*4),j*r.width*4);
            }
            S.pixels.writeUploaded(dst,bytes,dest.x,dest.y,r.width);
        }else transfer(t,key,{...src,rect:r},dest,key==='holes');
        queue(t,key,area,delay);
    }
    function call(name,t,[a,b,c,d,e]){
        switch(name){
            case 'get_heightmapTexture':return plane(t,false);
            case 'get_holesTexture':return plane(t,true);
            case 'get_enableHolesTextureCompression':return +t.compressHoles;
            case 'set_enableHolesTextureCompression':{
                if(!!a===t.compressHoles)return;
                const s=planes(t);
                commit(t,'holes',true);
                release(s.holes);s.holes=null;t.compressHoles=!!a;return;
            }
            case 'SyncHeightmap':return commit(t,'heightmap',false);
            case 'SyncTexture':dimensions(t,a);return commit(t,a,true);
            case 'CopyActiveRenderTextureToHeightmap':return copy(t,'heightmap',0,a,b,c);
            case 'CopyActiveRenderTextureToTexture':
                dimensions(t,a,b);
                return copy(t,a,b,c,d,e);
            case 'DirtyHeightmapRegion':case 'UpdateDirtyRegion':{
                const r=name==='UpdateDirtyRegion'?{x:a,y:b,width:c,height:d}:a;
                checked(r,t.n);plane(t,false);
                return queue(t,'heightmap',r,name==='UpdateDirtyRegion'?(e?0:2):b);
            }
            case 'DirtyTextureRegion':
                checked(b,dimensions(t,a));
                if(a==='holes')plane(t,true);
                return queue(t,a,b,c);
        }
        fail('Unknown terrain target operation '+name);
    }
    return {dispose,discard,update,call};
}
