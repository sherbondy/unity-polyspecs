// Rectangle packing is independent of image I/O. Preserve input order in
// the returned UVs, even though large images are placed first.
function polyTextureAtlas(M,S) {
    const px=S.pixels,{fmt}=px;
    const invalid=(msg,type='Argument')=>{throw S.exception(msg,'System.'+type+'Exception')};
    function validate(entries,padding,size){
        if(!entries)invalid('Missing atlas inputs','ArgumentNull');
        if(!Number.isInteger(padding)||padding<0||size<1||!Number.isInteger(size))
            invalid('Invalid atlas size or padding');
    }
    const byArea=(a,b)=>b.w*b.h-a.w*a.h||a.i-b.i;
    const byWidth=(a,b)=>b.w-a.w||b.h-a.h||a.i-b.i;
    const byHeight=(a,b)=>b.h-a.h||b.w-a.w||a.i-b.i;
    function layout(ordered,gap,width,height,margin=0){
        // Split the remaining area in the direction that leaves the
        // longest free strip intact. Walk the first child before its
        // sibling, retaining the original input index in the UV table.
        const free=[{x:0,y:0,w:width,h:height}],out=new Array(ordered.length);
        for(const {w,h,i} of ordered){
            const at=free.findIndex(r=>w<=r.w&&h<=r.h);
            if(at<0)return null;
            const slot=free[at],{x,y}=slot;
            const dx=slot.w-w,dy=slot.h-h;
            out[i]={x,y,width:w,height:h};
            const right={x:x+w+gap,y,w:dx-gap,h:dx>dy?slot.h:h};
            const top={x,y:y+h+gap,w:dx>dy?w:slot.w,h:dy-gap};
            const a=dx>dy?top:right,b=dx>dy?right:top;
            // PackTextures leaves a guard band at the end of a strip.
            // GenerateAtlas is a raw rectangle allocator with no guard.
            const first=(dx>dy?top.h:right.w)>margin;
            const second=(dx>dy?right.w:top.h)>margin;
            if(first&&second)free.splice(at,1,a,b);
            else if(first||second)free[at]=first?a:b;
            else free.splice(at,1);
        }
        return out;
    }

    function generate(sizes,padding,size,results){
        validate(sizes,padding,size);
        if(!results)invalid('Missing atlas output list','ArgumentNull');
        // GenerateAtlas accepts fractional pixel sizes. Limit each
        // oversize rectangle independently and preserve its aspect.
        const entries=sizes.map(({x,y},i)=>{
            const factor=Math.min(1,size/Math.max(x,y));
            return {w:Math.fround(x*factor),h:Math.fround(y*factor),i};
        });
        if(entries.some(({w,h})=>!Number.isFinite(w+h)||w<=0||h<=0))return 0;
        // Coordinates are allocated directly in the user-provided
        // square. Searching smaller powers of two changes later offsets.
        const rects=layout(entries,padding,size,size);
        if(!rects)return 0;
        results.length=0;
        for(const r of rects)results.push(r);
        results.$version=(results.$version||0)+1;
        return 1;
    }
    function power(n){
        let side=1;
        while(side<n)side*=2;
        return side;
    }
    function fit(entries,padding,cap,alignment,scaled){
        // Start with the individual dimensions and an area lower
        // bound. Once resampling is required the available square is
        // already at its limit. Keep that resolution for all retries.
        let w=alignment,h=alignment,area=0;
        for(const item of entries){
            area+=item.w*item.h;
            w=Math.max(w,power(item.w));h=Math.max(h,power(item.h));
        }
        if(w>cap||h>cap||area>cap*cap)return null;
        if(scaled)w=h=cap;
        const minSide=Math.floor(Math.sqrt(area));
        while(Math.max(w,h)<minSide){
            if(w<=h)w*=2;else h*=2;
        }
        const orders=[entries.sort(byArea)];
        for(;;){
            // Try alternate orders before resizing any source.
            for(let pass=0;pass<3;pass++){
                if(!orders[pass])orders.push(entries.slice().sort(pass===1?byWidth:byHeight));
                const rects=layout(orders[pass],padding,w,h,padding);
                if(rects)return {w,h,rects};
            }
            if(w===cap&&h===cap)return null;
            if(w<h)w*=2;else h*=2;
        }
    }
    function choose(sizes,max,padding,alignment=1){
        const cap=power(Math.max(8,max));
        // Reduce only the dimensions that individually exceed the
        // maximum first. A large background must not make every icon tiny.
        const limit=n=>{
            while(n>cap)n=Math.floor(n*.5);
            return n;
        };
        const scale=sizes.map((s,i)=>({w:limit(s.width),h:limit(s.height),i}));
        const round=n=>Math.max(alignment,Math.ceil(n/alignment)*alignment);
        let scaled=false;
        for(;;){
            const entries=scale.map(({w,h,i})=>({w:round(w),h:round(h),i}));
            const fitResult=fit(entries,padding,cap,alignment,scaled);
            if(fitResult)return fitResult;
            let changed=false;
            for(const s of scale){
                // Preserve narrow strips and icons once either side is small.
                if(s.w<=4||s.h<=4)continue;
                s.w=Math.max(1,Math.floor(s.w*.75));
                s.h=Math.max(1,Math.floor(s.h*.75));
                changed=true;
            }
            if(!changed)return null;
            scaled=true;
        }
    }
    function paint(atlas,r,texture){
        const src=texture.levels[0],dst=atlas.levels[0];
        const {x,y,width:w,height:h}=r,W=src.width,H=src.height;
        // Sampling an edge when rescaling must not pull in the opposite edge.
        const sample=w===W&&h===H?texture:{...texture,wrapU:1,wrapV:1};
        for(let row=0;row<h;row++){
            const at=(y+row)*dst.width+x;
            if(texture.format===4&&w===W&&h===H){
                const pos=src.offset+row*W*4;
                atlas.data.set(texture.data.subarray(pos,pos+4*w),4*at);
                continue;
            }
            for(let col=0;col<w;col++){
                const c=sample===texture?fmt.read(texture,src,row*W+col):
                    px.bilinear(sample,src,(col+.5)*W/w-.5,(row+.5)*H/h-.5);
                fmt.write(atlas,dst,at+col,c.r,c.g,c.b,c.a);
            }
        }
    }
    function pack(t,textures,padding,max=2048,discard=false){
        validate(textures,padding,max);
        if(!textures.length)return [];
        if(!px.readable(t))invalid('Texture atlas must be readable');
        // Unity reuses a single region when the same Texture2D appears
        // more than once. Distinct objects with identical bytes can still
        // carry different import and sampling settings.
        const lookup=new Map(),inputs=[];
        const indices=textures.map(texture=>{
            if(!texture)invalid('Missing atlas texture');
            if(!lookup.has(texture)){
                lookup.set(texture,inputs.length);
                inputs.push(px.prepare(texture));
            }
            return lookup.get(texture);
        });
        const mips=inputs.some(t=>t.mipmapCount>1);
        const compressed=inputs.every(t=>t.format===10||t.format===12)&&
            (!mips||padding===0&&inputs.every(t=>t.mipmapCount>1));
        const target=inputs.some(t=>t.format===12)?12:10;
        if(compressed)padding=Math.ceil(padding/4)*4;
        const cap=Math.min(4096,max);
        const found=choose(inputs.map(v=>v.levels[0]),cap,padding,compressed?4:1);
        if(!found)return null;
        const {w,h,rects}=found;
        const atlas=fmt.plan(w,h,4,mips&&!compressed?-1:1,t.sRGB!==false);
        if(atlas.bytes>16777216)throw S.exception('Texture atlas exceeds the 16 MiB working set');
        atlas.data=new Uint8Array(atlas.bytes);
        atlas.view=new DataView(atlas.data.buffer);
        for(let i=0;i<inputs.length;i++)paint(atlas,rects[i],inputs[i]);
        px.buildMips(atlas);
        const next=compressed?S.images.compress(atlas,target,true):atlas;
        px.install(t,next,next.data,discard);
        return indices.map(i=>{
            const r=rects[i];
            return {x:r.x/w,y:r.y/h,width:r.width/w,height:r.height/h};
        });
    }
    return {generate,pack};
}
