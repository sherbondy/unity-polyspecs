// Read only the label and result produced by the C# client. Emit raw
// UTF-16LE so that newlines, emoji and whitespace survive the log.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,seen=0,done=false;
    return function(s){
        if(done)return;
        ++frame;
        const t=s.find('Client').scripts[0];
        if(!t.step)return;
        if(t.step===seen){
            if(frame<64)return;
            s.apiUsage.emit(message=>print('[PolySpecs] '+message));
            print('[PolySpecs] Scribe | '+seen+' values captured');
            done=true;
            return;
        }
        if(t.step!==++seen||typeof t.value!=='string'||!/^[A-Za-z]+$/.test(t.label))
            throw Error('Missing Scribe result '+seen);
        const bytes=new Uint8Array(2*t.value.length);
        for(let i=0;i<t.value.length;++i){
            const c=t.value.charCodeAt(i);
            bytes[i*2]=c&255;
            bytes[i*2+1]=c>>>8;
        }
        for(let i=0;i<Math.max(1,bytes.length);i+=384)
            print('[PolySpecs] Scribe data '+seen+' '+t.label+' '+bytes.length+' '+i+' '+
                (bytes.length?Base64.encode(bytes.slice(i,Math.min(i+384,bytes.length))):'-'));
    };
})();
