// Play by pointing or poking, including tracking loss. The extension only
// reads scene state and submits input. Board logic runs in the exported C#.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const action=[];
    let level=0,turn=0,pokes=0,rays=0,start=false,done=false,finished=0;
    function press(key,poke,moves,lamps,after){
        action.push({key,poke,level,moves,lamps,after});
    }
    press('hint',true,0,0,'hint');
    press(12,false,1,1);
    press('undo',true,0,0);
    press(12,false,1,1);
    press('reset',false,0,0);
    const solution=[[12,16,8],[6,1,12,18,18,16,21],[20,16,16,11,1,17,7,8,9,18,23,23]];
    for(let k=0;k<solution.length;k++){
        solution[k].forEach((key,i)=>press(key,(k+i)%2===1,i+1,i===solution[k].length-1?3:null));
        level=(level+1)%3;
        press('hint',k!==1,0,0,'next');
    }
    const path=[.23,.165,.11,.075,.05,.027,.014,.004,-.006,.002,.056,.12,.2,.26];
    let hover=false,down=false,frame=0,at=0;
    function check(ok,reason){if(!ok)throw Error('FAIL Lightwell '+turn+' step '+frame+' '+reason)}
    function send(submit,p,poke,i){
        if(poke&&i<path.length){
            const x=p.x,y=p.y,z=p.z-path[i],joints=[];
            for(let j=0;j<26;j++)joints.push(x,y,z-.11,0,0,0,1);
            for(let f=0;f<5;f++)for(let k=0;k<4;k++)joints[7*(5*f+k+2)+2]=z+.02*(k-3);
            // Keep the ray well clear of the game. Only the tip can operate this switch.
            submit({slot:2,x:.5,y:.5,point:[x,y,z],ray:[0,0,-2,0,1,0],rotation:[0,0,0,1],
                held:false,mode:1,strength:0,joints,mask:67108863,estimated:2});
        }else if(!poke&&i<10){
            submit({slot:1,x:.5,y:.5,held:i>=3&&i<8,ray:[0,0,-2.15,p.x,p.y,p.z+2.15]});
        }else submit({slot:poke?2:1,cancel:true});
    }
    function board(s,g){
        let count=0;
        // Reconstruct the displayed connections from the assigned meshes and transforms.
        // Check every tile, including those hidden when the scene was exported.
        for(let i=0;i<25;i++){
            const n=g.wires[i].$node;
            check(s.active(n)===!!g.ports[i],'path visibility '+i);
            if(!g.ports[i])continue;
            count++;
            check(n.visible&&n.parts[0]?.material===g.warm,'path material '+i);
            const mesh=s.meshes.getMesh(n,false);
            let mask=[1,3,5,7][g.shapes.indexOf(mesh)];
            check(mask&&mesh.vertexCount>0,'path mesh '+i);
            const angle=-Math.atan2(n.q.z,n.q.w)*4/Math.PI;
            check(Math.abs(angle-Math.round(angle))<.001,'rotation '+i);
            for(let a=(Math.round(angle)+4)%4;a>0;a--)mask=((mask<<1)&15)|(mask>>3);
            check(mask===g.ports[i],'ports '+i);
        }
        check(count===[11,14,18][g.level],'path count');
        for(const star of g.stars)check(star.$node.parts[0]?.material===g.warm,'star material');
    }
    return function(s,submit,entries){
        if(done)return;
        const timing=entries&&s.doc.host?.intervals;
        const mark=name=>print('[PolySpecs] Lightwell timing | '+name+' '+s.time.frameCount);
        if(finished){
            if(timing&&s.time.frameCount-finished>=24){
                mark('drained');
                print('[PolySpecs] Lightwell timing complete PASS');
                done=true;
            }
            return;
        }
        const g=s.find('Lightwell').scripts.find(t=>t.$type.endsWith('.Lightwell'));
        check(g&&!s.exceptionCount&&s.time.unscaledTime<120,'startup or timeout');
        if(s.time.frameCount<4)return;
        const focusOf=n=>n.scripts.find(o=>o.$type.endsWith('.SpecsFocus'));
        if(!start){
            const node=g.tiles[16].$node,focus=focusOf(node);
            if(frame<6)send(submit,s.world(node).p,false,0);
            else {
                if(frame===6)check(focus.entry>0&&!focus.compression,'pre-contact');
                submit({slot:1,cancel:true});
            }
            if(frame++<7||focus.entry>0)return;
            check(!g.moves&&!g.lamps&&!focus.compression,'exit without selection');
            start=true;frame=0;
            if(timing)mark('play');
        }
        if(turn===action.length){
            check(!g.level&&!g.moves&&!g.lamps&&pokes===15&&rays===15,'replay '+[pokes,rays]);
            if(timing){finished=s.time.frameCount;mark('replay')}else done=true;
            print('[PolySpecs] Lightwell | 3 circuits, 15 ray and 15 poke choices, hint, undo, reset and replay PASS');
            return;
        }
        const a=action[turn];
        const target=typeof a.key==='number'?g.tiles[a.key]:g[a.key];
        const node=target.$node,focus=focusOf(node);
        check(node.active,'hidden switch '+a.key);
        if(!frame){
            check(!focus.compression&&!focus.entry,'late exit');
            if(timing&&turn===5)mark('solve');
            at=s.world(node).p;
        }
        const p=s.world(node).p;
        check(Math.abs(p.x-at.x)+Math.abs(p.y-at.y)+Math.abs(p.z-at.z)<.0001,'moved collider');
        hover=hover||focus.entry>0&&focus.hoverArt.$node.active;
        down=down||focus.compression>0&&focus.pressedArt.$node.active;
        send(submit,p,a.poke,frame++);
        if(frame<(a.poke?16:12)||focus.entry>0||focus.compression>0||g.animating)return;
        check(hover&&down&&!focus.hoverArt.$node.active&&!focus.pressedArt.$node.active,'feedback '+[hover,down]);
        check(g.level===a.level&&g.moves===a.moves&&(a.lamps===null||g.lamps===a.lamps),'state '+[g.level,g.moves,g.lamps]);
        check(a.after==='hint'?g.marked===12&&g.marker.$node.active:g.marked===-1&&!g.marker.$node.active,'hint');
        if(g.lamps===3){
            board(s,g);
            for(const i of [2,10,14,22])check(g.glowing[i],'unlit end '+i);
            if(timing)mark(['first','second','third'][g.level]);
        }
        if(a.poke)pokes++;else rays++;
        turn++;frame=0;hover=down=false;
    };
})();
