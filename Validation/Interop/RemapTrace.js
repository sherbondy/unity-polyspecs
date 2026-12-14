// Compare the same C# component with InputTestFixture in Play Mode. Times
// are based on the sampled unscaled clock, never a fixed display rate.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let step=0,begin=0;
    const requireValue=(ok,reason)=>{if(!ok)throw Error('Control map step '+step+' '+reason)};
    function compare(rows,expected,count){
        requireValue(count===expected.length,'length '+count);
        for(let i=0;i<count;i++)requireValue(rows[i]===expected[i],'index '+i+' '+rows[i]+' expected '+expected[i]);
    }
    return function(s){
        if(step===15)return;
        const d=s.find('Bindings').scripts.find(x=>x.$type.endsWith('ControlMapProbe'));
        const action=d.launch,io=s.actions,now=s.time.unscaledTime;
        const reference=remapReference;
        requireValue(step===0||now-begin<2,'timeout');
        switch(step){
            case 0:
                io.setGamepad({});io.setKeys([]);
                if(!d.count)return;
                compare(d.facts,reference.facts,d.count);
                compare(d.text,reference.text,d.used);
                d.command=1;break;
            case 1:requireValue(!action.enabled,'start');io.setKeys(['enter']);break;
            case 2:io.setKeys([]);break;
            case 3:
                requireValue(!action.enabled,'exclusion');
                if(now-begin<.075)return;
                io.setKeys(['q']);break;
            case 4:
                requireValue(!d.presses,'captured event');
                if(!action.enabled)return;
                requireValue(action.bindings[0].path==='<Keyboard>/q','path');
                io.setKeys([]);break;
            case 5:io.setKeys(['q']);break;
            case 6:io.setKeys([]);break;
            case 7:d.command=1;break;
            case 8:io.setKeys(['escape']);break;
            case 9:io.setKeys([]);requireValue(d.abort===1,'cancel path');break;
            case 10:d.command=3;break;
            case 11:
                if(!action.enabled)return;
                requireValue(d.abort===2,'timeout callback');
                d.command=1;break;
            case 12:d.command=2;break;
            case 13:
                for(const name of ['complete','abort','global','mapEvents','presses','releases'])
                    requireValue(d[name]===reference[name],name+' '+d[name]+' expected '+reference[name]);
                requireValue(action.enabled&&action.bindings[0].path==='<Keyboard>/q','restored action');
                d.command=4;break;
            case 14:
                requireValue(action.bindings[0].path==='<Keyboard>/space','reset');
                print('[PolySpecs] '+d.count+' binding checks, '+d.used+' labels and 4 operations PASS');break;
        }
        begin=now;step++;
    };
})();
