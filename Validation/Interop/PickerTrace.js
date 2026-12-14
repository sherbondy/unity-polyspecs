// Exercise the published picker without changing its C# or editing the
// action definition. Clear the fixture's own save at the beginning and end.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let index=0,age=0,done=false;
    return function(s,submit){
        if(done)return;
        const d=s.find('Buttons').scripts[0],p=d.picker,io=s.actions;
        const cmd=c=>{d.command=c};
        const right=(held,slot=2)=>submit({slot,x:.5,y:.5,mode:1,held,strength:+held,
            point:[0,0,1],rotation:[0,0,0,1],ray:[0,0,0,0,0,1]});
        const verify=(text,count)=>{if(p.caption!==text||p.launches!==count)
            throw Error('Picker step '+index+' '+p.caption+' x '+p.launches+' expected '+text+' x '+count)};
        if(++age>120)throw Error('Picker timeout at '+index);
        switch(index){
            case 0:io.setKeys([]);cmd(5);break;
            case 1:verify('Space',0);cmd(3);break;
            case 2:io.setKeys(['space']);break;
            case 3:verify('Space',1);io.setKeys([]);break;
            case 4:cmd(1);break;
            case 5:verify('Listening…',1);right(true);break;
            case 6:
                if(p.waiting){right(true);return}
                verify('Right pinch',1);right(false);break;
            case 7:right(true,1);break;
            case 8:verify('Right pinch',1);right(false,1);break;
            case 9:right(true);break;
            case 10:verify('Right pinch',2);right(false);cmd(3);break;
            case 11:cmd(5);break;
            case 12:verify('Space',2);cmd(4);break;
            case 13:verify('Right pinch',2);cmd(1);break;
            case 14:cmd(2);break;
            case 15:verify('Right pinch',2);cmd(1);break;
            case 16:cmd(6);break;
            case 17:if(p.waiting)throw Error('Pending operation survived disable');cmd(7);break;
            case 18:verify('Right pinch',2);right(true);break;
            case 19:right(false);verify('Right pinch',3);cmd(5);break;
            case 20:cmd(3);break;
            case 21:
                verify('Space',3);
                submit({slot:2,cancel:true});submit({slot:1,cancel:true});
                print('[PolySpecs] Guide picker, right pinch, save, restore, cancel and disable PASS');
                done=true;break;
        }
        index++;age=0;
    };
})();
