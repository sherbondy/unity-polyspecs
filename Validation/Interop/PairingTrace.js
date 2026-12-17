// Unity 6.2 Play Mode reference. Each input drives the public C# clients.
// Start a fresh group only after the previous players released their devices.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const observed={
        "RosterMeasurements": [
            "one 1 True 4/2 Keyboard True 1 K- True Drive True False ",
            "two 2 False 4/2 Keyboard True 1 K- True Drive True False;1/3 Pad True 1 -G True Drive True False ",
            "TdBF 2 False 4/2 Keyboard True 1 K- True Drive True False;1/3 Pad True 1 -G True Drive True False ",
            "pause 2 False 4/2 Keyboard True 1 K- False Drive False False;1/3 Pad True 1 -G True Drive True False ",
            "resume 2 False 4/2 Keyboard True 1 K- True Drive True False;1/3 Pad True 1 -G True Drive True False ",
            "disabled 1 True 4/2 Keyboard True 1 K- True Drive True False;-1/3  False 0 -- False - False False ",
            "changed 1 True 4/2 Pad True 1 -G True Drive True False;-1/3  False 0 -- False - False False C4",
            "yes 1 True 4/2 Keyboard True 1 K- True Drive True False;-1/3  False 0 -- False - False False C4",
            "again 2 False 4/2 Keyboard True 1 K- True Drive True False;3/3 Pad True 1 -G True Drive True False C3",
            "other 1 True -1/2  False 0 -- False - False False;3/3 Pad True 1 -G True Drive True False ",
            "reenable 2 False 2/2 Keyboard True 1 K- True Drive True False;3/3 Pad True 1 -G True Drive True False C2",
            "empty 0 True -1/2  False 0 -- False - False False;-1/3  False 0 -- False - False False "
        ],
        "SwitchMeasurements": [
            "empty False 0 0  - True - ",
            "bound True 1 1 Pad Drive True True C1",
            "replace True 1 1 Pad Drive True True C0C1C1C1C1",
            "pause True 1 1 Pad Drive False False ",
            "swap True 1 1 Pad - False False C0C1C1C1C1C1",
            "awake True 1 1 Pad Drive True True ",
            "Drive/Go True 1 True 1 1 Pad - True True ",
            "event True 1 1 Pad - True True 23",
            "off False 0 0  - False True "
        ],
        "PortMeasurements": [
            "0 start 1 Pad False [C1][][]",
            "0 pressed 1 Pad False [X][][]",
            "0 released 1 Pad False [x][][]",
            "0 lost 0 Pad True [C1L1][][]",
            "0 returned 1 Pad False [R0C1][][]",
            "0 disabled 0  False [][][]",
            "1 start 1 Pad False [C1][C1][]",
            "1 pressed 1 Pad False [X][X][]",
            "1 released 1 Pad False [x][x][]",
            "1 lost 0 Pad True [C1L1][C1L1][]",
            "1 returned 1 Pad False [R0C1][R0C1][]",
            "1 disabled 0  False [][][]",
            "2 start 1 Pad False [][][C1]",
            "2 pressed 1 Pad False [][][]",
            "2 released 1 Pad False [][][]",
            "2 lost 0 Pad True [][][C1L1]",
            "2 returned 1 Pad False [][][R0C1]",
            "2 disabled 0  False [][][]",
            "3 start 1 Pad False [][][C1]",
            "3 pressed 1 Pad False [][][23]",
            "3 released 1 Pad False [][][4]",
            "3 lost 0 Pad True [][][C1L1]",
            "3 returned 1 Pad False [][][R0C1]",
            "3 disabled 0  False [][][]"
        ],
        "PairedDevicesTrial": [
            "20 1 0 0 Users ready",
            "20 1 0 1 Users ready",
            "20 1 1 0 Users ready",
            "22 2 0 1 Users ready",
            "24 3 0 1 Users ready",
            "28 4 1 1 Users PASS",
            "0:0,2:1,11:1,12:1,12:2,2:2,12:1,3:1,12:1,11:1,0:0,2:1,11:1,12:1,12:1,4:1,3:0,5:0,12:1,2:1,3:0,12:0,12:0,1:0,3:0,12:0,12:0,1:0,"
        ]
    };
    let step=0,current;
    return s=>{
        function devices(keys,g){
            s.actions.setKeys(keys);
            s.actions.setGamepad(g<0?null:{buttonSouth:!!g});
        }
        function start(name){
            const n=s.nodes.find(node=>node.name===name&&!node.prefab);
            s.enable(n,true);
            current=n.scripts[0];
        }
        function match(name){
            const expected=observed[name],rows=current.summary.split('|');
            if(!current.done||current.checks!==expected.length||rows.length!==expected.length+1)
                throw Error(name+' completed '+current.checks+' rows');
            for(let i=0;i<expected.length;i++)
                if(rows[i]!==expected[i])throw Error(name+' '+i+' '+rows[i]+' expected '+expected[i]);
        }
        const i=step++;
        if(i===0){devices([],0);start('SwitchTrial')}
        if(i===1)devices([],1);
        if(i===2){match('SwitchMeasurements');devices([],0);start('RosterTrial')}
        if(i===3){match('RosterMeasurements');start('PortsTrial')}
        if(i>=4&&i<20)devices([],[1,0,-1,0][i%4]);
        if(i===20){match('PortMeasurements');start('UserTrial')}
        if(i>=20&&i<32){
            const k=(i-20)>>1;
            if(i%2===0)devices([0,1,0,1,1,1][k]?['w']:[],[0,0,1,-1,0,1][k]);
        }
        if(i>=22&&i<=32&&i%2===0){
            const k=((i-22)>>1),c=current;
            const row=[c.checks,c.stage,c.one,c.two,c.summary].join(' ');
            if(row!==observed.PairedDevicesTrial[k])throw Error('Pairing '+k+' '+row);
        }
        if(i===32){
            if(current.events!==observed.PairedDevicesTrial[6])throw Error('Device sequence '+current.events);
            devices([],0);start('ProcessorTrial');
        }
        if(i>=33&&i<=36)devices([['w','d'],['w','a'],['d'],[]][i-33],0);
        if(i>=34&&i<=37){
            const c=current,k=i-34;
            if(c.checks!==10||c.scaled!==(k<2?-5:0)||c.alias!==(k<2?-4.5:0)||c.half!==(k<2?1.5:0)||
               c.stick.x!==0||c.stick.y!==[-4,4,-4,0][k])throw Error('Processor phase '+k);
        }
        if(i===60)print('[PolySpecs] Pairing | 45 player rows, 28 pairing events, four processor vectors PASS');
    };
})();
