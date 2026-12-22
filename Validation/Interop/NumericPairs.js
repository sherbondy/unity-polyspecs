// Intern repeated numeric outputs so the entire run fits in the log.
// Keep signed zeros distinct. NaNs compare by category. Bit-cast and
// hash results travel as exact integer lanes, including NaN sign bits.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const dictionary=new Map();
    let seen=0,values=0,cases=0,done=false;
    return function(s){
        if(done)return;
        const t=s.find('Client').scripts[0];
        const label=t.captureName;
        if(label!=='Lattice'&&label!=='Compass')throw Error('Unknown client');
        if(!t.page)return;
        if(t.page!==++seen)throw Error('Missing numeric page '+seen);
        const v=t.suite;
        if(!v.steps||v.boundaries[v.steps-1]!==v.used)throw Error('Incomplete numeric page '+seen);
        const payload=new Uint8Array(2+v.steps*2+10*v.used),raw=new DataView(payload.buffer);
        let cursor=0;
        function put(value){raw.setUint16(cursor,value,true);cursor+=2}
        put(v.steps);
        for(let i=0;i<v.steps;i++)put(v.boundaries[i]);
        for(let i=0;i<v.used;i++){
            const x=v.data[i];
            if(typeof x!=='number')throw Error('Missing result '+seen+' '+i);
            const key=x===0&&1/x<0?'-0':x;
            const token=dictionary.get(key);
            if(token!==undefined){put(token);continue}
            if(dictionary.size<65535)dictionary.set(key,dictionary.size);
            put(65535);
            raw.setFloat64(cursor,Number.isNaN(x)?NaN:x,true);cursor+=8;
        }
        for(let i=0;i<cursor;i+=384)
            print('[PolySpecs] '+label+' data '+seen+' '+i+' '+Base64.encode(payload.slice(i,Math.min(i+384,cursor))));
        cases+=v.steps;values+=v.used;
        if(!t.complete)return;
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        print('[PolySpecs] '+label+' | '+cases+' calls, '+values+' values captured');
        done=true;
    };
})();
