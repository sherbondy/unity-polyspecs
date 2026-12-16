// SPECS exposes one editing surface. Keyboard controls, explicit
// TouchScreenKeyboard clients and the event system all share that session.
// Only frame-thread code mutates the public Unity state.
function polySoftInput(M,S){
    const kind='TouchScreenKeyboard',rangeType='RangeInt',visible=0,done=1,canceled=2,lost=3;
    const range=(start,length)=>({$type:rangeType,$struct:true,start,length});
    const fail=(message,type='ArgumentOutOfRangeException')=>{throw S.exception(message,'System.'+type)};
    let owner=null,field=null,hide=false,ime=0,cursor=M.v2(),composition='',input='',queued='';
    const supported=()=>typeof S.adapter.keyboard==='function';
    function index(text,k){
        k=Math.max(0,Math.min(k|0,text.length));
        return k>0&&k<text.length&&/[\uD800-\uDBFF]/.test(text[k-1])&&/[\uDC00-\uDFFF]/.test(text[k])?k-1:k;
    }
    function limit(o,text){
        text=String(text??'');
        if(!o.multiline)text=text.replace(/[\r\n]/g,'');
        return o.limit>0?text.slice(0,index(text,o.limit)):text;
    }
    function layout(o){
        if(o.secure)return [4,12].includes(o.type)?'Pin':'Password';
        return ({2:'Num',3:'Url',4:'Num',5:'Phone',7:'Email',11:'Num',12:'Pin'})[o.type]||'Text';
    }
    function typed(previous,next,secure){
        if(secure||previous===next)return;
        let left=0,right=0;
        while(left<Math.min(previous.length,next.length)&&previous[left]===next[left])left++;
        while(right<Math.min(previous.length,next.length)-left&&
            previous[previous.length-1-right]===next[next.length-1-right])right++;
        left=index(previous,left);
        let delta='\b'.repeat(previous.length-left-right)+next.slice(left,next.length-right);
        if(queued.length<8192)queued+=delta.slice(0,8192-queued.length);
    }
    function finish(o,status,dismiss=true){
        if(o!==owner)return;
        const driver=o.driver;
        o.driver=null;o.state=status;o.pending.length=0;
        owner=null;composition='';
        if(dismiss)driver?.close?.();
    }
    function sync(o){
        if(owner===o||field===o)o.driver?.update?.(o.value,o.start,o.end);
        if(field===o)o.apply();
    }
    function selection(o,anchor,focus){
        o.start=index(o.value,anchor??o.value.length);
        o.end=index(o.value,focus??o.start);
    }
    function requestField(spec){
        if(owner)finish(owner,lost);
        const entry=field={$type:kind,state:visible,type:spec.type??0,secure:!!spec.secure,
            limit:Math.max(0,spec.limit|0),multiline:!!spec.multiline,value:spec.text,targetDisplay:0};
        selection(entry,spec.anchor,spec.focus);
        composition='';
        const live=()=>entry===field;
        let driver;
        function release(state,close){
            if(!live())return;
            field=null;composition='';
            entry.state=state;
            entry.driver=entry.apply=entry.deactivate=null;
            if(close)driver?.close?.();
        }
        const options={...spec,
            change(value,a,b){
                if(!live())return;
                typed(entry.value,value,spec.secure);
                entry.value=value;selection(entry,a,b);
                spec.change(value,a,b);
            },
            selection(a,b){
                if(!live())return;
                selection(entry,a,b);spec.selection(a,b);
            },
            compose(value){if(live()&&!spec.secure)composition=value},
            submit(){
                if(!live())return;
                if(!entry.multiline)entry.state=done;
                spec.submit();
            },
            dismiss(){
                if(!live())return;
                const submitted=entry.state===done;
                release(submitted?done:canceled,submitted);
                if(!submitted)spec.dismiss();
            },
            error(){
                if(!live())return;
                release(lost,true);spec.error();
            }
        };
        entry.apply=()=>spec.change(entry.value,entry.start,entry.end);
        entry.deactivate=()=>{release(done,true);spec.dismiss(true)};
        try{
            driver=S.adapter.keyboard(options);
            if(live())entry.driver=driver;
        }catch(e){release(lost,false);throw e}
        return {
            keyboard:entry,
            update(value,a,b){
                if(!live())return;
                entry.value=value;selection(entry,a,b);driver?.update?.(value,a,b);
            },
            close(){release(done,true)}
        };
    }
    function start(o){
        if(owner===o)return;
        if(owner)finish(owner,lost);
        if(field)S.ui?.text?.reset();
        if(owner||field||!supported()){o.state=lost;return}
        owner=o;o.state=visible;o.pending=[];
        const queue=o.pending;
        function enqueue(event){
            if(owner!==o||queue!==o.pending)return;
            if(queue.length>=128){queue.length=0;queue.push({action:'error'});return}
            queue.push(event);
        }
        try{
            o.driver=S.adapter.keyboard({
                text:o.value,anchor:o.start,focus:o.end,layout:layout(o),
                secure:o.secure,hidePreview:hide,multiline:o.multiline,search:o.type===10,
                change:(value,a,b)=>enqueue({action:'change',value,a,b}),
                selection:(a,b)=>enqueue({action:'selection',a,b}),
                compose:value=>enqueue({action:'composition',value}),
                submit:()=>enqueue({action:'submit'}),dismiss:()=>enqueue({action:'dismiss'}),error:()=>enqueue({action:'error'})
            });
        }catch{finish(o,lost)}
    }
    function tick(){
        const o=owner;
        if(o)for(const event of o.pending.splice(0)){
            if(o!==owner)break;
            if(event.action==='change'){
                const next=limit(o,event.value);
                typed(o.value,next,o.secure);
                o.value=next;selection(o,event.a,event.b);
                if(o.value!==event.value)sync(o);
            }else if(event.action==='selection')selection(o,event.a,event.b);
            else if(event.action==='composition'){if(!o.secure)composition=event.value}
            else if(event.action==='submit'&&o.multiline){
                const at=Math.min(o.start,o.end);
                const next=limit(o,o.value.slice(0,at)+'\n'+o.value.slice(Math.max(o.start,o.end)));
                typed(o.value,next,o.secure);o.value=next;selection(o,at+1);sync(o);
            }else if(event.action==='submit'){
                if(!o.secure)queued+='\n';
                finish(o,done);
            }else if(event.action==='dismiss')finish(o,canceled,false);
            else finish(o,lost);
        }
        input=queued;queued='';
    }
    function call(name,x,args){
        const [a,b]=args;
        switch(name){
            case 'Open':case '.ctor':{
                const o={$type:kind,state:lost,type:b??0,multiline:!!args[3],secure:!!args[4],
                    limit:Math.max(0,args[7]|0),targetDisplay:0};
                o.value=limit(o,a);selection(o);start(o);
                return o;
            }
            case 'get_text':return x.value;
            case 'set_text':x.value=limit(x,a);selection(x);sync(x);return;
            case 'get_characterLimit':return x.limit;
            case 'set_characterLimit':
                x.limit=Math.max(0,a|0);
                x.value=limit(x,x.value);selection(x,x.start,x.end);sync(x);return;
            case 'get_type':return x.type;
            case 'get_wasCanceled':return +(x.state===canceled);
            case 'get_done':return +(x.state!==visible);
            case 'get_status':return x.state;
            case 'get_active':return +(owner===x||field===x);
            case 'set_active':
                if(field===x){if(!a)x.deactivate();return}
                if(a)start(x);else finish(x,done);return;
            case 'get_visible':return +!!(field||owner);
            case 'get_isSupported':return +supported();
            // TextInputSystem sends complete text and selection updates. It
            // does not deliver per-keystroke hardware events for this session.
            case 'get_isInPlaceEditingAllowed':return +!!S.adapter.inPlaceEditing;
            case 'get_hideInput':return +hide;
            case 'set_hideInput':hide=!!a;return;
            case 'get_inputFieldAppearance':return 0;
            case 'get_area':return {x:0,y:0,width:0,height:0};
            case 'get_targetDisplay':return x.targetDisplay;
            case 'set_targetDisplay':
                if(a!==0)fail('Only the primary display has a keyboard','NotSupportedException');
                x.targetDisplay=a;return;
            case 'get_canGetSelection':return +(owner===x||field===x);
            case 'get_canSetSelection':return +((owner===x||field===x)&&!!x.driver?.update);
            case 'get_selection':return range(Math.min(x.start,x.end),Math.abs(x.end-x.start));
            case 'set_selection':
                if(a.start<0||a.length<0||a.start+a.length>x.value.length)fail('Selection outside the text');
                selection(x,a.start,a.start+a.length);sync(x);return;
            case 'get_compositionString':return ime===2?'':composition;
            case 'get_inputString':return input;
            case 'get_imeCompositionMode':return ime;
            case 'set_imeCompositionMode':ime=a;if(ime===2)composition='';return;
            case 'get_compositionCursorPos':return M.copy(cursor);
            case 'set_compositionCursorPos':cursor=M.copy(a);return;
        }
        return fail('Unsupported keyboard function '+name,'NotSupportedException');
    }
    function reset(){
        if(owner)finish(owner,lost);
        input=queued=composition='';field=null;
    }
    return {requestField,tick,call,reset};
}
