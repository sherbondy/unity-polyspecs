// XRI input readers share the portable Input System's action state. Object
// readers dispatch to the actual C# interface implementations in the game.
function polyXRReaders(M,S){
    const now=()=>S.time.frameCount;
    const act=(x,name,type)=>S.actions.call('InputSystem.InputAction',name,x,[],type);
    const def=type=>type==='Vector2'?M.v2():type==='Vector3'?M.v():type==='Quaternion'?M.q(0,0,0,0):0;
    const fn=(x,k)=>S.doc.types?.[x?.$type]?.['$reader'+k];
    function direct(x,on){
        if(x.inputSourceMode!==1)return;
        const actions=x.button?[x.inputActionPerformed,x.inputActionValue]:[x.inputAction];
        for(const a of actions)if(a)act(a,on?'Enable':'Disable');
    }
    function command(x,name,args){
        const key=fn(x,name);
        if(key!=null)return S.run(key,[x,...args]);
        return read(x,name,args);
    }
    function read(x,name,args){
        if(x.bypass&&!x.inside){
            x.inside=true;
            try{return command(x.bypass,name,args)}finally{x.inside=false}
        }
        const mode=x.inputSourceMode;
        if(mode===3&&x.source&&!x.source.$node?.dead&&x.source!==x){
            if(x.forwarding)throw Error('Circular XR input reader');
            x.forwarding=true;
            try{return command(x.source,name,args)}finally{x.forwarding=false}
        }
        const scalar=name==='ReadValue'||name==='TryReadValue';
        let value=scalar?def(x.valueType):0,valid=false;
        const hand=x.$tracked;
        if(hand&&x.button&&mode===2&&!x.inputActionReferencePerformed&&
           !(scalar&&x.inputActionReferenceValue)){
            const slot=S.spatial.slots[hand.config.source];
            const active=slot?.Tracked&&!slot.Canceled;
            const held=active&&(slot.Held||slot.Down);
            value=scalar?(active?slot.Strength??+!!held:0):
                name==='ReadWasPerformedThisFrame'?+!!(active&&slot.Down):
                name==='ReadWasCompletedThisFrame'?+!!slot?.Up:+!!held;
            valid=!!active;
        }else if(mode===4){
            if(x.next&&now()>=x.next.frame){
                const next=x.next;x.next=null;
                x.manualPerformed=next.performed;x.manualValue=next.value;
                if(next.down)x.manualFramePerformed=now();
                if(next.up)x.manualFrameCompleted=now();
            }
            value=scalar?x.manualValue:name==='ReadIsPerformed'?+x.manualPerformed:name==='ReadWasPerformedThisFrame'?
                +(x.manualPerformed&&x.manualFramePerformed===now()):+(!x.manualPerformed&&x.manualFrameCompleted===now());
            valid=true;
        }else if(mode===1||mode===2){
            const suffix=x.button?(scalar?'Value':'Performed'):'';
            const action=mode===1?x['inputAction'+suffix]:S.actions?.referenced(x['inputActionReference'+suffix]);
            if(action){
                if(scalar){
                    // XRI converts a Vector2 action using its processed
                    // length. For other non-float values the active control,
                    // not the processed value, supplies the magnitude.
                    const kind=x.button&&act(action,'get_activeValueType');
                    value=kind==='Vector2'?M.len(act(action,'ReadValue','Vector2')):
                        kind&&kind!=='System.Single'?Math.max(0,act(action,'GetControlMagnitude')):
                        act(action,'ReadValue',x.valueType);
                    valid=act(action,'IsInProgress');
                }else if(name==='ReadIsPerformed'){
                    value=+(action.phase===3||!!action.enabled&&!!act(action,'WasPerformedThisFrame'));
                }else value=act(action,name.slice(4));
            }
        }
        if(name==='TryReadValue'){S.write(args[0],value);return +valid}
        return M.copy(value);
    }
    function call(type,name,x,args,generic){
        const [a,b,c,d]=args;
        if(name==='.ctor'){
            const button=type.endsWith('XRInputButtonReader');
            const reader={$type:type,button,inputSourceMode:(button?d:b)??2,manualValue:def(generic),manualPerformed:0,
                manualFramePerformed:0,manualFrameCompleted:0,valueType:generic||'System.Single'};
            // The empty serialization constructor does not allocate actions.
            if(!args.length)return reader;
            const t=reader.valueType;
            const expected=t==='System.Single'?'Axis':t==='System.Int32'||t==='XR.InputTrackingState'?'Integer':
                t==='Quaternion'||t==='Vector2'||t==='Vector3'?t:null;
            const action=(label,kind)=>S.actions.call('InputSystem.InputAction','.ctor',null,
                [label??null,kind,null,null,null,kind===0?expected:null]);
            if(button){
                reader.inputActionPerformed=action(a,1);
                S.actions.call('InputSystem.InputAction','set_wantsInitialStateCheck',reader.inputActionPerformed,[+!!c]);
                reader.inputActionValue=action(b??(a!=null?a+' Value':null),0);
            }else reader.inputAction=action(a,0);
            return reader;
        }
        if(name.startsWith('Read')||name==='TryReadValue')return command(x,name,args);
        if(name==='QueueManualState'){
            x.next={frame:now()+1,performed:a,value:b,down:c??(!x.manualPerformed&&a),up:d??(x.manualPerformed&&!a)};
            return;
        }
        if(name==='EnableDirectActionIfModeUsed'||name==='DisableDirectActionIfModeUsed')return direct(x,name.startsWith('Enable'));
        if(name==='GetObjectReference')return x.source||null;
        if(name==='SetObjectReference'){x.source=a;return}
        const k=name.slice(4);
        if(name.startsWith('get_'))return M.copy(x[k]??null);
        if(name.startsWith('set_')){x[k]=M.copy(a);return}
        throw Error(type+'.'+name);
    }
    return {call,direct,read:(r,name='ReadValue')=>r?command(r,name,[]):null};
}
