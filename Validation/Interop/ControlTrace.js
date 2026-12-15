// Replay only normalized inputs captured by the editor-side test. Inspect
// the resulting state without changing any control, listener or scene.
function polyExtension(){}
// The observer sits outside the exported game. Delegate every invocation to
// the compiled body with its original receiver, arguments, return and errors.
// Count distinct method IDs as overloads can share a symbol.
const mountControlScene=polyScene;
let controlCalls;
polyScene=function(doc,program,adapter,native){
    const calls=controlCalls={compiled:0,entered:0,names:Object.create(null)};
    const traced=program.map((body,id)=>{
        const name=doc.symbols[id];
        if(!name.startsWith('TMPro.'))return body;
        calls.compiled++;
        let seen=false;
        return function(runtime,args){
            if(!seen){seen=true;calls.entered++}
            calls.names[name]=(calls.names[name]||0)+1;
            return body(runtime,args);
        };
    });
    return mountControlScene(doc,traced,adapter,native);
};
polyExtension.beforeTick=(function(){
    const recording=null/*InputRecording*/;
    const menu=recording.kind==='menu',taps=recording.taps;
    const messages=['Hello SPECS','Welcome 42'];
    let frame=0,initial,keyboard,driver,first,second,field,target;
    function requireState(condition,what){
        if(!condition)throw Error('Control playback '+recording.kind+' frame '+frame+' failed '+what);
    }
    return function(s){
        if(++frame>89)return;
        if(frame===1){
            s.time.captureDeltaTime=1/60;
            requireState(s.screen.width===recording.width&&Math.round(s.screen.width/s.doc.aspect)===recording.height,'viewport');
            if(!menu){
                // Synthetic software keyboard at the existing host boundary.
                // Native keyboard creation is covered by the separate host test.
                driver=s.adapter.keyboard;
                s.adapter.keyboard=spec=>{
                    keyboard=spec;
                    return {close(){if(keyboard===spec)keyboard=null},update(){}};
                };
            }
        }
        if(frame===4){
            initial=s.nodes.length;
            const scripts=[];
            for(const n of s.nodes)if(s.active(n))for(const x of n.scripts)scripts.push(x);
            if(menu){
                const controls=scripts.filter(x=>x.$type==='TMPro.TMP_Dropdown');
                first=controls.find(x=>!x.m_Placeholder);
                second=controls.find(x=>x.m_Placeholder);
                requireState(first&&second&&first.m_Value===0&&second.m_Value===-1,'initial values');
            }else{
                field=scripts.find(x=>x.$type==='TMPro.TMP_InputField'&&x.m_Text==='');
                requireState(field&&recording.messages===2,'input');
            }
        }
        function tap(index,at){
            if(frame===at||frame===at+1)s.pointer(taps[index*2],taps[index*2+1],frame===at);
        }
        tap(0,5);
        if(menu){
            if(frame===21){
                requireState(first.m_Dropdown&&first.m_Items.length===3,'expanded list');
                target=first.m_Items[2].m_Text.m_text;
                requireState(target&&target!==first.m_CaptionText.m_text,'different choice');
            }
            tap(1,22);
            if(frame===42){
                requireState(!first.m_Dropdown&&first.m_Value===recording.selection&&recording.selection===2,'selection');
                requireState(first.m_CaptionText.m_text===target&&s.nodes.length===initial,'caption or cleanup');
            }
            tap(2,43);
            if(frame===60)requireState(second.m_Dropdown&&second.m_Items.length===3,'second menu');
            tap(3,63);
            if(frame===88)requireState(!second.m_Dropdown&&second.m_Value===-1&&s.nodes.length===initial,'outside click');
        }else{
            for(let i=0;i<messages.length;i++){
                const text=messages[i],at=11+i*24;
                if(frame===at){
                    requireState(field.m_AllowInput&&keyboard,'keyboard focus');
                    keyboard.change(text,text.length,text.length);
                }
                if(frame===at+4){
                    requireState(field.m_Text===text&&field.m_TextComponent.m_text.includes(text),'text edit');
                    keyboard.submit();
                }
                if(frame===at+14){
                    requireState(field.m_Text==='','field cleared');
                    const labels=s.nodes.filter(n=>s.active(n)&&n.scripts.some(x=>x.m_text?.includes(text)));
                    requireState(labels.length===1,'single visible chat result');
                }
            }
            if(frame===88){
                requireState(field.m_AllowInput&&keyboard,'ready for next message');
                s.adapter.keyboard=driver;
            }
        }
        if(frame===89){
            const hits=controlCalls.names;
            const owners=menu?['TMP_Dropdown.Show','TMP_Dropdown.CreateItem','TMP_Dropdown.OnSelectItem','TMP_Dropdown.Hide']:
                ['TMP_InputField.ActivateInputField','TMP_InputField.SendOnValueChanged','TMP_InputField.SendOnSubmit','TMP_InputField.SendOnEndEdit'];
            owners.push('TextMeshProUGUI.GenerateTextMesh');
            const observed=owners.map(name=>name+'='+(hits['TMPro.'+name]||0));
            requireState(owners.every(name=>hits['TMPro.'+name]>0),'dispatch '+observed.join(', '));
            print('[PolySpecs] Controls '+recording.kind+' | '+controlCalls.entered+'/'+controlCalls.compiled+
                ' text methods entered | '+observed.join(', ')+' | '+(menu?
            'four pointer clicks, selection, caption and dismiss':'pointer focus, two synthetic keyboard edits, submits and refocus')+' PASS');
        }
    };
})();
