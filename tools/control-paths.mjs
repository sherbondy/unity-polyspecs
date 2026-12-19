import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

// Decode the ordered Play Mode reference as well as the signed Simulator
// trace. Null and empty labels are deliberately distinct.
export const {verify:verifyControlPaths,capture:captureControlPaths}=componentEvidence({
    name:'ControlPaths',id:'controlpaths',test:'SampleControls',count:7957,checks:165,tolerance:0,
    localBuild:true,clientDir:'BridgeChecks/Runtime',testsDir:'BridgeChecks/PlayMode',
    validate(reference,actual){
        for(const data of [reference,actual]){
            let i=0;
            function integer(min=0,max=65535){
                const n=data[i++];assert(Number.isInteger(n)&&n>=min&&n<=max);return n;
            }
            function label(){
                const n=integer(-1,200);
                if(n<0)return null;
                const codes=[];
                for(let j=0;j<n;j++)codes.push(integer(1));
                return String.fromCharCode(...codes);
            }
            function labels(count){
                const values=[];
                for(let j=0;j<count;j++)values.push(label());
                return values;
            }
            const flag=()=>integer(0,1);
            assert.equal(integer(),33);assert.equal(integer(),302);
            const controls=new Map();
            for(let j=0;j<40;j++){
                const [name,path,layout,displayName,short,variants]=labels(6);
                assert(path.endsWith('/'+name)&&layout&&displayName&&!controls.has(path));
                const noisy=flag(),synthetic=flag(),bytes=integer(1),children=integer();
                const aliases=labels(integer()),usages=labels(integer());
                controls.set(path,{layout,displayName,short,variants,noisy,synthetic,bytes,children,aliases,usages});
            }
            assert.deepEqual(controls.get('/Gamepad/buttonSouth').aliases,['a','cross']);
            assert.equal(controls.get('/Touchscreen/touch1/position/x').layout,'Axis');
            assert.equal(label(),'Trigger');
            assert.deepEqual([integer(),integer()],[4,16]);
            const cases=[];
            for(let j=0;j<23;j++){
                const first=label(),child=label(),match=flag(),prefix=flag();
                const device=label(),layout=label(),usages=labels(integer(-1,12));
                const titles=labels(7);
                // Verify the component boundaries before reading matches.
                const depth=[2,1,2,2,2,2,2,2,2,3,3,3,2,2,1,2,3,2,2,4,3,3,2][j];
                for(let k=0;k<depth;k++){
                    labels(3);flag();
                    const hasUsage=(j===0&&k===0)||((j===5||j===22)&&k===1);
                    if(hasUsage)label();
                    assert.equal(integer(),+hasUsage);
                }
                const matches=labels(integer(0,40));
                assert.equal(first,matches[0]??null);
                cases.push({first,child,match,prefix,device,layout,usages,titles,matches});
                if(!j)assert.equal(integer(),4); // usage-change notifications
            }
            assert.deepEqual(labels(3),['a','Gamepad',null]);
            assert.deepEqual(labels(4),['South','West','North','East'].map(side=>'/Gamepad/button'+side));
            assert.deepEqual(labels(3),['A','Gamepad','buttonSouth']);
            assert.equal(i,data.length);
            assert.equal(cases[7].first,'/Gamepad/buttonSouth');
            assert.equal(cases[21].matches.length,10);
            assert.equal(cases[19].first,'/Touchscreen/touch1/position/x');
        }
    }
});
