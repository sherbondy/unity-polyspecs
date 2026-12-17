// Unity Editor reference includes animator callbacks, current and next
// state times and the sampled Marker position (all rounded to thousandths).
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    const reference=[
        "first 54S1SS2 generic 5412 other 5412",
        "same False shared True",
        "Idle ",
        "Base Layer.Idle 51SS",
        "Base Layer.Run.Sprint 54S2",
        "Sprint ",
        "Run ",
        "Base Layer.Run 4S",
        "None ",
        "init  idle 0 0  0",
        "step 5E1EF5M1MG idle 100 0  200",
        "jump0 4AJ5U1UH5E4EF2E5M1MG5M4MG2M idle 170 0 transition 340",
        "jump1 5U1UH5U4UH2U5M1MG5M4MG2M idle 240 70 transition 282",
        "jump2 5X1X5U4UH2U5M1MG5M4MG2M run 140 0  280",
        "jump3 5U4UH2U5M4MG2M run 210 0  420",
        "rest0 4BK5U4UH2U5E1EF5M4MG2M5M1MG run 250 0 transition 500",
        "rest1 5U4UH2U5U1UH5M4MG2M5M1MG run 290 40 transition 294",
        "rest2 5X4X2X5U1UH5M4MG2M5M1MG idle 80 0  160",
        "rebind  idle 0 0  0",
        "next 5E1EF5M1MG idle 70 0  140",
        "play  idle 70 0  140",
        "play+1 5X1X5E4EF2E5M1MG5M4MG2M run 200 0  400",
        "play+2 5U4UH2U5M4MG2M run 300 0  600",
        "xfade0 5U4UH2U5E1EF5M4MG2M5M1MG run 370 0 transition 481",
        "xfade1 5U4UH2U5U1UH5M4MG2M5M1MG run 440 70 transition 362",
        "xfade2 5X4X2X5U1UH5M4MG2M5M1MG idle 140 0  280",
        "xfade3 5U1UH5M1MG idle 210 0  420",
        "xfade4 5U1UH5M1MG idle 280 0  560",
        "xfade5 5U1UH5M1MG idle 350 0  700",
        "other 5E1EF5M1MG idle 350 0  700"
    ];
    return s=>{
        if(done)return;
        const client=s.find('Client').scripts[0];
        if(!client.checks)return;
        const rows=client.summary.split('|');
        if(client.checks!==21||rows.length!==reference.length+1)throw Error('Animator steps '+client.checks);
        for(let i=0;i<reference.length;i++)
            if(rows[i]!==reference[i])throw Error('Animator '+i+' '+rows[i]+' expected '+reference[i]);
        print('[PolySpecs] Controller | 21 evaluations, 9 lookup and identity checks PASS');
        done=true;
    };
})();
