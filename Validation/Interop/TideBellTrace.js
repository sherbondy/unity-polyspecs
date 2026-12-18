// Validation-only input replay. Read targets from the exported board. No
// transforms, game fields, elapsed time, providers or input handlers are changed.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let start=32,turn=0,game,race,done=false,finishAt=0;
    const presses=[],arrivals=[],wins=[];
    const check=(ok,msg)=>{if(!ok)throw Error('Tide Bell turn '+turn+' '+msg)};
    return (s,submit)=>{
        const frame=s.time.frameCount;
        if(done||frame<start)return;
        if(!game){
            for(const node of s.nodes)for(const c of node.scripts){
                if(c.$type==='PolySpecs.Arcade.TideBell.TideBell')game=c;
                if(c.$type==='PolySpecs.Arcade.TideBell.BellCourse')race=c;
            }
            check(game&&game.practice&&race&&race.bells.length===3,'board');
        }
        check(game.mounted&&s.active(race.$node)&&!s.exceptionCount,'course stopped');
        const title=()=>s.call('TextMesh','get_text',game.heading,[]);
        const lit=i=>s.active(race.rings[i].$node);
        if(finishAt){
            if(frame<finishAt)return;
            check(race.rounds===2&&race.lit===3&&title()==='HARBOR  LIT','finish');
            check(lit(0)&&lit(1)&&lit(2)&&!s.active(race.beacon.$node),'final rings');
            const intervals=s.host.flushIntervals();
            print('[PolySpecs] Harbor report '+JSON.stringify({frame,intervals,presses,arrivals,wins,
                faults:s.exceptionCount,rounds:race.rounds,finished:1}));
            print('[PolySpecs] Harbor concluded');
            done=true;
            return;
        }
        const index=turn%4,restart=index===3,slot=1+turn%2;
        const target=s.world((restart?race:race.bells[index]).$node).p;
        const dx=slot===1?-.08:.08,elapsed=frame-start;
        if(elapsed<12){
            const held=elapsed>=4&&elapsed<=8;
            submit({slot,x:.5,y:.38,mode:1,held,strength:+held,
                ray:[dx,.01,.13,target.x-dx,target.y-.01,target.z-.13]});
        }
        if(elapsed===12)submit({slot,cancel:true});
        if(elapsed===5){
            check(game.held&&game.pressed,'missing edge');
            if(!restart){
                const p=s.world(race.cursor.$node).p;
                check(s.active(race.cursor.$node)&&Math.hypot(p.x-target.x,p.y-target.y,p.z-target.z)<.003,'aim');
            }
            presses.push([frame,slot]);
        }
        if(elapsed<13)return;
        check(elapsed<=180&&!game.held,'overdue or stuck');
        if(restart){
            check(race.lit===0&&race.rounds===1&&!lit(0)&&!lit(1)&&!lit(2),'restart');
            check(s.active(race.beacon.$node),'new target');
        }else{
            if(race.lit===index)return;
            check(race.lit===index+1&&lit(index),'wrong bell');
            const boat=s.world(race.boat.$node).p;
            check(Math.hypot(boat.x-target.x,boat.y-target.y,boat.z-target.z)<.03,'boat');
            arrivals.push(frame);
            if(index===2){
                check(title()==='HARBOR  LIT','no win');
                wins.push(frame);
                if(wins.length===2)finishAt=Math.max(245,frame+30);
            }
        }
        turn++;
        start=frame+(index===2?24:6);
    };
})();
