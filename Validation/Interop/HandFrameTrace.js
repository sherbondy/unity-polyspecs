// Simulator-only. Count the cost of a translated scene tick and the
// synchronous rendering work that occurs inside it. No camera, joint or
// screen data leaves the runtime. A CPU timer cannot measure GPU latency.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,ready=false,count=0;
    const sides=[{slot:1,s:-1},{slot:2,s:1}];
    const M=polyMath(),solve=polyHandPose(M);
    function motion(side){
        const slot=side.slot,s=-side.s,dx=side.s*.082;
        const t=frame<52?Math.sin(Math.PI*(frame-8)/44)**2:(slot===2?1:0);
        const y=1.2-.081,z=.435;
        const p=[],base=M.euler(-90+9*t,side.s*(6+12*t),-side.s*3);
        const position=(x,h,d)=>M.add(M.v(dx,y,z),M.rotate(base,M.v(s*x,h,d)));
        p[0]=position(0,0,0);
        p[2]=position(.028,-.013,.032);
        p[3]=position(.052-.019*t,-.025-.022*t,.054);
        p[4]=position(.071-.063*t,-.027-.033*t,.082-.010*t);
        p[5]=position(.085-.100*t,-.026-.025*t,.103-.026*t);
        const spread=[9,1,-6,-15];
        for(let j=0;j<4;j++){
            const i=7+j*5;
            p[i]=position([.026,.006,-.014,-.033][j],-.006*Math.abs(j-1),[.093,.095,.089,.078][j]);
            const lengths=[[.039,.025,.022],[.043,.027,.023],[.041,.024,.022],[.034,.020,.018]][j];
            for(let k=0;k<3;k++){
                const bend=[5+72*t,9+152*t,10+210*t][k];
                const r=M.product(base,M.euler(bend,s*spread[j]*(1-.8*t),0));
                p[i+k+1]=M.add(p[i+k],M.rotate(r,M.v(0,0,lengths[k])));
            }
        }
        const active=!(frame>=29&&frame<=32&&slot===1);
        const retarget=solve(slot,p,side.last);
        side.last=active?retarget.rotations:null;
        const data=retarget.joints;
        global.PolySpecs.submit(active?{slot,x:.5,y:.5,held:false,mode:1,mask:retarget.mask,estimated:retarget.estimated,joints:data,
            ray:[dx,y,z,0,0,1],point:[dx,y,z],rotation:[0,0,0,1]}:{slot,cancel:true});
        return active;
    }

    const samples={};
    function time(object,key,label){
        const original=object&&object[key];
        if(typeof original!=='function')return;
        const record=samples[label]=[];
        object[key]=function(...args){
            const t=Number(getRealTimeNanos());
            const result=original.apply(object,args);
            if(count>=24&&count<144)record.push((Number(getRealTimeNanos())-t)/1e6);
            return result;
        };
    }
    function summary(s,entries){
        const results={};
        for(const label in samples){
            const values=samples[label].sort((a,b)=>a-b),n=values.length;
            if(!n)continue;
            results[label]=[n,values[Math.floor(n/2)],values[Math.floor(n*.95)],values.reduce((a,b)=>a+b,0)/n].map(x=>Math.round(x*1000)/1000);
        }
        let active=0,meshes=0,lines=0,text=0,visible=0;
        for(const n of s.visible){
            const e=entries[n.id];if(!e)continue;active++;
            if(e.text?.enabled)text++;
            for(const item of e.visuals)if(item.visual.enabled){
                meshes++;if(n.line)lines++;
            }
        }
        print('[PolySpecs] Frame costs '+JSON.stringify({active,meshes,lines,text,results}));
        if(results.game?.[0]!==120||!Number.isFinite(results.game[1]))throw Error('Missing frame measurements');
        print('[PolySpecs] Two-hand timing 120 frames PASS');
    }
    return (s,submit,entries)=>{
        if(!ready){
            time(s,'tick','game');
            time(s.adapter,'sync','draw');
            time(s.ui,'tick','pointer');
            time(s.ui,'refresh','ui');
            time(s.spatial,'updateHands','hands');
            time(s.physics,'step','physics');
            time(s.layout,'flush','layout');
            ready=true;
        }
        if(count===144)summary(s,entries);
        frame=8+count%44;
        if(count>4)for(const side of sides)motion(side);
        count++;
    };
})();
