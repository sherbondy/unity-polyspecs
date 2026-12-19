function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        const i=frame;
        s.actions.setGamepad({layout:"Gamepad",rightTrigger:i===8||i===25?.5:i===9||i===26?.75:i===10?1:0,
            leftStick:i>=3&&i<6||i>=8&&i<12||i===17||i>=19&&i<21||i===25?[0,1]:
                i>=6&&i<8||i>=14&&i<17||i===18||i===23?[1,0]:[0,0],
            buttonSouth:i===3||i>=6&&i<14||i>=17&&i<20||i>=23&&i<32});
        if(++frame!==65)return {frameDelta:.02};
        const t=s.find('Client').scripts[0];
        if(!t.complete||t.failure)throw Error('InteractionQueue stopped at '+t.checks+' '+t.failure);
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        const raw=new Uint8Array(t.count*4),view=new DataView(raw.buffer);
        for(let i=0;i<t.count;i++)view.setFloat32(i*4,t.samples[i],true);
        for(let i=0;i<raw.length;i+=384)
            print('[PolySpecs] InteractionQueue data '+i+' '+Base64.encode(raw.slice(i,i+384)));
        print('[PolySpecs] InteractionQueue | '+t.checks+' checks, '+t.count+' measurements PASS');
    };
})();
