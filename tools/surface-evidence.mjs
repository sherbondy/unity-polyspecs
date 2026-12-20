import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

export const {verify:verifySurface,capture:captureSurface}=componentEvidence({
    name:'Surface',id:'surface',label:'replay-surface',application:'surface',probe:'RenderSurfaces',test:'ColorAttachments',count:418,checks:116,tolerance:0,localBuild:true,
    validate(expected,actual,proof){
        assert.equal(proof.unity,'6000.7.1f1');
        assert(proof.methods>=10);
        assert.deepEqual(expected.slice(0,12),[1,0,1,.375,2,-2,1,.375,1,0,0,1]);
        assert.deepEqual(expected.slice(36,45),[0,1,0,0,90,0,-1,0,1]);
        assert.deepEqual(expected.slice(45,54),Array(9).fill(1));
        assert.deepEqual(expected.slice(78,84),[1,1,0,1,0,1]);
        assert.deepEqual(expected.slice(146,150),[1,0,1,1]);
        for(let y=0;y<8;y++)for(let x=0;x<8;x++){
            const i=162+4*(8*y+x);
            const rgba=[+(x>=2&&x<6&&y>=2&&y<6),0,0,1];
            assert.deepEqual(expected.slice(i,i+4),rgba);
            assert.deepEqual(actual.slice(i,i+4),rgba,'Viewport at '+x+','+y);
        }
    }
});
