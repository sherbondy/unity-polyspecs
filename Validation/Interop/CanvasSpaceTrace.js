// Query the actual Lens transform after the pointer has left the board.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return s=>{
        if(++frame<4||frame>15)return;
        const n=s.find('Drag board'),probe=n.scripts[0];
        const position=(x,y)=>{
            const p=s.project(n,s.v(x,y,0));
            return s.call('Camera','WorldToViewportPoint',probe.view,[p]);
        };
        const x=frame<7?0:frame<9?30:110;
        const p=position(x,x*.2);
        s.pointer(p.x,p.y,frame>=6&&frame<12);
        if(frame===15){
            const id=probe.marker.$node.id;
            const actual=global.PolySpecs.object(id).getTransform().getLocalPosition();
            if(probe.checks!==14||probe.presses!==1||probe.starts!==1||probe.ends!==1||probe.moves<2||
                Math.abs(actual.x-110)>.005||Math.abs(actual.y-22)>.005)
                throw Error('Canvas drag '+[probe.checks,probe.presses,probe.starts,probe.ends,probe.moves,actual.x,actual.y].join(' '));
            print('[PolySpecs] Canvas utilities, event cameras and native drag outside board PASS');
        }
    };
})();
