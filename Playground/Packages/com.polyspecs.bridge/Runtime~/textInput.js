// One SPECS text session per scene. Process input on the gameplay tick so
// UnityEvent listeners can edit the field, switch focus or destroy the owner.
function polyTextInput(S,usable){
    const at=id=>S.map[id];
    let session=null;
    const lines=['SingleLine','MultiLineSubmit','MultiLineNewline'];
    const rules=['None','Integer','Decimal','Alphanumeric','Name','EmailAddress'];
    // ContentType sets the validation, soft keyboard and password mode as
    // one operation. Changing those independently switches to Custom.
    const modes=[[0,0,0],[1,0,0],[0,2,1],[0,2,2],[0,1,3],[0,6,4],[0,7,5],[2,0,0],[2,4,1]];
    function overflow(c){
        const e=c.edit,t=at(e.label);
        if(t?.ui?.legacy)S.typography.call('UI.Text','set_horizontalOverflow',t.components['UI.Text'],+(e.line==='SingleLine'));
    }
    function configure(c){
        const e=c.edit;
        e.mask=e.inputType===2?String.fromCharCode(e.asteriskChar):'';
        e.layout=e.mask?(e.keyboardType===4||e.validation==='Integer'?'Pin':'Password'):
            e.validation==='EmailAddress'||e.keyboardType===7?'Email':e.keyboardType===3?'Url':
            e.keyboardType===5?'Phone':['Integer','Decimal','Digit'].includes(e.validation)||[2,4,11].includes(e.keyboardType)?'Num':'Text';
        overflow(c);
    }
    function legacy(c){
        const e=c.edit;
        e.contentType??=0;
        e.inputType??=e.mask?2:0;
        e.asteriskChar??=e.mask?e.mask.charCodeAt(0):42;
        e.keyboardType??=0;
        e.caretWidth??=1;e.caretBlinkRate??=.85;
        e.caretColor??=[50/255,50/255,50/255,1];
        e.selectionColor??=[168/255,206/255,1,192/255];
        e.shouldActivateOnSelect??=true;e.shouldHideMobileInput??=true;
        c.anchor=c.focus=0;
    }
    const caret=(c,anchor)=>anchor?c.anchor:c.focus;
    function validate(c,src,typed){
        const e=c.edit,custom=c.validateInput,builtin=S.doc.types?.$validateInput;
        // uGUI 2.7 counts accepted characters for both programmatic
        // and typed edits. Earlier setters only examined the first N.
        const end=e.limit>0&&!typed&&!(S.doc.ugui>=27)?boundary(src,e.limit):src.length;
        let out='';
        if(!typed)c.anchor=c.focus=src.length;
        for(let i=0;i<end;i++){
            const args=[out,out.length,src.charCodeAt(i)];
            const code=custom?S.broadcast(custom,args):S.run(builtin,[c,...args]);
            if(code)out+=String.fromCharCode(code);
            if(e.limit&&out.length>=e.limit)break;
        }
        return out;
    }
    function windowText(c,label,value){
        const d=label.ui.legacy;
        if(!label.ui.face?.sizes?.length||!value)return value;
        const width=label.rect[2],height=label.rect[3],multi=c.edit.line!=='SingleLine';
        if(width<=0||height<=0)return value;
        const fits=(start,end)=>{
            const m=S.typography.measure(label,d.fontSize,width,value.slice(start,end));
            return multi?m.height<=height+.01:m.width<=width+.01;
        };
        if(fits(0,value.length)){c.first=0;return value}
        const caret=focused(c)?(c.preedit?.end??c.focus):0;
        let lo=focused(c)?Math.min(c.first||0,caret):0,hi=caret;
        while(lo<hi){
            const mid=(lo+hi)>>1;
            if(fits(mid,caret))hi=mid;else lo=mid+1;
        }
        const start=c.first=boundary(value,lo);
        hi=value.length;
        while(lo<hi){
            const mid=(lo+hi+1)>>1;
            if(fits(start,mid))lo=mid;else hi=mid-1;
        }
        return value.slice(start,boundary(value,lo));
    }
    function fieldRows(c){
        const label=at(c.edit.label),rect=label?.rect||[0,0,0,0];
        const u=label?.ui,d=u?.legacy;
        const scale=d?.pixelsPerUnit||1,size=d?.fontSize||14;
        const row=d&&S.typography.row(u.face,size,d.fontStyle,scale);
        const line=(row?.step||size*1.2)/scale*(d?.lineSpacing??1);
        const text=shown(c);
        const rows=[];
        let start=0,offsets=[0],last=0;
        function end(){
            const width=offsets[offsets.length-1];
            const left=rect[0]+((d?.alignment||0)%3)*(rect[2]-width)/2;
            rows.push({start,offsets,left,line});
            offsets=[0];last=0;
        }
        for(let i=0;i<text.length;i++){
            const ch=text[i];
            if(ch==='\n'){end();start=i+1;continue}
            const advance=row?S.typography.advance(ch,row)/scale:size*.5;
            if(c.edit.line!=='SingleLine'&&last>0&&last+advance>rect[2]){
                end();start=i;
            }
            offsets.push(last+=advance);
        }
        end();
        const first=location(rows,c.first||0).row;
        const top=rect[1]+rect[3]-Math.floor((d?.alignment||0)/3)*Math.max(0,rect[3]-line*rows.length)/2;
        for(let i=0;i<rows.length;i++)rows[i].top=top+(first-i)*line;
        if(rows.length===1)rows[0].left-=rows[0].offsets[c.first||0]||0;
        return rows;
    }
    function location(rows,index){
        let row=0;
        while(row+1<rows.length&&rows[row+1].start<=index)row++;
        const line=rows[row];
        return {row,x:line.left+line.offsets[Math.min(line.offsets.length-1,index-line.start)]};
    }
    function closest(row,x){
        const a=row.offsets;
        for(let i=1;i<a.length;i++)if(x-row.left<(a[i]+a[i-1])*.5)return row.start+i-1;
        return row.start+a.length-1;
    }
    function localPoint(c,p,camera,legacy){
        const label=at(c.edit.label),space=S.canvasSpace;
        if(!label||!space)return S.v2(p.x,p.y);
        if(legacy){
            const canvas=space.nearest(label,true);
            if(!canvas)return S.v2(p.x,p.y);
            camera=canvas.ui.eventCamera?S.component(at(canvas.ui.eventCamera),'Camera'):null;
            if(!canvas.ui.screen&&!camera)return S.v2();
        }
        const hit=space.intersect(label,p,camera)?.local;
        return hit?S.v2(hit.x,hit.y):S.v2();
    }
    // Keep the selection on the label's render transform. It participates
    // in the same masks and group fades, without altering the hierarchy
    // inspected by GetComponentsInChildren or the field's string value.
    function selectionMesh(){
        const entry=session,c=entry?.owner;
        if(!entry||c.$type!=='UI.InputField')return;
        const d=c.edit,label=at(d.label);
        if(entry.label!==label){
            if(entry.label?.ui)entry.label.ui.editing=null;
            entry.label=label;entry.stamp=null;
        }
        const u=label?.ui;
        if(!u?.legacy||label.dead||!label.label)return;
        const lo=c.preedit?.start??Math.min(c.anchor,c.focus),hi=c.preedit?.end??Math.max(c.anchor,c.focus);
        const selecting=hi>lo;
        const col=selecting?d.selectionColor:d.customCaretColor?d.caretColor:null;
        const base=label.label.color;
        const components=col||[base.r,base.g,base.b,base.a];
        const stamp=[shown(c),c.first,lo,hi,d.mask,d.caretWidth,u.fontRevision,...label.rect,...components];
        if(!entry.stamp||stamp.some((v,i)=>v!==entry.stamp[i])){
            entry.stamp=stamp;entry.blink=S.time.unscaledTime;
            const vertices=[],indices=[],rows=fieldRows(c);
            const [x,y,w,h]=label.rect;
            function block(left,right,row){
                const a=Math.max(x,left),b=Math.min(x+w,right);
                const top=Math.min(y+h,row.top),bottom=Math.max(y,row.top-row.line);
                if(b<=a||top<=bottom||vertices.length>=8*65532)return;
                const i=vertices.length/8;
                vertices.push(a,bottom,0,0,0,1,0,0,a,top,0,0,0,1,0,1,
                    b,top,0,0,0,1,1,1,b,bottom,0,0,0,1,1,0);
                indices.push(i,i+1,i+2,i+2,i+3,i);
            }
            if(selecting){
                for(const row of rows){
                    const first=Math.max(lo-row.start,0),last=Math.min(hi-row.start,row.offsets.length-1);
                    if(first<last)block(row.left+row.offsets[first],row.left+row.offsets[last],row);
                }
            }else{
                const p=location(rows,lo),width=Math.max(0,d.caretWidth);
                const left=Math.min(x+w-width,Math.max(x,p.x));
                block(left,left+width,rows[p.row]);
            }
            entry.part=indices.length?{transparent:true,color:S.fcolor(...components),picture:{vertices,indices}}:null;
        }
        const show=selecting||!(d.caretBlinkRate>0)||((S.time.unscaledTime-entry.blink)*d.caretBlinkRate)%1<.5;
        u.editing=show?entry.part:null;
    }
    function pointer(c,name,event){
        if(!event||event.button||!usable(c)||!at(c.edit.label))return;
        const down=name==='OnPointerDown';
        if(name==='OnPointerClick'){open(c);return}
        if(name==='OnBeginDrag'){c.dragging=true;return}
        if(name==='OnEndDrag'){c.dragging=false;c.outside=null;return}
        if(down){
            const had=focused(c);
            S.ui.navigation?.select(c,event,false);
            if(!had){event.used=1;return}
        }
        const hit=down?event.pointerPressRaycast:event.pointerCurrentRaycast;
        const p=down&&hit?.screenPosition||event.position||S.v2();
        const label=at(c.edit.label);
        const pt=hit?.worldPosition&&hit.gameObject?S.project(label,hit.worldPosition,true):localPoint(c,p,event.pressEventCamera);
        const rows=fieldRows(c);
        let i=0;
        while(i+1<rows.length&&pt.y<rows[i+1].top)i++;
        const pos=closest(rows[i],pt.x);
        selectRange(c,down?pos:c.anchor,pos);
        if(!down&&c.dragging){
            const [x,y,w,h]=label.rect;
            c.outside=c.edit.line==='SingleLine'?(pt.x<x?276:pt.x>x+w?275:0):(pt.y<y?274:pt.y>y+h?273:0);
            if(!c.outside)c.nextDrag=0;
        }
        event.used=1;
    }
    function selectRange(c,anchor,focus){
        c.anchor=boundary(c.value,anchor);c.focus=boundary(c.value,focus);
        paint(c);push(c);
    }
    const prev=(s,i)=>boundary(s,i-1);
    const next=(s,i)=>Math.min(s.length,i+(boundary(s,i+1)===i?2:1));
    function word(s,i,dir){
        const gap=ch=>' \t\r\n'.includes(ch);
        if(dir<0){
            if(i>0)i=prev(s,i);
            while(i>0&&!gap(s[i-1]))i=prev(s,i);
        }else{
            while(i<s.length&&!gap(s[i]))i=next(s,i);
            if(i<s.length)i=next(s,i);
        }
        return i;
    }
    function patch(c,from,to,input){
        if(c.edit.readOnly)return;
        const e=c.edit,rest=c.value.slice(0,from)+c.value.slice(to);
        let result=rest,at=from;
        for(let i=0;i<input.length;i++){
            if(e.limit&&result.length>=e.limit)break;
            let code=input.charCodeAt(i);
            const method=S.doc.types?.$validateInput;
            if(c.validateInput)code=S.broadcast(c.validateInput,[result,at,code]);
            else if(e.validation!=='None'&&Number.isInteger(method))code=S.run(method,[c,result,at,code]);
            if(!code)continue;
            result=result.slice(0,at)+String.fromCharCode(code)+result.slice(at);at++;
        }
        if(input&&at===from)return;
        if(result===c.value&&from===to)return;
        c.value=result;c.anchor=c.focus=at;
        S.signal(c,'onValueChanged',[c.value]);
        if(!c.$node.dead){paint(c);push(c)}
    }
    function process(c,event){
        if(!event)throw S.exception('Missing key event','System.ArgumentNullException');
        const code=event.keyCode|0,mod=event.modifiers|0,shift=!!(mod&1),command=!!(mod&10);
        const shortcut=command&&!shift&&!(mod&4);
        const s=c.value,start=Math.min(c.anchor,c.focus),end=Math.max(c.anchor,c.focus);
        const move=i=>selectRange(c,shift?c.anchor:i,i);
        if(shortcut&&code===97){selectRange(c,s.length,0);return}
        if(shortcut&&(code===99||code===120||code===277)){
            S.imgui.call('GUIUtility','set_systemCopyBuffer',null,[c.edit.mask?'':s.slice(start,end)]);
            if(code===120)patch(c,start,end,'');
            return;
        }
        if(shortcut&&code===118||shift&&!command&&code===277){
            let value=S.imgui.call('GUIUtility','get_systemCopyBuffer',null,[]);
            if(c.edit.line==='SingleLine')value=value.replace(/[\r\n\t]/g,'');
            patch(c,start,end,value);return;
        }
        switch(code){
            case 8:return patch(c,start===end?prev(s,start):start,end,'');
            case 127:return patch(c,start,start===end?next(s,end):end,'');
            case 278:return move(0);
            case 279:return move(s.length);
            case 275:case 276:{
                const right=code===275;
                if(!shift&&start!==end)return move(right?end:start);
                return move(command?word(s,c.focus,right?1:-1):right?next(s,c.focus):prev(s,c.focus));
            }
            case 273:case 274:{
                if(c.edit.line==='SingleLine')return move(code===273?0:s.length);
                const rows=fieldRows(c),p=location(rows,c.focus);
                const j=p.row+(code===273?-1:1);
                return move(j<0?0:j>=rows.length?s.length:closest(rows[j],p.x));
            }
            case 13:case 271:if(c.edit.line!=='MultiLineNewline')return true;break;
            case 27:c.wasCanceled=true;return true;
        }
        let ch=event.character|0;
        if(ch===13||ch===3)ch=10;
        if(ch===127||ch<32&&!(c.edit.line!=='SingleLine'&&(ch===9||ch===10)))return;
        patch(c,start,end,String.fromCharCode(ch));
    }
    function selectedKeys(c,ev){
        if(!focused(c)||!S.imgui)return;
        const key={};
        while(S.imgui.call('Event','PopEvent',null,[key])){
            if(key.rawType!==4)continue;
            const finish=process(c,key);
            if(ev)ev.used=1;
            if(finish){
                close(c,!c.wasCanceled);
                break;
            }
        }
    }
    function setup(c,map){
        const opts=c.config.edit;
        c.edit={...opts,label:map(opts.label),placeholder:map(opts.placeholder)};
        c.value=opts.text||'';
        c.anchor=c.focus=c.value.length;
        if(c.$type==='UI.InputField')legacy(c);
        const label=at(c.edit.label);
        if(label&&label.ui)label.ui.plain=true;
        paint(c);
    }
    // Composition changes the displayed span, never the committed value.
    // Listeners can still observe or replace the original value while editing.
    function preedit(c,text,start,end){
        if(!text||c.edit.mask){
            if(!c.preedit)return;
            c.preedit=null;
        }else{
            const a=boundary(c.value,start??Math.min(c.anchor,c.focus));
            const b=boundary(c.value,end??Math.max(c.anchor,c.focus));
            const lo=Math.min(a,b),hi=Math.max(a,b);
            c.preedit={value:c.value.slice(0,lo)+text+c.value.slice(hi),start:lo,end:lo+text.length};
        }
        if(c.edit.panel)S.toolkit.fields.redraw(c.element);
        else paint(c);
    }
    function shown(c){
        return c.edit.mask?c.edit.mask.repeat(c.value.length):c.preedit?.value??c.value;
    }
    function paint(c){
        if(c.edit.panel)return;
        const label=at(c.edit.label),hint=at(c.edit.placeholder);
        const value=shown(c);
        if(label&&label.label){
            if(label.ui?.legacy&&S.typography)S.typography.label(label,windowText(c,label,value));
            else label.label.text=value;
        }
        if(hint&&hint.ui){
            hint.ui.checked=!value;
            if(hint.components[hint.kind])hint.components[hint.kind].$enabled=hint.visible=!value;
        }
    }
    // Unity measures string lengths and caret offsets in UTF-16 units.
    function boundary(text,position){
        let i=Math.min(text.length,Math.max(0,position|0));
        if(i>0&&i<text.length&&/[\uD800-\uDBFF]/.test(text[i-1])&&/[\uDC00-\uDFFF]/.test(text[i]))--i;
        return i;
    }
    function clean(c,raw,typed){
        const e=c.edit;
        let value=String(raw??'').replace(/\0/g,'');
        value=e.line==='MultiLineNewline'||e.line==='MultiLineSubmit'?value.replace(/\r\n?/g,'\n'):value.replace(/[\r\n\t]/g,'');
        if(c.$type==='UI.InputField'&&(c.validateInput||e.validation!=='None'&&Number.isInteger(S.doc.types?.$validateInput)))
            return validate(c,value,typed);
        const accepted=c.$type==='UI.InputField'&&S.doc.ugui>=27&&e.validation!=='None';
        if(!typed&&!accepted&&e.limit>0)value=value.slice(0,boundary(value,e.limit));
        if(e.validation==='Integer'||e.validation==='Decimal'||e.validation==='Digit'){
            let valid='',decimal=false;
            for(let i=0;i<value.length;i++){
                const ch=value[i];
                if(ch>='0'&&ch<='9'||ch==='-'&&e.validation!=='Digit'&&!valid)valid+=ch;
                else if(e.validation==='Decimal'&&ch==='.'&&!decimal){valid+=ch;decimal=true}
            }
            value=valid;
        }else if(e.validation==='Alphanumeric')value=value.replace(/[^0-9a-z]/gi,'');
        else if(e.validation==='EmailAddress'){
            const source=value.replace(/[^0-9a-z.!#$%&'*+/=?^_{}|~@-]/gi,'');
            let out='',hasAt=false;
            for(const ch of source){
                if(ch==='@'){if(hasAt)continue;hasAt=true}
                if(ch==='.'&&out.endsWith('.'))continue;
                out+=ch;
            }
            value=out;
        }else if(e.validation==='Name'){
            const source=value.replace(/[^a-z '\u0080-\uFFFF]/gi,'');
            let name='',apostrophe=false;
            for(let ch of source){
                if(ch===' '||ch==="'"){
                    if(!name||name.endsWith(' ')||name.endsWith("'"))continue;
                    if(ch==="'"){if(apostrophe)continue;apostrophe=true}
                }else ch=!name||name.endsWith(' ')?ch.toUpperCase():name.endsWith("'")?ch:ch.toLowerCase();
                name+=ch;
            }
            value=name;
        }
        return e.limit>0?value.slice(0,boundary(value,e.limit)):value;
    }
    const focused=c=>!!session&&session.owner===c;
    function push(c){
        if(!focused(c)||!session.driver?.update)return;
        preedit(c,null);
        session.driver.update(c.value,c.anchor,c.focus);
    }
    function set(c,raw,notify=true,typed=false,anchor,focus){
        const field=c.$type==='UI.InputField'&&!typed;
        if(field&&raw===c.value)return;
        const value=clean(c,raw,typed),changed=field||c.value!==value;
        if(field&&c.anchor>value.length)c.focus=c.anchor=value.length;
        c.value=value;
        c.anchor=boundary(value,anchor??c.anchor);c.focus=boundary(value,focus??c.focus);
        if(changed){
            if(!field)paint(c);
            if(notify)S.signal(c,'onValueChanged',[value]);
            if(field&&!c.$node.dead)paint(c);
        }
        if(typed?value!==raw:changed)push(c);
    }
    function close(c,submit=false,dismiss=true,silent=false){
        if(!focused(c))return;
        const previous=session;
        if(previous.label?.ui)previous.label.ui.editing=null;
        session=null;
        preedit(c,null);
        previous.pending.length=0;
        if(dismiss)previous.driver?.close();
        if(silent||c.$node.dying||c.$node.dead)return;
        if(c.wasCanceled&&c.$type==='UI.InputField')set(c,previous.original);
        if(submit)S.signal(c,'onSubmit',[c.value]);
        if(!c.$node.dead)S.signal(c,'onEndEdit',[c.value]);
        if(!c.$node.dead&&c.events?.onDeselect)S.signal(c,'onDeselect',[c.value]);
        if(c.$type==='UI.InputField'&&!focused(c)){c.anchor=c.focus=0;c.dragging=false;c.outside=null}
    }
    function check(){
        const c=session?.owner;
        if(c&&(!usable(c)||c.edit.readOnly||!at(c.edit.label)))close(c);
    }
    function open(c){
        if(focused(c)||!usable(c)||c.edit.readOnly||!at(c.edit.label))return;
        if(session)close(session.owner);
        if(session||!usable(c)||c.edit.readOnly)return;
        c.wasCanceled=false;
        const entry=session={owner:c,pending:[],driver:null,original:c.value};
        c.anchor=c.edit.selectAll?0:c.value.length;c.focus=c.value.length;
        if(c.events?.onSelect)S.signal(c,'onSelect',[c.value]);
        check();
        if(session===entry)connect(c,entry);
    }
    function reconnect(c){
        if(!focused(c))return;
        const old=session;
        const entry=session={owner:c,pending:[],driver:null,original:old.original};
        if(old.label?.ui)old.label.ui.editing=null;
        old.pending.length=0;
        old.driver?.close();
        preedit(c,null);
        if(session===entry)connect(c,entry);
    }
    function connect(c,entry){
        // uGUI caches the effective keyboard policy on activation.
        // On mobile and WebGL, hardware editing suppresses the software
        // keyboard. UI Toolkit makes its own decision via hideSoftKeyboard.
        const platform=S.doc.host?.platform;
        if(!c.edit.panel){
            entry.inPlace=!!S.softInput?.inPlace();
            if(entry.inPlace&&(platform===11||platform===17))return;
        }
        if(c.edit.hideKeyboard||!S.adapter.keyboard)return;
        const enqueue=(kind,value,start,end)=>{
            if(session!==entry)return;
            const q=entry.pending;
            // Bound work if an input method floods selection or compose events.
            if(q.length>=64){entry.pending.length=0;q.push({kind:'error'});return}
            q.push({kind,value,start,end});
        };
        try{
            const request=S.softInput?S.softInput.requestField:opts=>S.adapter.keyboard(opts);
            entry.driver=request({
                multiline:c.edit.line==='MultiLineNewline',type:c.edit.keyboardType||0,limit:c.edit.limit,
                layout:c.edit.layout,text:c.value,secure:!!c.edit.mask,hidePreview:!!c.edit.shouldHideMobileInput,anchor:c.anchor,focus:c.focus,
                change:(value,start,end)=>enqueue('change',String(value),start,end),
                selection:(start,end)=>enqueue('range',null,start,end),
                compose:(value,start,end)=>enqueue('compose',value,start,end),
                submit:()=>enqueue('submit'),dismiss:done=>enqueue(done?'close':'dismiss'),error:()=>enqueue('error')
            });
        }catch(_){enqueue('error')}
    }
    function tick(){
        check();
        const entry=session;
        if(!entry)return;
        const c=entry.owner;
        if(entry.inPlace!==undefined&&entry.inPlace!==!!S.softInput?.inPlace()){
            close(c);
            return;
        }
        if(c.dragging&&c.outside&&S.time.unscaledTime>=(c.nextDrag||0)){
            process(c,{keyCode:c.outside,modifiers:1});
            c.nextDrag=S.time.unscaledTime+(c.edit.line==='SingleLine'?.05:.1);
        }
        for(const msg of entry.pending.splice(0)){
            if(session!==entry)break;
            if(msg.kind==='compose')preedit(c,msg.value,msg.start,msg.end);
            else if(c.edit.panel&&(msg.kind==='range'||msg.kind==='change'))S.toolkit.fields.typed(c,msg);
            else if(msg.kind==='change')set(c,msg.value,true,true,msg.start??msg.value.length,msg.end??msg.value.length);
            else if(msg.kind==='range'){c.anchor=boundary(c.value,msg.start);c.focus=boundary(c.value,msg.end)}
            else if(msg.kind==='submit'&&c.edit.line==='MultiLineNewline'){
                const i=Math.min(c.anchor,c.focus),j=Math.max(c.anchor,c.focus);
                const value=c.value.slice(0,i)+'\n'+c.value.slice(j);
                if(c.edit.panel)S.toolkit.fields.typed(c,{kind:'change',value,start:i+1,end:i+1});
                else set(c,value,true,true,i+1,i+1);
                push(c);
            }
            else{
                if(msg.kind==='error'&&S.adapter.log)S.adapter.log('Text input unavailable. Check the Input Framework (Text) permission.');
                if(msg.kind==='dismiss'&&c.$type==='UI.InputField'){
                    c.wasCanceled=true;
                    set(c,entry.original);
                }
                if(entry===session)close(c,msg.kind==='submit',msg.kind!=='dismiss');
            }
            check();
        }
    }
    function activeKeyboard(c){return c&&focused(c)?session.driver?.keyboard||null:null}
    function call(c,name,a){
        const e=c.edit;
        if(c.$type==='UI.InputField'){
            const key=name.slice(4),writing=name.startsWith('set_');
            if(['caretWidth','caretBlinkRate','keyboardType','inputType','contentType','asteriskChar',
                'shouldHideMobileInput','shouldActivateOnSelect','customCaretColor','lineType','characterValidation'].includes(key)){
                const value=key==='lineType'?lines.indexOf(e.line):
                    key==='characterValidation'?rules.indexOf(e.validation):+e[key];
                if(!writing)return value;
                if(value===+a)return;
                if(key==='contentType'){
                    e.contentType=a;
                    const mode=modes[a];
                    if(mode){
                        e.inputType=mode[0];e.keyboardType=mode[1];e.validation=rules[mode[2]];
                        if(a>1)e.line='SingleLine';
                    }
                }else if(key==='lineType'){
                    e.line=lines[a];
                    if(e.contentType>1)e.contentType=9;
                }else if(key==='characterValidation'){
                    e.validation=rules[a];e.contentType=9;
                }else{
                    e[key]=a;
                    if(key==='inputType'||key==='keyboardType')e.contentType=9;
                    else if(key!=='asteriskChar'){
                        if(key==='shouldHideMobileInput')reconnect(c);
                        return;
                    }
                }
                configure(c);paint(c);
                if(key!=='asteriskChar'&&key!=='characterValidation')reconnect(c);
                return;
            }
            if(key==='caretColor'||key==='selectionColor'){
                if(writing){e[key]=[a.r,a.g,a.b,a.a];return}
                if(key==='caretColor'&&!e.customCaretColor){
                    const col=at(e.label)?.label?.color;
                    if(col)return S.fcolor(col.r,col.g,col.b,col.a);
                }
                return S.fcolor(...e[key]);
            }
            switch(name){
                case 'OnSelect':
                    if(e.shouldActivateOnSelect&&usable(c))open(c);
                    return;
                case 'OnSubmit':
                    if(usable(c)&&!focused(c)){
                        if(S.ui.navigation)S.ui.navigation.select(c,a,false);
                        open(c);
                    }
                    return;
                case 'OnDeselect':return close(c);
                case 'OnPointerDown':case 'OnPointerClick':case 'OnBeginDrag':case 'OnEndDrag':case 'OnDrag':
                    return pointer(c,name,a);
                case 'ScreenToLocal':return localPoint(c,a,null,true);
                case 'OnUpdateSelected':return selectedKeys(c,a);
                case 'ProcessEvent':process(c,a);return;
                case 'Rebuild':
                    if(a===4)paint(c);
                    return;
                case 'LayoutComplete':case 'GraphicUpdateComplete':return;
                case 'get_onValidateInput':return c.validateInput||null;
                case 'set_onValidateInput':c.validateInput=a;return;
                case 'get_multiLine':return +(e.line!=='SingleLine');
                case 'get_wasCanceled':return +!!c.wasCanceled;
                case 'get_touchScreenKeyboard':return activeKeyboard(c);
                case 'CalculateLayoutInputHorizontal':case 'CalculateLayoutInputVertical':return;
                case 'get_minWidth':return 5;
                case 'get_minHeight':return 0;
                case 'get_flexibleWidth':case 'get_flexibleHeight':return -1;
                case 'get_layoutPriority':return 1;
                case 'get_preferredWidth':case 'get_preferredHeight':{
                    const label=at(e.label);
                    if(!label?.ui?.legacy)return 0;
                    const horizontal=name==='get_preferredWidth';
                    const metrics=S.typography.measure(label,label.ui.legacy.fontSize,horizontal?0:label.rect[2],c.value);
                    return horizontal?metrics.width:metrics.height;
                }
            }
        }
        switch(name){
            case 'get_text':return c.value;
            case 'set_text':return set(c,a);
            case 'SetTextWithoutNotify':return set(c,a,false);
            case 'get_isFocused':return +focused(c);
            case 'ActivateInputField':case 'Select':return open(c);
            case 'DeactivateInputField':return close(c);
            case 'ReleaseSelection':c.anchor=c.focus;push(c);return;
            case 'get_resetOnDeActivation':return +(e.reset!==false);
            case 'set_resetOnDeActivation':e.reset=!!a;return;
            case 'get_shouldHideSoftKeyboard':return +!!e.hideKeyboard;
            case 'set_shouldHideSoftKeyboard':if(e.hideKeyboard!==!!a){e.hideKeyboard=!!a;reconnect(c)}return;
            case 'ForceLabelUpdate':return paint(c);
            case 'get_readOnly':return +e.readOnly;
            case 'set_readOnly':e.readOnly=!!a;check();return;
            case 'get_characterLimit':return e.limit;
            case 'set_characterLimit':
                e.limit=Math.max(0,a|0);
                if(focused(c)&&session.driver?.keyboard)session.driver.keyboard.limit=e.limit;
                return;
            case 'set_textComponent':
                e.label=a?.$node?.id||0;
                if(a?.$node?.ui){
                    a.$node.ui.plain=true;
                    if(a.$node.ui.legacy)S.typography.call('UI.Text','set_horizontalOverflow',a,+(e.line==='SingleLine'));
                }
                check();return paint(c);
            case 'set_placeholder':e.placeholder=a?.$node?.id||0;return paint(c);
            case 'get_textComponent':return S.component(at(e.label),at(e.label)?.kind||'UI.Text');
            case 'get_placeholder':return S.component(at(e.placeholder),'UI.Graphic');
            case 'get_stringPosition':case 'get_selectionStringFocusPosition':case 'get_caretPosition':case 'get_selectionFocusPosition':return c.focus;
            case 'get_selectionStringAnchorPosition':case 'get_selectionAnchorPosition':return c.anchor;
            case 'set_stringPosition':case 'set_caretPosition':c.anchor=c.focus=boundary(c.value,a);return push(c);
            case 'set_selectionStringAnchorPosition':case 'set_selectionAnchorPosition':c.anchor=boundary(c.value,a);return push(c);
            case 'set_selectionStringFocusPosition':case 'set_selectionFocusPosition':c.focus=boundary(c.value,a);return push(c);
            case 'MoveTextEnd':c.focus=c.value.length;if(!a)c.anchor=c.focus;return push(c);
            case 'MoveTextStart':c.focus=0;if(!a)c.anchor=0;return push(c);
            case 'get_onSubmit':case 'get_onEndEdit':case 'get_onSelect':case 'get_onDeselect':
            case 'get_onValueChanged':return {signals:c.events,key:name.slice(4)};
        }
        throw Error('Unsupported text field API '+name);
    }
    return {setup,open,selectionMesh,caret,call,tick,check,focused,activeKeyboard,push,boundary,get editing(){return !!session},get panelFocused(){return !!session?.owner.edit.panel},dispose:c=>close(c,false,true,true),
        blurExcept:c=>{if(session&&session.owner!==c)close(session.owner)},
        reset:(silent=false)=>{if(session)close(session.owner,false,true,silent)}};
}
