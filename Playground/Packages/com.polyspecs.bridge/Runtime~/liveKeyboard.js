// Play to Lens text input is opt-in. Unity decides which field has focus.
// This client can only reply to its current keyboard request.
function polyLiveKeyboard(transmit,open){
    let active=null;
    function close(dismiss=true){
        const session=active;active=null;
        if(dismiss&&session?.driver)session.driver.close();
    }
    function apply(m){
        if(m.op==='open'){
            close();
            if(!['Text','Num','Email','Phone','Url'].includes(m.layout)||typeof m.value!=='string'||m.value.length>1024)return;
            const item=active={e:m.e,request:m.request,revision:0,text:m.value};
            function reply(op,raw,dismiss=true){
                if(active!==item)return;
                let value=String(raw??'').replace(/[\0\r\n\t]/g,'').slice(0,1024);
                if(/[\uD800-\uDBFF]$/.test(value))value=value.slice(0,-1);
                if(op==='change'&&item.text===value)return;
                item.text=value;
                transmit({t:'text',op,e:item.e,request:item.request,revision:++item.revision,value});
                if(op!=='change')close(dismiss);
                else if(value!==raw)item.driver?.update(value,value.length,value.length);
            }
            try{
                item.driver=open({
                    text:item.text,secure:false,layout:m.layout,anchor:m.selectAll?0:item.text.length,focus:item.text.length,
                    change:value=>reply('change',value),selection:()=>{},
                    submit:()=>reply('submit',item.text),dismiss:()=>reply('dismiss',item.text,false),
                    error:()=>reply('dismiss',item.text)
                });
                if(item!==active)item.driver?.close();
            }catch(_){reply('dismiss',item.text,false)}
            return;
        }
        if(!active||active.request!==m.request||active.e!==m.e)return;
        if(m.op==='close')close();
        else if(m.op==='sync'&&active.revision===m.revision&&typeof m.value==='string'&&m.value.length<=1024&&active.text!==m.value){
            active.text=m.value;
            active.driver?.update(m.value,m.value.length,m.value.length);
        }
    }
    return {apply,close};
}
