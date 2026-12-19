// Send scripted keyboard events through the host callback boundary.
function polyExtension(){}
const typeTrial={opens:0,writes:0,closes:0};
polyKeyboard=field=>polyKeyboardSession({
    requestKeyboard(o){typeTrial.options=o;typeTrial.opens++},
    updateText(){typeTrial.writes++},
    dismissKeyboard(){typeTrial.options=null;typeTrial.closes++}
},field);
polyExtension.beforeTick=(function(){
    let done=false;
    const words=['b3aiy!','126780','tIe?DEw'];
    const read=(s)=>{
        const t=s.find("Registry").scripts.find(p=>p.$type.endsWith("BadgeProbe"));
        const {edits,submits,ended,validations,log}=t;
        return {edits,submits,ended,validations,log,text:[t.callsign.m_Text,t.number.m_Text,t.word.m_Text],
            visits:t.rules.visits,accepted:t.rules.accepted};
    };
    return function(s){
        const frame=s.time.frameCount;
        if(done)return;
        if(frame===20||frame===65||frame===110){
            const i=(frame-20)/45,o=typeTrial.options;
            if(!o||typeTrial.opens!==i+1)throw Error('Badge session '+i+' '+JSON.stringify([typeTrial.opens,read(s)]));
            o.onSetComposingText(words[i],1);
        }
        if(frame===22||frame===67||frame===112){
            const i=(frame-22)/45;
            if(read(s).text[i])throw Error('Premature edit');
            typeTrial.options.onCommitText(words[i],1);
        }
        if(frame===31||frame===76||frame===121){
            print('[PolySpecs] Badge field '+JSON.stringify([frame,read(s)]));
            typeTrial.options.onReturnKeyPressed();
        }
        if(frame===180){
            const {opens,closes,writes}=typeTrial;
            print('[PolySpecs] Badge result '+JSON.stringify({frame,opens,closes,writes,errors:s.exceptionCount,...read(s)}));
            reportEntries('TMP_InputField.Validate','TMP_InputField.ActivateInputField','TMP_InputField.LateUpdate');
            s.apiUsage.emit(value=>print('[PolySpecs] '+value));
            const intervals=s.host.flushIntervals();
            print('[PolySpecs] Badge timing '+JSON.stringify(intervals));
            print('[PolySpecs] Badge concluded');
            done=true;
        }
    };
})();
