// The observer only supplies stage rays and records the original Unity game.
// Button targets use the exported camera, including the UI camera after a load.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    // The independent player can pause scaled time during mode loads.
    // The original run keeps the clock moving. Both use the same game,
    // controls and pass conditions. The observer never reads expected poses.
    const holdClock=typeof polyHoldLoadClock!=='undefined'&&polyHoldLoadClock;
    let runner,frame=0,done=false,last=null;
    const periods=[];
    function require(condition,why){
        if(!condition)throw Error('Match '+frame+' '+why);
    }
    function* play(s,send){
        if(typeof polySceneRandom==='function')s.call('Random','InitState',null,[5264215]);
        const board=polyScreenMapping(s.doc.aspect,s.doc.screenDistance,s.doc.screenWidth);
        const named=name=>s.nodes.find(n=>n.name===name&&n.on&&!n.prefab&&!n.dead);
        const actors=role=>{
            const a=[];
            for(const n of s.nodes)if(!n.prefab&&n.on&&!n.dead)
                for(const script of n.scripts)if(script.$type.endsWith('.'+role))a.push(script);
            return a;
        };
        const single=role=>{
            const a=actors(role);
            require(a.length===1,role+' count '+a.length);
            return a[0];
        };
        function ray(slot,x,y,held){
            send({slot,held,strength:+held,ray:[0,0,0,x,y,board.distance]});
        }
        function rail(slot,key,dy,held){
            const b=s.panel.buttons.find(v=>typeof key==='number'?v.stick&&v.index===key:v.key===key);
            require(b,'control '+key);
            ray(slot,b.x,b.y-.5*board.height+dy,held);
        }
        function* wait(n){for(let j=0;j<n;j++)yield}
        function* click(name,delay){
            const target=named(name);
            require(target&&target.ui?.control?.type==='UI.Button','button '+name);
            const eye=s.component(s.map[s.doc.camera],'Camera');
            const uv=s.call('Camera','WorldToViewportPoint',eye,[s.world(target).p]);
            const [x,y,w,h]=eye.$node.projection?.rect||[0,0,1,1];
            const a=x+w*uv.x,b=y+h*uv.y;
            require(a>=0&&a<=1&&b>=0&&b<=1,'outside '+name);
            let down=false;
            for(const pressed of [false,true,false]){
                ray(2,(a-.5)*board.width,(b-.5)*board.height,pressed);
                yield;
                if(pressed)down=true;
                else if(holdClock&&down&&name.startsWith('play-mode__button-'))s.call('Time','set_timeScale',null,[0]);
                yield;
            }
            yield* wait(delay);
        }
        const emit=r=>print('[PolySpecs] Match data '+JSON.stringify(r));
        function sample(stage){
            const manager=single('GameManager');
            const ball=s.world(single('Ball').$node).p;
            const paddles=actors('Paddle').map(p=>s.world(p.$node).p).sort((a,b)=>a.x-b.x).map(p=>p.y);
            const model=single('ScoreManager').m_PlayerScores;
            const values=model.map(p=>p.score.m_Value??0);
            const views=model.map(p=>p.scoreUI.m_TextMesh);
            const text=views.map(v=>v.m_text);
            const glyphs=views.map(v=>v.m_textInfo?.meshInfo?.[0]?.vertexCount||0);
            require(paddles.length===2&&model.length===2&&actors('ScoreView').length===2,'players');
            require(values.every((p,i)=>String(p)===text[i]&&views[i].$node.on&&glyphs[i]===4*text[i].length),'scoreboard');
            const r={stage,frame,time:s.time.time,fixedTime:s.time.fixedTime,scene:s.scenes.loaded[s.scenes.loaded.length-1].name,
                points:values,text,glyphs,paddles,ball:[ball.x,ball.y],won:!!manager.m_IsGameOver,paused:s.time.timeScale===0};
            emit(r);return r;
        }
        // MatchCapture.Start begins its coroutine on the first Update.
        // The unpaused historical input includes the boot frame in its wait.
        if(holdClock)yield;
        yield* wait(114);
        for(const mode of ['a','b','c']){
            yield* click('pong-menu__button-play',4);
            yield* click('play-mode__button-'+mode,12);
            for(let i=0;i<180&&!actors('ScoreManager').length;i++)yield;
            if(holdClock)s.call('Time','set_timeScale',null,[1]);
            yield* wait(6);
            const enter=sample('start');
            require(enter.points.every(p=>!p)&&!enter.paused&&!enter.won&&s.panel.dual,'start');
            for(let i=0;i<9;i++){
                rail(1,0,i?6:0,true);rail(2,1,i?-6:0,true);yield;
            }
            const move=sample('move');
            require(move.paddles[0]>enter.paddles[0]+.01&&move.paddles[1]<enter.paddles[1]-.01,'two directions');
            rail(1,0,0,false);rail(2,1,0,false);
            yield* wait(10);
            yield* click('game-screen__pause-button',3);
            const pause=sample('pause');
            yield* wait(16);
            const still=sample('hold');
            require(pause.paused&&still.paused&&pause.paddles.join()===still.paddles.join()&&
                pause.ball.join()===still.ball.join(),'pause');
            yield* click('pause-popup__resume-button',3);
            let r=sample('resume');
            require(!r.paused,'resume');
            const source=single('ScoreManager');
            const points=()=>source.m_PlayerScores.reduce((n,p)=>n+(p.score.m_Value||0),0);
            let total=points();
            for(let i=0;i<2600;i++){
                yield;
                if(points()===total)continue;
                require(points()===total+1,'duplicate points');
                total=points();
                r=sample('goal');
                if(mode!=='a'||r.won)break;
            }
            require(total>0,'goal');
            if(mode==='a'){
                require(r.won&&Math.max(...r.points)===5,'win');
                yield* wait(12);
                rail(2,'r',0,true);yield* wait(4);
                rail(2,'r',0,false);yield* wait(8);
                const restart=sample('restart');
                require(!restart.won&&restart.points.every(p=>p===0),'restart');
            }
            yield* click('game-screen__pause-button',3);
            yield* click('pause-popup__quit-button',24);
            require(['Ball','Paddle','ScoreManager','GameManager'].every(t=>!actors(t).length)&&
                s.scenes.loaded.length===1&&named('pong-menu__button-play'),'menu');
            emit({stage:'menu',frame,scene:s.scenes.loaded[0].name});
        }
    }
    return function(s,send){
        if(done)return;
        const now=Number(getRealTimeNanos());
        if(last!=null&&frame>5)periods.push(Math.round((now-last)/1000));
        last=now;
        if(!runner)runner=play(s,send);
        if(runner.next().done){
            done=true;
            for(let i=0;i<periods.length;i+=75)print('[PolySpecs] Match intervals '+i+' '+JSON.stringify(periods.slice(i,i+75)));
            s.apiUsage?.emit(value=>print('[PolySpecs] '+value));
            print('[PolySpecs] Match | three modes complete');
            return;
        }
        frame++;
        return {frameDelta:1/30};
    };
})();
