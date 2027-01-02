// AR Foundation CPU images. Acquire a frame by value. Copies of the C#
// struct share one lease. Queued work owns the bytes until it finishes,
// even if the caller disposes its image immediately after ConvertAsync.
function polyARCameraImages(M,S,C){
    const {value,sub}=C.values,views=polyStorageViews(S),{v2,copy}=M;
    const image=sub+'XRCpuImage',params=image+'+ConversionParams',plane=image+'+Plane',request=image+'+AsyncConversion';
    const types=new Set([image,params,plane,request]);
    const leases=new Set(),jobs=new Set(),sources=new Map();
    const limit=16*1024*1024;
    let used=0,serial=1,closed=false;
    const bad=(kind,text)=>{throw S.exception(text,'System.'+kind+'Exception')};
    const invalid=message=>bad('InvalidOperation',message);
    const range=message=>bad('ArgumentOutOfRange',message);
    const raw=x=>x?.$box?x.value:x;
    function zero(type){
        if(type===image)return value(type,{lease:null,dimensions:v2(),format:0,timestamp:0,planeCount:0});
        if(type===params)return value(type,{inputRect:{x:0,y:0,width:0,height:0},outputDimensions:v2(),outputFormat:0,transformation:0});
        if(type===request)return value(type,{job:null,conversionParams:zero(params)});
        if(type===plane)return value(type,{data:S.zero('Unity.Collections.NativeArray`1'),pixelStride:0,rowStride:0});
    }
    function retain(src){
        const n=sources.get(src)||0;
        if(!n)used+=src.data.length;
        sources.set(src,n+1);
    }
    function drop(src){
        const n=sources.get(src);
        if(n===1){sources.delete(src);used-=src.data.length}
        else sources.set(src,n-1);
    }
    function readable(frame){
        if(closed||!frame)return null;
        const {width:w,height:h}=frame;
        const gray=frame.format===3,area=w*h;
        // Hold one byte array across all leases of this frame. Pull it
        // only on first acquisition. The native frame can expire meanwhile.
        if(frame.readImage){
            if(used+(gray?area:area*3/2)>limit)return null;
            try{frame.data=frame.readImage()}catch{frame.data=null}
            frame.readImage=null;
        }
        const data=frame.data;
        if(!Number.isInteger(w)||w<=0||w>8192||!Number.isInteger(h)||h<=0||h>8192||!data||
            !ArrayBuffer.isView(data)||Object.prototype.toString.call(data)!=='[object Uint8Array]'||area>4194304||!Number.isFinite(frame.timestamp)||
            (!gray&&(frame.format!==1||(w|h)&1))||data.length!==(gray?area:area*3/2)||
            (!sources.has(frame)&&used+data.length>limit))return null;
        return data;
    }
    function acquire(frame){
        if(leases.size>=8)return null;
        const data=readable(frame);
        if(!data)return null;
        const {width:w,height:h}=frame,gray=frame.format===3;
        retain(frame);
        const lease={$type:'$arImage',id:serial++,src:frame,data,planes:[],live:true};
        leases.add(lease);
        return value(image,{lease,dimensions:v2(w,h),format:frame.format,timestamp:frame.timestamp,planeCount:gray?1:3});
    }
    function release(lease){
        if(!lease?.live)return;
        leases.delete(lease);lease.live=false;
        for(const p of lease.planes){
            if(!p)continue;
            p.data.block.data=null;p.data.block.live=false;
        }
        drop(lease.src);
        lease.planes=lease.src=lease.data=null;
    }
    function getPlane(x,index){
        const l=x.lease,{width:w,height:h}=l.src;
        if((index|0)!==index||index<0||index>=x.planeCount)range('Plane index outside the image');
        if(!l.planes[index]){
            // SPECS supplies NV21, interleaved V,U. AndroidYuv420_888
            // exposes Y, U and V in that order. The final chroma sample
            // has no trailing padding, as on Android camera surfaces.
            const area=w*h,start=index===0?0:area+(index===1?1:0);
            const bytes=index===0?area:area/2-1;
            const data=S.buffers.borrow(l.data.subarray(start,start+bytes),1);
            data.readOnly=true;
            l.planes[index]=value(plane,{rowStride:w,pixelStride:index===0?1:2,data});
        }
        return copy(l.planes[index]);
    }
    // Alpha8 / R8, RGB24, RGBA32 / ARGB32 / BGRA32.
    function stride(f){
        switch(f){
            case 1:case 63:return 1;
            case 3:return 3;
            case 4:case 5:case 14:return 4;
            default:return 0;
        }
    }
    function size(v,f){
        const bpp=stride(f);
        if(!bpp)bad('Argument','Unsupported CPU camera texture format');
        if(!v||!Number.isInteger(v.x)||!Number.isInteger(v.y)||v.x<=0||v.y<=0||v.x*v.y*bpp>limit)
            range('Invalid CPU camera output dimensions');
        return v.x*v.y*bpp;
    }
    function plan(x,p){
        const r=p.inputRect,v=p.outputDimensions,f=p.outputFormat;
        const bytes=size(v,f);
        if(![r.x,r.y,r.width,r.height].every(Number.isInteger)||r.x<0||r.y<0||
            r.x+r.width>x.dimensions.x||r.y+r.height>x.dimensions.y||v.x>r.width||v.y>r.height)
            range('The crop must fit the source. Upsampling is not supported');
        if(!Number.isInteger(p.transformation)||(p.transformation&~3))range('Unknown image transformation');
        if(used+bytes>limit)invalid('Camera conversion storage is full. Dispose outstanding requests');
        const src=x.lease.src;
        return {src,bytes,r:copy(r),w:v.x,h:v.y,mirror:p.transformation,f,bpp:stride(f),row:0};
    }
    const clip=x=>x<0?0:x>255?255:x;
    function convert(job,stop){
        const {src,r,w,h,mirror,f,bpp,data:out}=job,W=src.width,uv=W*src.height,bytes=src.data,gray=src.format===3;
        const dx=r.width/w,dy=r.height/h;
        for(;job.row<stop;job.row++){
            const row=job.row,y=r.y+Math.floor(((mirror&1?h-1-row:row)+.5)*dy);
            let dst=row*w*bpp;
            if(bpp===1&&dx===1&&!(mirror&2)){
                const offset=y*W+r.x;
                out.set(bytes.subarray(offset,offset+w),dst);
                continue;
            }
            const base=y*W,chroma=uv+(y>>1)*W;
            for(let col=0;col<w;col++){
                const x=r.x+Math.floor(((mirror&2?w-1-col:col)+.5)*dx);
                const l=bytes[base+x];
                if(bpp===1){out[dst++]=l;continue}
                let red=l,green=l,blue=l;
                if(!gray){
                    // The stream does not expose a color matrix. Use the
                    // video-range BT.601 transform for CPU RGB conversion.
                    const at=chroma+(x&~1),v=bytes[at]-128,u=bytes[at+1]-128,c=298*(l-16)+128;
                    red=clip((c+409*v)>>8);
                    green=clip((c-100*u-208*v)>>8);
                    blue=clip((c+516*u)>>8);
                }
                if(job.colors){
                    out[row*w+col]=job.bytesOnly?M.color(red,green,blue,255):
                        M.color(Math.fround(red/255),Math.fround(green/255),Math.fround(blue/255),1);
                    continue;
                }
                if(f===5)out[dst++]=255;
                out[dst++]=f===14?blue:red;out[dst++]=green;out[dst++]=f===14?red:blue;
                if(f===4||f===14)out[dst++]=255;
            }
        }
    }
    // WebCamTexture uses the Unity texture origin at the bottom left.
    function colors(src,x,y,w,h,bytesOnly,output){
        if(!readable(src))invalid('The camera frame is no longer available');
        const data=output||new Array(w*h);
        if(w&&h)convert({src,r:{x,y:src.height-y-h,width:w,height:h},w,h,mirror:1,
            bpp:4,row:0,data,colors:true,bytesOnly},h);
        return data;
    }
    function write(x,p,dest,length){
        const job=plan(x,p),n=job.bytes;
        if(length!==undefined){
            if(!Number.isInteger(length)||length<n)range('Destination buffer is too short');
            if(!S.pointers)invalid('Camera conversion requires a writable byte buffer');
        }else{
            if(!dest?.block)bad('Argument','Expected a byte slice');
            S.buffers.check(dest,true);
            if(S.buffers.count(dest)<n)range('Destination slice is too short');
        }
        job.data=new Uint8Array(n);
        convert(job,job.h);
        if(length!==undefined){S.pointers.transfer(dest,job.data,true);return}
        const block=dest.block;
        if(block.data instanceof Uint8Array&&block.stride===1&&!dest.stride)
            block.data.set(job.data,dest.start||0);
        else for(let i=0;i<n;i++)S.buffers.writeNumeric(dest,i,job.data[i]);
    }
    function enqueue(x,p,callback){
        if(callback===null)bad('ArgumentNull','An image conversion callback is required');
        if(jobs.size>=16)invalid('Dispose outstanding camera requests');
        const job=plan(x,p);
        job.$type='$arConversion';job.id=serial++;job.status=1;
        job.data=new Uint8Array(job.bytes);job.view=new DataView(job.data.buffer);
        job.callback=callback;job.settings=copy(p);
        retain(job.src);used+=job.bytes;jobs.add(job);
        if(!callback)return value(request,{job,conversionParams:copy(p)});
    }
    function dispose(job){
        if(!job||!jobs.delete(job))return;
        if(job.src)drop(job.src);
        views.release(job);
        job.status=0;used-=job.bytes;
        job.callback=job.data=job.view=job.src=null;
    }
    function advance(){
        // Bound each update and defer work queued from within a callback.
        let budget=65536;
        for(const job of [...jobs]){
            if(job.status!==1&&job.status!==2)continue;
            if(budget<job.w)break;
            job.status=2;
            const end=Math.min(job.h,job.row+Math.floor(budget/job.w));
            budget-=(end-job.row)*job.w;
            try{convert(job,end);if(job.row===job.h)job.status=3}
            catch(e){job.status=4;S.reportCallback(e,'XRCpuImage.ConvertAsync')}
            if(job.status!==2){
                drop(job.src);job.src=null;
                if(job.callback){
                    try{
                        const array=job.status===3?views.borrow(job,{offset:0,length:job.bytes},'Byte'):
                            S.zero('Unity.Collections.NativeArray`1');
                        S.broadcast(job.callback,[job.status,copy(job.settings),array]);
                    }catch(e){S.reportCallback(e,'XRCpuImage callback')}
                    finally{dispose(job)}
                }
            }
            if(budget<=0)break;
        }
    }
    function close(){
        closed=true;
        for(const l of leases)release(l);
        for(const j of jobs)dispose(j);
    }
    const fields=[['inputRect','x'],['inputRect','y'],['inputRect','width'],['inputRect','height'],
        ['outputDimensions','x'],['outputDimensions','y'],['outputFormat'],['transformation']];
    function identity(type,x){
        if(type===params)return fields.map(([k,a])=>a?x[k][a]:x[k]);
        if(type===image)return [x.lease?.id||0];
        if(type===request)return [x.job?.id||0];
        return [x.pixelStride,x.rowStride,S.boxes.hash(x.data?.block)];
    }
    function call(type,name,target,args,generic,param){
        const x=raw(S.get(target)),[a,b,c]=args;
        if(name==='Equals'||name.startsWith('op_')){
            const left=name==='Equals'?x:raw(a),right=raw(name==='Equals'?a:b);
            const equal=left?.$type===type&&right?.$type===type&&
                identity(type,left).every((n,i)=>n===identity(type,right)[i]);
            return +(equal!==(name==='op_Inequality'));
        }
        if(name==='GetHashCode')return identity(type,x).reduce((h,n)=>Math.imul(h,397)^n,0);
        if(name==='ToString'){
            if(type===image)return x.dimensions.x+'x'+x.dimensions.y+' camera image, '+x.planeCount+' planes, '+x.timestamp+'s';
            if(type===params)return x.inputRect.width+'x'+x.inputRect.height+' to '+x.outputDimensions.x+'x'+x.outputDimensions.y;
            return type===plane?'Camera plane, row stride '+x.rowStride:'Camera image conversion ('+(x.job?.status||0)+')';
        }
        if(type===plane&&name==='.ctor'){
            const p=value(plane,{rowStride:a,pixelStride:b,data:copy(c)});
            if(target?.$ref)S.write(target,p);
            return p;
        }
        if(type===params){
            if(name==='.ctor'){
                const p=zero(params);
                if(a){
                    p.inputRect.width=a.dimensions.x;p.inputRect.height=a.dimensions.y;
                    p.outputDimensions=copy(a.dimensions);p.outputFormat=b;p.transformation=c??0;
                }
                if(target?.$ref)S.write(target,p);
                return p;
            }
            if(name.startsWith('set_')&&Object.hasOwn(x,name.slice(4))){
                const p=copy(x);p[name.slice(4)]=copy(a);
                if(target?.$ref)S.write(target,p);else Object.assign(x,p);
                return;
            }
        }
        if(type===request){
            if(name==='get_status')return x.job?.status??0;
            if(name==='Dispose'){dispose(x.job);return}
            if(name==='GetData'){
                const job=x.job;
                if(job?.status!==3)invalid('The image conversion has not completed');
                const layout=typeof generic==='object'&&generic?.layout?generic.layout:
                    typeof param==='object'&&param?.layout?param.layout:(generic||'Byte').replace(/^System\./,'');
                return views.borrow(job,{offset:0,length:job.bytes},layout);
            }
        }
        if(name.startsWith('get_')&&Object.hasOwn(x,name.slice(4)))return copy(x[name.slice(4)]);
        if(type===image){
            if(name==='get_width')return x.dimensions.x;
            if(name==='get_height')return x.dimensions.y;
            if(name==='get_valid')return +!!x.lease?.live;
            if(name==='FormatSupported')return +(x.format!==0&&stride(a)>0);
            if(name==='Dispose'){release(x.lease);return}
            if(!x.lease?.live)invalid('The CPU camera image is not valid');
            if(name==='GetPlane')return getPlane(x,a);
            if(name==='GetConvertedDataSize'){
                const v=a.outputDimensions||a;
                if(v.x>x.dimensions.x||v.y>x.dimensions.y)range('Output is larger than the camera image');
                return size(v,a.outputFormat??b);
            }
            if(name==='Convert')return write(x,a,b,c);
            if(name==='ConvertAsync')return enqueue(x,a,b);
        }
        throw Error(type+'.'+name);
    }
    return {handles:t=>types.has(t),call,zero,advance,acquire,colors,close};
}
