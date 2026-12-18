function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s,emit){
        const step=++frame-55;
        if(step>0&&step<=12){
            const trial=s.find('Trigger').scripts[0];
            const pad=s.panel;
            const w=s.doc.screenWidth||Math.min(60,52*s.doc.aspect)*Math.min(1,(s.doc.screenDistance||112)/112);
            const h=w/s.doc.aspect;
            function aim(slot,x,y,held){
                const data={slot,held,strength:+held};
                if(emit)emit({...data,ray:[(x-.5)*w,(y-.5)*h,0,0,0,1]});
                else s.spatial.update({...data,x,y});
            }
            function press(k,held){
                const b=pad.buttons.find(v=>v.key===k);
                if(!b)throw Error('Missing hand control '+k);
                aim(2,.5+b.x/w,b.y/h,held);
            }
            const devices=s.actions||s.legacy;
            if(step===1){
                if(trial.startChecks!==12||trial.summary!=='HandPad neutral')throw Error('Initial state');
                trial.sample=true;
                aim(1,.4,.5,true);
                aim(1,.4,.5+(.13+.87*.65)*Math.min(4.5,w*.18)/h,true);
                press('space',true);
            }
            if(step===3){press('space',false);aim(1,.4,.5,false)}
            if(step===4)aim(2,.5,.5,true);
            if(step===5)aim(2,.5+30/s.screen.width,.5-20/Math.round(s.screen.width/s.doc.aspect),false);
            if(step===6){
                press('esc',true);
                const m=s.actions||s.screen;
                m.setMouse({secondaryClick:true,scroll:[0,5]});
                m.setMouse({});
            }
            if(step===7){press('esc',false);devices.setKeys(['d'])}
            if(step===9)devices.setKeys(['a']);
            if(step===10){
                devices.setKeys([]);
                devices.setGamepad({buttonSouth:true,leftStick:[.75,-.45]});
                s.legacy.setJoystick(2,{name:'Second',axes:[.3,.2],buttons:[3]});
            }
            if(step===11){devices.setGamepad(null);s.legacy.setJoystick(2,null)}
            if(step===12){
                if(trial.steps!==11||trial.checks!==56||trial.summary!=='HandPad PASS')
                    throw Error('HandPad step '+trial.steps+' check '+trial.checks);
                print('[PolySpecs] HandPad | 12 neutral and 44 device checks PASS');
            }
        }
        return {frameDelta:1/30};
    };
})();
