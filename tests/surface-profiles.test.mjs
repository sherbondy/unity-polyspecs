import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {verifyGraphics} from '../tools/graphics-evidence.mjs';

const root='Playground/Packages/com.polyspecs.bridge/Runtime~/';
const proof=()=>JSON.parse(readFileSync('Validation/simulator/graphicsprofile.json'));
test('Unity format columns, descriptor bit fields, matrices, camera rays and fog agree with a signed Lens',()=>{
    assert(verifyGraphics(proof())<=.00001);
    const changed=proof();
    const b=Buffer.from(changed.comparison.simulator,'base64');
    b.writeFloatLE(0,1452*4);
    changed.comparison.simulator=b.toString('base64');
    assert.throws(()=>verifyGraphics(changed));
});

test('capability checks require the entire usage mask and never advertise desktop compute or multisampling',()=>{
    const [makePixels,makeFormats]=Function(readFileSync(root+'pixelFormat.js','utf8')+'\n'+
        readFileSync(root+'graphicsFormats.js','utf8')+'\nreturn [polyPixelFormat,polyGraphicsFormats]')();
    const data={GraphicsFormat:{keys:['IsDepthFormat','IsStencilFormat','IsSRGBFormat'],8:[0,0,0],94:[1,1,0]}};
    const system=makeFormats({},{doc:{graphicsFormats:data}}).system;
    const check=mask=>system('IsFormatSupported',[8,mask],'GraphicsFormat/GraphicsFormatUsage');
    assert.equal(check(1|2|16|32),1);
    for(const flag of [4,1024,2048,4096,8192,65536])assert.equal(check(1|flag),0);
    assert.equal(system('GetCompatibleFormat',[94,16],'GraphicsFormat/GraphicsFormatUsage'),0);
    assert.equal(system('IsFormatSupported',[8,4],'GraphicsFormat/FormatUsage'),1);
    assert.equal(system('SupportsRandomWriteOnRenderTextureFormat',[0],''),0);
    assert.equal(makePixels({},{}).supports(4,false),true);
});
