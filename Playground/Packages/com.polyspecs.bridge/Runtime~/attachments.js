// RenderBuffer is a logical handle. A physical display is never exposed as
// readable texture memory. Color and depth remain distinct identifiers even
// when both refer to a single RenderTexture.
function polyAttachments(M,S){
    const setup='RenderTargetSetup',binding='Rendering.RenderTargetBinding';
    const identifier='Rendering.RenderTargetIdentifier';
    const reject=message=>{throw S.exception(message,'System.NotSupportedException')};
    const invalid=message=>{throw S.exception(message,'System.ArgumentException')};
    const save=(x,value)=>{
        if(x?.$ref)S.write(x,value);
        else if(x)Object.assign(x,value);
        return value;
    };
    const buffer=(texture,depth=false)=>({$type:'RenderBuffer',$struct:true,texture,depth,display:!texture});
    const handle=b=>({$type:identifier,$struct:true,texture:b.texture,buffer:b.depth?2:1,display:b.display});
    const array=a=>Array.isArray(a)?a:[a];
    function call(type,op,target,args){
        const [a,b,c,d,e,f,g,h]=args;
        if(type===setup){
            const colors=array(a);
            if(!colors.length)invalid('Expected at least one color buffer');
            const list=Array.isArray(e);
            return save(target,{$type:setup,$struct:true,color:colors,depth:b,mipLevel:c??0,
                cubemapFace:d??-1,depthSlice:list?0:e??0,colorLoad:list?e:colors.map(()=>0),
                colorStore:list?f:colors.map(()=>0),depthLoad:g??0,depthStore:h??0});
        }
        if(op==='.ctor'){
            const from=a?.$type===setup;
            return save(target,{$type:binding,$struct:true,flags:0,
                colorRenderTargets:from?a.color.map(handle):array(a),depthRenderTarget:from?handle(a.depth):d,
                colorLoadActions:from?a.colorLoad:array(b),colorStoreActions:from?a.colorStore:array(c),
                depthLoadAction:from?a.depthLoad:e,depthStoreAction:from?a.depthStore:f});
        }
        const x=S.get(target),key=op.slice(4);
        if(op.startsWith('get_'))return x[key]??(key==='flags'||key.endsWith('Action')?0:null);
        if(op.startsWith('set_')){x[key]=a;return}
        reject('Unknown render attachment operation '+op);
    }

    function slice(mip=0,face=-1,layer=0){
        if(mip!==0||face!==-1||layer!==0&&layer!==-1)
            reject('Rendering requires mip 0 and a single 2D surface');
    }

    function bind(args,sig,resolve){
        const [a,b,c,d,e,f]=args,types=sig?.split('/')||[];
        let color=a,depth,load=0,store=0,zLoad=0,zStore=0,face=-1;
        function select(m,f=-1,l){
            if(S.cubes&&Number.isInteger(f)&&f>=0&&f<6){face=f;return slice(m,-1,l)}
            slice(m,f,l);
        }
        if(a?.$type===binding||a?.$type===setup){
            const legacy=a.$type===setup;
            const v=legacy?call(binding,'.ctor',null,[a]):a;
            if(legacy)select(a.mipLevel,a.cubemapFace,a.depthSlice);
            else select(b,c,d);
            if(v.flags)reject('RenderTargetFlags require a native render pass');
            if(!v.colorRenderTargets||!v.colorLoadActions||!v.colorStoreActions||
                v.colorRenderTargets.length!==v.colorLoadActions.length||
                v.colorRenderTargets.length!==v.colorStoreActions.length)
                invalid('Supply one load and store action for every color target');
            color=v.colorRenderTargets;depth=v.depthRenderTarget;load=v.colorLoadActions[0];
            store=v.colorStoreActions[0];zLoad=v.depthLoadAction;zStore=v.depthStoreAction;
        }else if(types[1]==='RenderBufferLoadAction'){
            load=b;store=c;
            if(types[3]==='RenderTargetIdentifier'){depth=d;zLoad=e;zStore=f}
            else {zLoad=d??b;zStore=e??c}
        }else if(types[1]==='RenderBuffer'||types[1]==='RenderTargetIdentifier'||b?.$type==='RenderBuffer'||b?.$type===identifier){
            depth=b;select(c,d,e);
        }else select(b,c,d);
        if(Array.isArray(color)){
            if(color.length!==1)reject('Multiple simultaneous color attachments are unavailable on Lens');
            color=color[0];
        }
        const unwrap=v=>v?.$type==='RenderBuffer'?v.texture:resolve?resolve(v):v?.$type===identifier?v.texture:v;
        if(color?.depth===true||color?.buffer===2)invalid('The color attachment must be a color buffer');
        const surface=unwrap(color);
        if(depth&&depth.builtin!==0){
            const z=depth.builtin===3&&surface?surface:unwrap(depth);
            if(z&&z!==surface)reject('Separate depth attachments cannot be bound to a Lens color surface');
        }
        for(const action of [store,zStore]){
            if(action===1||action===2)reject('Resolving multisampled attachments needs a multisample target');
            if(action!==0&&action!==3)invalid('Invalid render buffer store action');
        }
        for(const action of [load,zLoad]){
            if(action===1)invalid('Clear the target with ClearRenderTarget after binding it');
            if(action!==0&&action!==2)invalid('Invalid render buffer load action');
        }
        if(surface?.dimension===4&&face<0)invalid('Select a CubemapFace');
        S.targets.select(face<0?surface:S.cubes.face(surface,face));
        // DontCare explicitly permits the previous contents to be dropped.
        if(load===2&&surface){surface.cpu=null;surface.background=null;surface.revision++}
    }
    return {call,handle,buffer,slice,bind};
}
