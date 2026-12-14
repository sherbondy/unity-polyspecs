// The editor and Simulator have different frame times. Compare event order,
// elapsed-time integration and lifecycle state at the same frame indices.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let seen=0,game=0,real=0;
    return function(s){
        if(seen===15)return;
        const d=s.find('Clock').scripts[0];
        if(!d.completed)return;
        const row=clockReference.frames[seen++];
        if(seen!==d.completed)throw Error('Skipped a frame at '+seen);
        for(let k=0;k<row.events.length;k++){
            if(d.stats[k]!==row.events[k])throw Error('Clock '+seen+' event '+k+' expected '+row.events[k]+' got '+d.stats[k]);
        }
        if(seen<12&&Math.abs(d.record[0]-game)>.0001)throw Error('Update clock '+seen);
        real+=d.unscaled;
        if(seen===6)game=.25;
        else if(seen<12&&seen!==3&&seen!==4&&seen!==8&&seen!==9)game+=d.record[4]*(seen<7?1:2);
        if(Math.abs(d.record[1]-(seen>=12?-1:game))>.0001||Math.abs(d.record[2]-real)>.0001)throw Error('Elapsed clock '+seen);
        if(seen===15)print('[PolySpecs] Automatic playback | 15 frames, 210 lifecycle checks PASS');
    };
})();
