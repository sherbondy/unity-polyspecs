const keys=null;
    let inputRound=0;
    function replayKeyboard(s,t){
        if(inputRound||!s)return;
        inputRound=1;
        s.adapter.keyboard=options=>{
            const round=inputRound++;
            let frame=0,closed=false;
            return {
                flush(){
                    if(closed)return;
                    switch(++frame){
                    case 1: options.selection(options.text.length,options.text.length); break;
                    case 2: options.change(options.text+'c',options.text.length+1,options.text.length+1); break;
                    case 3: options.commit(options.text+'ci',options.text.length+2,options.text.length+2,'i'); break;
                    case 4: options.compose('o');break;
                    case 5: options.compose('');options.commit(options.text+'ció',options.text.length+3,options.text.length+3,'ó');break;
                    case 6: options.change(options.text+'ción',options.text.length+4,options.text.length+4);break;
                    case 7: if(round===1)options.submit();else options.dismiss();break;
                    }
                },
                update(value,a,b){if(closed||a<0||b<0||a>value.length||b>value.length)throw Error('Keyboard selection');},
                close(){closed=true}
            };
        };
    }
