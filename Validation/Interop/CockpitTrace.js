// Use Lens touch IDs, including interleaved hands and a canceled press.
// Gold values are Unity Play Mode samples taken after InputSystem.Update.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const rows=[
        // touch, phase, x, processed, raw, moves, held, presses, releases, resets
        [22,'down',-280,0,0,0,0,0,0,0],
        [22,'move',-205,.46875,.5,1,0,0,0,0],
        [75,'down',280,.46875,.5,1,1,1,0,0],
        [22,'move',-95,1,1,2,1,1,0,0],
        [22,'move',-500,-1,-1,3,1,1,0,0],
        [75,'up',280,-1,-1,3,0,1,1,0],
        [22,'up',-500,0,0,3,0,1,1,0],
        [38,'down',0,0,0,3,0,1,1,1],
        [38,'up',0,0,0,3,0,1,1,1],
        [42,'down',-280,0,0,3,0,1,1,1],
        [75,'down',280,0,0,3,1,2,1,1],
        [75,'cancel',280,0,0,3,0,2,2,1],
        [42,'up',-280,0,0,3,0,2,2,1]
    ];
    let t=0;
    return s=>{
        const frame=t++;
        if(frame===67)print('[PolySpecs] Cockpit | 14 generated wrapper checks, 9 two-touch samples, cancellation PASS');
        if(frame<4||frame>4+rows.length*4||(frame-4)%4)return;
        const i=(frame-4)/4;
        const c=s.find('Client').scripts[0];
        if(i){
            const [,,,processed,raw,moves,held,presses,releases,resets]=rows[i-1];
            const close=(a,b)=>Number.isFinite(a)&&Math.abs(a-b)<.0001;
            if(c.checks!==14||!c.ready||!close(c.drive.x,processed)||!close(c.drive.y,0)||
               !close(c.observed.x,processed)||!close(c.raw.x,raw)||!close(c.axis,processed)||
               !close(c.magnitude,Math.abs(processed))||c.updates!==moves||+!!c.boosting!==held||
               c.pressed!==presses||c.released!==releases||c.resets!==resets)
                throw Error('Cockpit sample '+i+' '+[c.checks,c.drive.x,c.observed.x,c.raw.x,c.axis,c.magnitude,
                    c.updates,c.boosting,c.pressed,c.released,c.resets].join(' '));
        }
        if(i<rows.length){
            const [id,phase,x]=rows[i];
            const host=global.PolySpecs,spot=host.gameToScreen(.5+x/(720*s.doc.aspect),.5-100/720);
            if(!spot||!host.touch(id,spot.x,spot.y,phase))throw Error('Rejected touch '+i);
        }
    };
})();
