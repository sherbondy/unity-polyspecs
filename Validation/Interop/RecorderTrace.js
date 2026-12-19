function polyExtension(){}
polyExtension.beforeTick=(function(){
    const values=[],keys=[['r'],[],['a'],null,[],['r'],[],['p'],null,null,null,null,null,null];
    let frame=0,checks=0,finished=false;
    function valid(result){
        if(!result)throw Error('Recorder shortcut failed at step '+(checks+1));
        checks++;
    }
    return function(s){
        if(finished)return;
        frame++;
        if(frame===1)s.actions.setKeys([]);
        if(frame<4)return;
        const i=frame-4;
        if(i>=1&&i<=keys.length){
            const scene=s.find('InputRecorder').scripts[0],trace=scene.m_EventTrace,replay=scene.m_ReplayController;
            const keyboard=s.actions.call('InputSystem.Keyboard','get_current',null,[]);
            function down(name){
                const key=s.actions.call('InputSystem.Keyboard','get_'+name+'Key',keyboard,[]);
                return s.actions.call('InputSystem.Controls.ButtonControl','get_isPressed',key,[]);
            }
            const active=!!trace?.enabled,playing=!!replay&&!replay.finished,a=down('a'),r=down('r'),p=down('p');
            values.push(+active,trace?.count||0,trace?.bytes||0,+playing,replay?.position||0,a,r,p);
            if(i===1)valid(active&&r);
            if(i===3)valid(a&&trace.count>=4);
            if(i===5)valid(!a);
            if(i===6)valid(!active&&r);
            if(i===8)valid(playing&&p);
            if(i===9)valid(!a);
            if(i===10||i===11)valid(a);
            if(i===12)valid(!a);
            if(i===13)valid(!playing);
            if(i===14)valid(!active&&!playing&&!a);
        }
        if(keys[i])s.actions.setKeys(keys[i]);
        if(frame<65)return;
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        const raw=new Uint8Array(values.length*4),view=new DataView(raw.buffer);
        for(let j=0;j<values.length;j++)view.setFloat32(j*4,values[j],true);
        for(let j=0;j<raw.length;j+=384)
            print('[PolySpecs] Recorder data '+j+' '+Base64.encode(raw.slice(j,j+384)));
        print('[PolySpecs] Recorder | '+checks+' checks, '+values.length+' measurements PASS');
        finished=true;
    };
})();
