const board=find('PerlerMachine').pointer;
let placed=0;
function place(color,row,col){
    let supply,peg,cell,a,b;
    const touch=(p,held=false)=>pose(2,p,held,true);
    frame(4,i=>{
        if(!i){
            supply=find('Peg'+color+'Socket').pointer;
            peg=supply.selected;
            cell=find('[PerlerMachine] Attach ('+row+','+col+')');
            a=loc(peg.$node);b=loc(cell);
        }
        touch(a);
    });
    frame(4,()=>touch(a,true));
    frame(18,(i,n)=>{
        if(!i){
            check(color+' grasp',selected(peg.$node),peg.$node.name);
            check(color+' refill',supply.selected&&supply.selected!==peg,supply.selected?.$node.name);
        }
        const u=(i+1)/n,p=mix(a,b,u);
        p[0]+=.16*Math.sin(u*Math.PI);touch(p,true);
    });
    frame(5,()=>touch(b,true));
    frame(6,i=>{
        if(!i)check(color+' over cell',board.visitors.has(peg)&&!board.cells.has(peg),loc(peg.$node));
        touch(b);
    });
    frame(1,()=>{
        const at=board.cells.get(peg)?.$node;
        check(color+' socket',at===cell&&board.cells.size===++placed&&!selected(peg.$node),at?.name);
        const error=distance(loc(peg.$node),b);
        check(color+' alignment',error<.005,error);
        touch(b);
    });
}
place('Red',7,8);place('Violet',10,9);
