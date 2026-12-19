// Play to Lens text input is opt-in. Unity decides which field has focus.
// This client can only reply to its current keyboard request.
function polyLiveKeyboard(transmit,open){
    let active=null;
    function close(dismiss=true){
        const session=active;active=null;
        if(dismiss&&session?.driver)session.driver.close();
    }
    function index(value,p){
        let i=Number.isInteger(p)?Math.max(0,Math.min(value.length,p)):value.length;
        if(i>0&&i<value.length&&/[\uD800-\uDBFF]/.test(value[i-1])&&/[\uDC00-\uDFFF]/.test(value[i]))i--;
        return i;
    }
    function apply(m){
        if(m.op==='open'){
            close();
            if(!['Text','Num','Email','Phone','Url'].includes(m.layout)||typeof m.value!=='string'||m.value.length>1024)return;
            const newline=m.line==='MultiLineNewline',multi=newline||m.line==='MultiLineSubmit';
            const clean=raw=>multi?raw.replace(/\0/g,'').replace(/\r\n?/g,'\n'):raw.replace(/[\0\r\n\t]/g,'');
            const initial=m.selectAll?0:m.value.length;
            const item=active={e:m.e,request:m.request,revision:0,text:m.value,
                anchor:index(m.value,m.anchor??initial),focus:index(m.value,m.focus)};
            function reply(op,raw,dismiss=true,a,b){
                if(active!==item)return;
                const source=String(raw??'');
                let value=clean(source).slice(0,1024);
                if(/[\uD800-\uDBFF]$/.test(value))value=value.slice(0,-1);
                const range=Number.isInteger(a)&&Number.isInteger(b);
                const map=p=>index(value,source===value?p:clean(source.slice(0,index(source,p))).length);
                const anchor=range?map(a):value.length,focus=range?map(b):value.length;
                const same=item.text===value&&(!range||item.anchor===anchor&&item.focus===focus);
                if(op!=='change'||!same){
                    item.text=value;item.anchor=anchor;item.focus=focus;
                    transmit({t:'text',op,e:item.e,request:item.request,revision:++item.revision,value,
                        ...(range?{anchor,focus}:{})});
                }
                if(op!=='change')close(dismiss);
                else if(value!==source||range&&(a!==anchor||b!==focus))item.driver?.update(value,anchor,focus);
            }
            try{
                item.driver=open({
                    text:item.text,secure:false,layout:m.layout,anchor:item.anchor,focus:item.focus,multiline:newline,
                    change:(value,a,b)=>reply('change',value,true,a,b),
                    selection:(a,b)=>reply('change',item.text,true,a,b),
                    submit:()=>reply('submit',item.text,true,item.anchor,item.focus),
                    dismiss:()=>reply('dismiss',item.text,false,item.anchor,item.focus),
                    error:()=>reply('dismiss',item.text,true,item.anchor,item.focus)
                });
                if(item!==active)item.driver?.close();
            }catch(_){reply('dismiss',item.text,false)}
            return;
        }
        if(!active||active.request!==m.request||active.e!==m.e)return;
        if(m.op==='close')close();
        else if(m.op==='sync'&&active.revision===m.revision&&typeof m.value==='string'&&m.value.length<=1024){
            const anchor=index(m.value,m.anchor),focus=index(m.value,m.focus);
            if(active.text===m.value&&active.anchor===anchor&&active.focus===focus)return;
            active.text=m.value;active.anchor=anchor;active.focus=focus;
            active.driver?.update(m.value,anchor,focus);
        }
    }
    return {apply,close,flush:()=>active?.driver?.flush?.()};
}
