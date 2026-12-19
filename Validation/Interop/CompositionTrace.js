// Supply deterministic input events to the production editor session. The
// original sample scripts and Unity scene remain unchanged. Only the three
// derived fields are compared with the InputTestFixture reference.
function polyExtension(){}
const typeTrial={opens:0,writes:0,closes:0};
polyKeyboard=field=>polyKeyboardSession({
    requestKeyboard(o){typeTrial.options=o;typeTrial.opens++},
    updateText(){typeTrial.writes++},
    dismissKeyboard(){typeTrial.options=null;typeTrial.closes++}
},field);
polyExtension.beforeTick=(function(){
    const steps=[["start",""],["compose","に"],["compose","にほ"],["compose","にほん"],["commit","日本"],["compose","ㅎ"],["compose","한"],["commit","한글"],["compose","café"],["commit","café"],["compose","שלום"],["commit","שלום"],["compose","取消"],["compose",""],["clear",""],["disable",""],["compose","off"],["commit","X"],["enable",""],["compose","🏮"],["commit","🏮"]];
    const check=(ok,message)=>{if(!ok)throw Error('Composition sample '+message)};
    let sample,surface,previous=-1,done=false;
    const frames=[];
    return function(s){
        const frame=s.time.frameCount;
        if(done||frame<15)return;
        check(!s.exceptionCount,'managed exception');
        if(!sample){
            for(const n of s.nodes)for(const b of n.scripts)
                if(b.$type==='InputSystem.Samples.IMEInput.IMEInputHandler')sample=b;
            check(sample&&sample.m_EventListenersAdded,'keyboard subscription');
            surface=sample.m_InputField;
            check(surface&&surface.edit,'input field');
            s.call('UI.InputField','ActivateInputField',surface,[]);
        }
        const key=typeTrial.options;
        check(!!key,'missing keyboard');
        const pos=frame-30;
        if(pos>=0&&pos<steps.length*6){
            const i=Math.floor(pos/6),[op,text]=steps[i];
            if(pos%6===0){
                if(op==='compose')key.onSetComposingText(text,1);
                else if(op==='commit')key.onCommitText(text,1);
                else if(op==='clear'){
                    s.call('UI.InputField','set_text',surface,['sent']);
                    s.call('UI.InputField','set_text',surface,['']);
                }
                else if(op==='enable'||op==='disable')
                    s.call('Behaviour','set_enabled',sample,[+(op==='enable')]);
            }
            if(pos%6===4){
                check(previous===i-1,'dropped observation');
                previous=i;
                const read=v=>s.call('UI.InputField','get_text',v,[]);
                const row=[read(sample.m_CompositionField),read(sample.m_TextField),read(sample.m_CombinedField)];
                frames.push(row);
                print('[PolySpecs] Text row '+JSON.stringify([i,frame,...row]));
            }
        }
        if(frame>=185){
            check(frames.length===steps.length,'missing frames');
            const intervals=s.host.flushIntervals();
            print('[PolySpecs] Text run '+JSON.stringify({frame,intervals,count:frames.length,
                opens:typeTrial.opens,writes:typeTrial.writes,closes:typeTrial.closes,faults:s.exceptionCount}));
            print('[PolySpecs] Text concluded');
            done=true;
        }
    };
})();
