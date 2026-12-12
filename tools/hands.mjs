// Deterministic XR Hands skeleton for the input contract and Play Mode harness.
export function hand(slot,x,y,z,held=false,{ray=[0,0,0,0,0,1],curl=0,mask=67108863}={}){
    const joints=[];
    for(let i=0;i<26;i++)joints.push(x,y,z-.11,0,0,0,1);
    for(let f=0;f<5;f++){
        for(let i=0;i<4;i++){
            const off=7*(f*5+i+2);
            const bent=!!(curl&(1<<f))&&i>=2;
            joints[off+1]=y+(bent?.02:0);
            joints[off+2]=z+.02*(bent?-i:i-3);
        }
    }
    return {slot,x:.5,y:.5,id:0,held,mode:1,ray,point:[x,y,z],rotation:[0,0,0,1],strength:+held,joints,mask,estimated:2};
}
