// Observe the actual method table in this validation Lens only.
const initialScene=polyScene;
let entries,handlers;
polyScene=function(doc,program,adapter,native){
    entries=new Array(program.length).fill(0);
    const observed=program.map((fn,id)=>function(runtime,args){
        entries[id]++;
        return fn(runtime,args);
    });
    const state=initialScene(doc,observed,adapter,native);
    handlers=Object.create(null);
    const original=state.bundles.call;
    state.bundles.call=function(type,name,target,args,tag){
        if(type==='Networking.DownloadHandlerAssetBundle'){
            const key=name==='.ctor'?name+'-'+tag+'-'+args.length:name;
            handlers[key]=(handlers[key]||0)+1;
        }
        return original(type,name,target,args,tag);
    };
    return state;
};
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        if(++frame!==65)return;
        for(let i=0;i<entries.length;i+=64)
            print('[PolySpecs] DLL entries '+i+' '+JSON.stringify(entries.slice(i,i+64)));
        print('[PolySpecs] Bundle handlers '+JSON.stringify(handlers));
        const t=s.find('Client').scripts[0];
        if(!t.complete||t.failure)throw Error('Downloads stopped at '+t.checks+' '+t.failure);
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        const raw=new Uint8Array(t.count*4),view=new DataView(raw.buffer);
        for(let i=0;i<t.count;i++)view.setFloat32(i*4,t.samples[i],true);
        for(let i=0;i<raw.length;i+=384)
            print('[PolySpecs] Downloads data '+i+' '+Base64.encode(raw.slice(i,i+384)));
        print('[PolySpecs] Downloads | '+t.checks+' checks, '+t.count+' measurements PASS');
    };
})();
