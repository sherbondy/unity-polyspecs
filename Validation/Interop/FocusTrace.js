function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=-1,done=false,total=0;
    function hand(s,slot,selection){
        const id=Math.abs(selection),x=id===1?-.48:id===2?.48:1.6;
        const held=selection>0,d=Math.hypot(x,2);
        s.spatial.update({slot,x:.5,y:.5,id:0,mode:1,held,ray:[0,0,0,x/d,0,2/d],point:[x,0,2],
            rotation:[0,0,0,1],strength:+held});
    }
    return function(s){
        if(done||tick++<0)return;
        const i=Math.floor((tick-1)/4),d=s.find('Readout').scripts[0];
        if((tick-1)%4===0&&i>0){
            const ref=focusReference[i-1].values;
            if(!d.values||d.values.length!==ref.length)throw Error('Missing focus readout');
            for(let j=0;j<ref.length;j++){
                if(d.values[j]!==ref[j])throw Error('Focus row '+(i-1)+' field '+j+' got '+d.values[j]+' expected '+ref[j]);
                total++;
            }
            if(i===focusReference.length){
                done=true;
                print('[PolySpecs] Focus | Unity XRI example, '+i+' transitions, '+total+' comparisons, peak 0 PASS');
                return;
            }
        }
        const row=focusReference[i];
        d.request=row.action;
        hand(s,1,row.left);hand(s,2,row.right);
    };
})();
