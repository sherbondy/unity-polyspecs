// Sources are optional. A released controller channel is distinct from
// a missing channel, which falls back to the current tracked hand.
function polyControllerChannels(M,S){
    const {v2,clamp}=M;
    const slots=[null,null,null];
    const buttons=['primaryButton','secondaryButton','menuButton','primary2DAxisClick','secondary2DAxisClick',
        'primary2DAxisTouch','secondary2DAxisTouch','primaryTouch','secondaryTouch'];
    const axes=['primary2DAxis','secondary2DAxis'];
    function set(side,state){
        if(side!==1&&side!==2)throw Error('Use 1 (left) or 2 (right) for controller channels');
        if(state==null){slots[side]=null;return}
        if(typeof state!=='object'||Array.isArray(state))throw Error('Expected a controller sample or null');
        const values=Object.create(null);
        for(const key of axes){
            const a=state[key];
            if(a==null)continue;
            const x=a.x??a[0],y=a.y??a[1];
            if(!Number.isFinite(x)||!Number.isFinite(y))throw Error('Expected a finite controller axis');
            const d=Math.max(1,Math.hypot(x,y));
            values[key.toLowerCase()]=v2(x/d,y/d);
        }
        for(const key of buttons)values[key.toLowerCase()]=+!!state[key];
        for(const key of ['trigger','grip']){
            const button=key+'Button',flag=key+'button';
            const level=state[key];
            if(level!==undefined){
                if(!Number.isFinite(level))throw Error('Expected a finite '+key+' value');
                values[key]=clamp(level);
            }
            if(state[button]!==undefined||level!==undefined){
                const threshold=S.actions?.settings?.defaultButtonPressPoint??.5;
                values[flag]=+(state[button]!==undefined?!!state[button]:values[key]>=threshold);
                values[key+'pressed']=values[flag];
                if(level===undefined)values[key]=values[flag];
            }
        }
        // Validate the entire sample before replacing the previous one.
        slots[side]=values;
    }
    function merge(side,sample){
        const values=slots[side];
        if(!values)return;
        for(const key of buttons)sample[key]=values[key.toLowerCase()];
        for(const key of axes){
            const a=values[key.toLowerCase()];
            if(a)sample[key]=v2(a.x,a.y);
        }
        for(const key of ['trigger','grip']){
            if(values[key]===undefined)continue;
            sample[key]=values[key];
            sample[key+'Button']=values[key+'button'];
        }
    }
    return {set,merge,buttons,axes,get:side=>slots[side],suspend(){slots[1]=slots[2]=null}};
}
