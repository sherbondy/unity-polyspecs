// The fixture uses independent action assets. One test keyboard supplies
// the exact Play Mode sequence to each of the four notification modes.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let index=0,receivers=null,done=false;
    return function(s){
        if(done)return;
        const modes=routesReference.modes,rows=modes[0].frames;
        if(!receivers)receivers=modes.map((_,i)=>s.find('Route '+i).scripts[0]);
        if(index){
            for(let mode=0;mode<modes.length;mode++){
                const d=receivers[mode],expected=modes[mode].frames[index-1];
                const result={root:d.calls,child:d.child.calls,selected:d.selected||'',input:!!d.input,device:!!d.device};
                for(const key of Object.keys(result)){
                    if(result[key]!==expected[key])throw Error('PlayerInput '+mode+' frame '+index+' '+key+' '+result[key]+' expected '+expected[key]);
                }
            }
        }
        if(index===rows.length){
            print('[PolySpecs] PlayerInput '+modes.length+' notification modes and '+(rows.length*modes.length)+' comparisons PASS');
            done=true;return;
        }
        const item=rows[index++];
        s.actions.setKeys(item.key?[item.key]:[]);
        for(const d of receivers)d.command=item.command;
    };
})();
