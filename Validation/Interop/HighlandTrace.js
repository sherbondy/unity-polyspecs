function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0;
    return function(s,send,entries,comfort,output){
        if(![9,34,55,90].includes(++tick))return;
        const probe=s.find('Probe').scripts[0],phase=tick===9?1:tick===34?2:tick===55?3:4;
        const expected=highlandReference.checks[Math.min(phase,3)-1]+(phase===4?2:0);
        if(probe.phase!==phase||probe.passed!==expected||probe.error>.0001)
            throw Error('Highland stage '+probe.phase+' checks '+probe.passed+' of '+expected+' error '+probe.error);
        const node=probe.tile.$node;
        if(node.visible!==(phase!==3))throw Error('Terrain visibility at '+phase);
        if(output){
            const t=ProceduralTextureProvider.createFromTexture(output);
            const w=t.getWidth(),h=t.getHeight(),bytes=new Uint8Array(4);
            const pixels=[];
            function at(x){
                t.control.getPixels(Math.floor(w*x),Math.floor(h*.5),1,1,bytes);
                pixels.push([bytes[0],bytes[1],bytes[2],bytes[3]].join('/'));
                if(bytes[3]<8||Math.max(bytes[0],bytes[1],bytes[2])<18)return 'empty';
                if(bytes[0]>bytes[1]*2)return 'red';
                if(bytes[1]>bytes[0]*2)return 'green';
                if(bytes[0]>90&&bytes[1]>90&&bytes[2]<Math.min(bytes[0],bytes[1])*.65)return 'blend';
                return 'unexpected';
            }
            const codes=[at(.24),at(.5),at(.76)];
            if(phase===3?codes.join()!=='empty,empty,empty':
                codes[0]!=='green'||codes[2]!=='red'||codes[1]!== (phase===2?'blend':'empty'))
                throw Error('Highland layers and holes '+phase+' '+codes.join()+' values '+pixels.join());
        }
        if(phase===4)print('[PolySpecs] Highland | elevations, layers, holes, raycasts, resize and neighbors PASS');
    };
})();
