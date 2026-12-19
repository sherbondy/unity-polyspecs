function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        const i=frame;
        s.actions.setGamepad({layout:"Gamepad",buttonSouth:i>=3&&i<8||i>=11&&i<13||i>=15&&i<18||i>=19&&i<20||i>=23&&i<26||i===28||i>=32&&i<35||i===38,
            buttonEast:i===2||i>=18&&i<20||i>=22&&i<26||i>=31&&i<35,
            rightTrigger:i===6?.25:i>=7&&i<=9?.6:i===10?.8:i>=14&&i<=17?1:0,
            leftTrigger:i===3||i===16?.2:i===4||i===14||i===21?.55:i===5||i===13?.9:i>=6&&i<10||i===15||i>=22&&i<=24||i===31?1:i===10||i===17||i===25?.4:0,
            buttonWest:i===6||i===9||i===12||i===14||i===24||i===28||i===33,
            rightShoulder:i===4||i===8||i===12||i===16||i===21||i===25||i===32});
        if(++frame!==65)return {frameDelta:.02};
        const t=s.find('Client').scripts[0];
        if(!t.complete||t.failure)throw Error('Shortcut stopped at '+t.checks+' '+t.failure);
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        const raw=new Uint8Array(t.count*4),view=new DataView(raw.buffer);
        for(let i=0;i<t.count;i++)view.setFloat32(i*4,t.samples[i],true);
        for(let i=0;i<raw.length;i+=384)
            print('[PolySpecs] Shortcut data '+i+' '+Base64.encode(raw.slice(i,i+384)));
        print('[PolySpecs] Shortcut | '+t.checks+' checks, '+t.count+' measurements PASS');
    };
})();
