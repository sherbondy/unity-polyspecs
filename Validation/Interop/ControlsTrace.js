function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=-1,done=false,peak=0,total=0;
    return function(s){
        if(done||tick++<0)return;
        const row=Math.floor((tick-1)/3);
        if((tick-1)%3===0&&row>0){
            const d=s.find('Readout').scripts[0],ref=controlsReference[row-1].values;
            if(!d.values||d.values.length!==ref.length)throw Error('Missing control values');
            for(let i=0;i<ref.length;i++){
                const e=Math.abs(ref[i]-d.values[i]);
                if(!(e<.00015))throw Error('Controls pose '+(row-1)+' value '+i+' got '+d.values[i]+' expected '+ref[i]);
                peak=Math.max(peak,e);total++;
            }
            if(row===controlsReference.length){
                done=true;
                print('[PolySpecs] Controls | 6 original XRI controls, '+row+' poses, '+total+' comparisons, peak '+peak+' PASS');
                return;
            }
        }
        const {x,y,z,held}=controlsReference[row];
        const joints=[];
        for(let i=0;i<26;i++){
            const axis=i<2?-.11:(i-2)%5<4?.02*((i-2)%5-3):-.11;
            joints.push(x,y,z+axis,0,0,0,1);
        }
        const d=Math.hypot(x,y,z);
        s.spatial.update({slot:2,x:.5,y:.5,id:0,held,mode:1,ray:[0,0,0,x/d,y/d,z/d],
            point:[x,y,z],rotation:[0,0,0,1],strength:+held,joints,mask:67108863,estimated:2});
    };
})();
