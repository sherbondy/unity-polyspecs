// WebCamTexture uses the same camera feed and frame lifetime as AR
// Foundation. Only opt-in standalone exports can contain a live source.
function polyWebCamTexture(M,S,bridge){
    const {value,streams,cpu,discover,clear,refresh,present}=bridge;
    const texture='WebCamTexture',device='WebCamDevice',entries=new Map();
    const bad=(kind,text)=>{throw S.exception(text,'System.'+kind+'Exception')};
    const blank=()=>value(device,{name:null,availableResolutions:null,depthCameraName:null,
        isFrontFacing:false,isAutoFocusPointSupported:false,kind:0});
    let next=0,paused=false,closed=false;
    function groups(){
        const rows=new Map();
        for(const candidate of present()?discover():[]){
            const src=candidate.row,key=src.sensor||src.name||'World';
            if(!rows.has(key)){
                const base=src.name||'World';
                let name=base,n=1;
                while([...rows.values()].some(t=>t.name===name))name=base+' '+(++n);
                rows.set(key,{name,modes:[]});
            }
            rows.get(key).modes.push(src);
        }
        return [...rows.values()];
    }
    function devices(){
        return groups().map(({name,modes})=>{
            const result=blank(),seen=new Set();
            result.name=name;
            result.availableResolutions=[];
            for(const {width,height,fps} of modes){
                const rate=Math.round(fps*1000),key=width+','+height+','+rate;
                if(seen.has(key))continue;
                seen.add(key);
                const refreshRateRatio=value('RefreshRate',{numerator:rate,denominator:1000});
                result.availableResolutions.push(value('Resolution',{width,height,refreshRateRatio}));
            }
            return result;
        });
    }
    function best(x){
        const all=groups(),group=x.deviceName?all.find(g=>g.name===x.deviceName):all[0];
        if(!group)return null;
        let choice=null,distance=Infinity,rate=Infinity;
        for(const src of group.modes){
            const w=x.requestedWidth>0?src.width-x.requestedWidth:0;
            const h=x.requestedHeight>0?src.height-x.requestedHeight:0;
            const dt=x.requestedFPS>0?Math.abs(src.fps-x.requestedFPS):0;
            const area=w*w+h*h;
            if(area<distance||area===distance&&dt<rate){choice=src;distance=area;rate=dt}
        }
        return choice&&{source:choice,deviceName:group.name};
    }
    function create(args){
        const named=typeof args[0]==='string'||args.length&&args[0]==null;
        const at=named?1:0,id=':camera:web:'+(++next);
        const x={$type:texture,id,name:'',deviceName:named?args[0]||'':'',
            requestedWidth:args[at]??0,requestedHeight:args[at+1]??0,requestedFPS:args[at+2]??0,
            width:16,height:16,autoFocusPoint:null,filter:1,wrap:1,format:4,mipmapCount:1,
            dimension:2,readable:true,sRGB:true,updateCount:0};
        entries.set(id,{x,active:false,session:null,latest:null,current:null,updated:false});
        return x;
    }
    function discard(row){
        row.latest=row.current=null;
        row.updated=false;
        clear(row.x.id);
    }
    function stop(row,suspend=false){
        if(!suspend)row.active=false;
        const prev=row.session;
        row.session=null;
        discard(row);
        prev?.close();
    }
    function play(row){
        if(closed||row.session)return;
        if(paused){row.active=true;return}
        const x=row.x,mode=best(x);
        row.active=false;
        if(!mode)return;
        row.session=streams.open(mode.source,frame=>{row.latest=frame});
        if(!row.session||row.session.failed){stop(row);return}
        x.deviceName=mode.deviceName;
        row.active=true;
    }
    function tick(){
        if(paused||closed)return;
        for(const row of entries.values()){
            row.updated=false;
            if(!row.active)continue;
            if(!row.session)play(row);
            if(!row.session)continue;
            if(row.session.failed||!present()){stop(row);continue}
            if(row.session.interrupted){discard(row);continue}
            const f=row.latest;row.latest=null;
            if(!f||row.current&&f.ns<=row.current.ns)continue;
            row.current=f;row.updated=true;
            const x=row.x;
            x.width=f.width;x.height=f.height;
            x.updateCount=(x.updateCount+1)>>>0;
            refresh(x.id);
        }
    }
    function pixels(row,name,args){
        const src=row.current;
        if(!src)bad('InvalidOperation','No camera frame is available');
        const single=name==='GetPixel',bytes=name==='GetPixels32',region=single||args.length===4;
        const x=region?args[0]:0,y=region?args[1]:0;
        const w=single?1:region?args[2]:src.width,h=single?1:region?args[3]:src.height;
        if(![x,y,w,h].every(Number.isInteger)||x<0||y<0||w<0||h<0||x+w>src.width||y+h>src.height)
            bad('ArgumentOutOfRange','Pixel rectangle is outside the camera image');
        const output=bytes?args[0]:null;
        if(output!=null&&output.length!==w*h)bad('Argument','Color32 array must match the camera dimensions');
        const data=cpu.colors(src,x,y,w,h,bytes,output);
        return single?data[0]:data;
    }
    function call(type,name,target,args){
        const x=S.get(target),a=args[0],key=name.slice(4);
        if(type===device){
            if(name.startsWith('get_')&&Object.prototype.hasOwnProperty.call(x,key)){
                const t=x[key];
                return key==='availableResolutions'&&t?t.map(q=>M.copy(q)):typeof t==='boolean'?+t:t;
            }
        }else if(type===texture){
            if(name==='.ctor')return create(args);
            if(name==='get_devices')return devices();
            const row=entries.get(x?.id);
            if(!row)bad('ObjectDisposed','WebCamTexture was destroyed');
            switch(name){
                case 'Play':return play(row);
                case 'Pause':case 'Stop':return stop(row);
                case 'get_didUpdateThisFrame':return +row.updated;
                case 'get_isPlaying':return +(!!row.session&&!row.session.failed);
                case 'get_videoRotationAngle':case 'get_videoVerticallyMirrored':case 'get_isDepth':return 0;
                case 'get_autoFocusPoint':return x.autoFocusPoint?M.copy(x.autoFocusPoint):null;
                case 'set_autoFocusPoint':x.autoFocusPoint=a&&a.x>=0?M.copy(a):null;return;
                case 'get_deviceName':case 'get_requestedWidth':case 'get_requestedHeight':case 'get_requestedFPS':return x[key];
                case 'set_deviceName':case 'set_requestedWidth':case 'set_requestedHeight':case 'set_requestedFPS':
                    if(!row.session)x[key]=key==='deviceName'?a||'':a;
                    return;
                case 'GetPixel':case 'GetPixels':case 'GetPixels32':return pixels(row,name,args);
            }
        }
        throw Error(type+'.'+name);
    }
    function destroy(x){
        const row=entries.get(x.id);
        if(!row)return;
        stop(row);clear(x.id,true);entries.delete(x.id);x.$dead=true;
    }
    function pause(on){
        paused=!!on;
        if(on)for(const row of entries.values())if(row.active)stop(row,true);
    }
    function close(){
        closed=true;
        for(const {x} of entries.values())destroy(x);
    }
    return {handles:t=>t===texture||t===device,zero:t=>t===device?blank():null,
        call,tick,pause,close,destroy,lookup:id=>entries.get(id)?.x,asset:id=>streams.upload(entries.get(id)?.current)};
}
