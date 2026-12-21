// Send only keyboard state and pointer coordinates to the original game.
// Measurements read the scene stack, active models and rendered UI values.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let step=0;
    const route=[["Design patterns",0.317188,0.428125,0],["Factory",0.205469,0.644792,1],["back-button",0.091406,0.051042,0],["Object pool",0.205469,0.55,2],["back-button",0.091406,0.051042,0],["Singleton",0.205469,0.455208,3],["back-button",0.091406,0.051042,0],["Command",0.205469,0.361458,4],["back-button",0.091406,0.051042,0],["State",0.205469,0.266667,5],["back-button",0.091406,0.051042,0],["Observer",0.205469,0.171875,6],["back-button",0.091406,0.051042,0],["MVP",0.428906,0.644792,7],["back-button",0.091406,0.051042,0],["MVVM",0.428906,0.55,8],["back-button",0.091406,0.051042,0],["Strategy",0.428906,0.455208,9],["back-button",0.091406,0.051042,0],["Flyweight",0.428906,0.361458,10],["back-button",0.091406,0.051042,0],["⟵BACK",0.428906,0.171875,0],["SOLID principles",0.317188,0.547917,0],["Single-responsibility",0.317188,0.5625,12],["back-button",0.091406,0.051042,0],["Open-closed",0.317188,0.470833,13],["back-button",0.091406,0.051042,0],["Liskov substitution",0.317188,0.379167,14],["back-button",0.091406,0.051042,0],["Interface segregation",0.317188,0.2875,15],["back-button",0.091406,0.051042,0],["Dependency inversion",0.317188,0.196875,16],["back-button",0.091406,0.051042,0],["⟵BACK",0.317188,0.10625,0]];
    const steps=["Design patterns","Command","origin","Undo","Redo","Forward","Right","Right","Forward","Left","Back","Undo","Undo","Redo","Redo","Undo","Left","Redo","Forward","Forward","Right","Back","Undo","Undo","Undo","Undo","Redo","Right","Redo","back-button","MVP","read","hit","hit","hit","hit","hit","hit","hit","hit","hit","hit","hit","hit","hit","hit","hit","hit","hit","hit","hit","hit","hit","reset-button","hit","reset-button","back-button","MVVM","read","hit","hit","reset-button","back-button","⟵BACK","end"],buttons={"Design patterns":[0.317188,0.428125],"Command":[0.205469,0.361458],"MVP":[0.428906,0.644792],"MVVM":[0.428906,0.55],"⟵BACK":[0.428906,0.171875],"reset-button":[0.932813,0.16875],"back-button":[0.091406,0.051042]},keys={Forward:'w',Right:'d',Left:'a',Back:'s',Undo:',',Redo:'.'};
    const dt={frameDelta:1/30},periods=[],say=t=>print('[PolySpecs] '+t);
    let age=-60,index=0,previous=0,total=0;
    function flush(){if(periods.length)say('Periods '+periods.splice(0).join(' '))}
    function read(s,code){
        const active=s.nodes.filter(n=>s.active(n));
        function find(name){
            for(const n of active)for(const c of n.scripts||[])if(c.$type.endsWith('.'+name))return c;
            throw Error('Missing '+name);
        }
        const point=p=>[p.x,p.y,p.z].join(',');
        const tint=c=>[c.r,c.g,c.b,c.a].join(',');
        if(code===4){
            const mover=find('PlayerMover'),line=mover.m_PlayerPath.lineRenderer;
            const call=(name,args)=>s.call('LineRenderer',name,line,args);
            const n=call('get_positionCount',[]),list=[];
            for(let i=0;i<n;i++)list.push(point(call('GetPosition',[i])));
            return point(s.world(mover.$node).p)+'|'+list.join(';');
        }
        if(code===7||code===8){
            const model=find('HealthPresenter');
            const fill=active.map(n=>n.element).find(e=>e?.classes?.has('unity-progress-bar__progress'));
            return [model.m_HealthModelAsset.CurrentHealth, model.m_HealthBar.value,
                model.m_StatusLabel.text, model.m_ValueLabel.text,
                tint(s.call('UIElements.IStyle','get_color',model.m_StatusLabel.style,[]).value),
                tint(s.call('UIElements.IStyle','get_backgroundColor',fill.style,[]).value)].join('|');
        }
        return '-';
    }
    return function(s){
        if(index>=steps.length)return dt;
        if(s.exceptionCount)throw Error('Managed fault at '+index);
        const now=Number(getRealTimeNanos());
        if(previous){
            periods.push(Math.round((now-previous)/1000));total++;
            if(periods.length>=48)flush();
        }
        if(previous||age>=0)previous=now;
        if(s.loadingScene)return dt;
        if(age>=0&&step<route.length){
            const [name,x,y,want]=route[step];
            const input=(held)=>s.pointer(x,y,held);
            if(age===0)input(false);
            if(age===2){
                const n=s.ui.slots[0]?.hover?.$node;
                if(!n||n.name!==name&&n.element?.text!==name)
                    throw Error('Route '+step+' expected '+name+' got '+(n?.element?.text||n?.name||'-'));
                input(true);
            }
            if(age===4)input(false);
            if(age===37){
                const levels=s.scenes.loaded.map(scene=>scene.buildIndex);
                if(levels.length!==(want?2:1)||levels[0]!==0||want&&levels[1]!==want||s.scenes.queue.length)
                    throw Error('Route '+step+' wanted '+want+' got '+levels);
                const buttons=s.nodes.filter(n=>n.element?.kind==='Button'&&n.visible&&s.active(n)).length;
                if(buttons<1)throw Error('No controls after '+name);
                say('Screen '+[step,total,want,levels.length,buttons].join(' '));
                step++;age=-1;
            }
            age++;return dt;
        }
        if(age<0){age++;return dt}
        const action=steps[index],button=buttons[action],name=keys[action],hit=action==='hit';
        if(button||hit){
            const u=hit ? .5 : button[0],v=hit ? .5 : button[1];
            if(age===0||age===2||age===4){
                if(age===2&&!hit){
                    const node=s.ui.slots[0]?.hover?.$node;
                    if(!node||node.name!==action&&node.element?.text!==action)throw Error('Missed '+action);
                }
                s.pointer(u,v,age===2);
            }
        }else if(name&&(age===0||age===2)){
            (s.actions||s.legacy).setKeys(age===0?[name]:[]);
        }
        if(age===(button&&action!=='reset-button'?39:8)){
            const levels=s.scenes.loaded.map(scene=>scene.buildIndex);
            if(levels[0]!==0||levels.length>2||s.scenes.queue.length)throw Error('Unexpected scene '+index);
            const code=levels[1]||0;
            say('Visit '+[index,action,code,read(s,code)].join('|'));
            index++;age=-1;
            if(index===steps.length){
               flush();
               s.apiUsage.emit(msg=>say(msg));
               say('Patterns | '+step+' presses, '+index+' actions, '+total+' intervals PASS');
            }
        }
        age++;
        return dt;
    };
})();
