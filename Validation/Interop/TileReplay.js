// Device-independent input stream. Use project actions and display coordinates.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const interval={frameDelta:1/30},periods=[],observations=[];
    const say=t=>print('[PolySpecs] '+t);
    const choose=(level,f)=>!f||level===0&&!(f%5)||level===8&&f%30===11||
        level===3&&[5,8,14,47].includes(f%54);
    let age=0,last=0,level,frames=0;
    const layers=new Map();
    function read(s,f){
        const state=[],changes=[],counts=[];
        if(level===0){
            const ball=s.nodes.find(n=>n.name==='Ball'&&s.active(n));
            if(!ball)throw Error('Ball unavailable at '+f);
            state.push(ball.p.x,ball.p.y,ball.body.velocity.x,ball.body.velocity.y);
        }
        if(level===8){
            const controller=s.nodes.flatMap(n=>n.scripts||[]).find(x=>x.$type==='TilePaletteSwap');
            state.push(controller.m_ActiveTilePaletteIdx);
        }
        if(level===3)state.push(s.nodes.filter(n=>s.active(n)&&n.scripts?.some(x=>x.$type==='Explosion')).length);
        const live=s.nodes.filter(n=>n.tilemap&&s.active(n)).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
        for(const n of live){
            const prior=layers.get(n.name)||new Map(),now=new Map(),difference=[],m=n.tilemap;
            for(const key of m.cells.keys()){
                const [x,y,z]=key.split(',').map(Number),p={x,y,z};
                const asset=s.call(m.$type,'GetTile',m,[p])?.name||'';
                const sprite=s.call(m.$type,'GetSprite',m,[p])?.name||'';
                if(!asset)throw Error('No tile at '+key);
                const value=[asset,sprite];
                now.set(key,value);
                const was=prior.get(key);
                if(!was||asset!==was[0]||sprite!==was[1])difference.push([x,y,z,asset,sprite]);
            }
            for(const key of prior.keys())if(!now.has(key))difference.push(key.split(',').map(Number));
            layers.set(n.name,now);
            counts.push(now.size);
            changes.push([n.name,difference]);
        }
        observations.push([f,state,counts,changes]);
    }
    function flush(){
        const data=JSON.stringify(observations);
        for(let i=0;i<data.length;i+=420)say('Tiles '+(i/420)+' '+data.slice(i,i+420));
        if(periods.length)say('Periods '+periods.join(' '));
    }
    return function(s){
        if(age>216)return interval;
        if(s.exceptionCount)throw Error('Managed exception at '+age);
        if(!age){
            level=s.nodes.some(n=>n.name==='Ball')?0:s.nodes.some(n=>n.name==='Foreground')?3:8;
            s.call('Random','InitState',null,[417]);
        }
        const now=Number(getRealTimeNanos());
        if(last){
            periods.push(Math.round((now-last)/1000));frames++;
            if(periods.length>=48)say('Periods '+periods.splice(0).join(' '));
        }
        last=now;
        if(age>0&&choose(level,age-1))read(s,age-1);
        if(age===216){
            flush();
            s.apiUsage?.emit(msg=>say(msg));
            say('Board | '+level+' scene, '+observations.length+' samples, '+frames+' intervals PASS');
            age++;return interval;
        }
        const k=age%30;
        if(level===8&&(k===3||k===7))s.actions.setKeys(k===3?[age<120?'2':'1']:[]);
        const d=age%54;
        if(level===3&&(d===3||d===6||d===9)){
            const x=.5+((Math.floor(age/54)-1)*2+.5)/(s.doc.aspect*16);
            s.pointer(x,.5+.5/16,d===6);
        }
        age++;
        return interval;
    };
})();
