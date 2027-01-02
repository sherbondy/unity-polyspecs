import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {attachmentData,attachments,heatData,heatmap} from '../docs/pass-outputs.mjs';

const read=path=>JSON.parse(readFileSync('Validation/'+path+'.json','utf8'));

test('The three color attachments separate channels and retain the moving stripe on both players',()=>{
    const record=read('simulator/trichrome');
    const frames=attachmentData(record);
    assert.equal(frames.length,4);
    for(const [i,[desktop,lens]] of frames.entries()){
        assert.deepEqual(desktop,lens);
        assert.notEqual(desktop,lens);
        for(const [k,channel] of ['#ff0000','#00ff00','#0000ff'].entries()){
            const black=j=>k===i||(j>=4*(i+1)&&j<4*(i+1)+3);
            assert.deepEqual(desktop[k],Array.from({length:24},(_,j)=>black(j)?'#000000':channel));
        }
    }
    const html=attachments(record);
    assert.equal((html.match(/class="pass-bands"/g)||[]).length,24);
    assert.match(html,/Stripe at samples 17–19/);
});

test('The heatmap flips bottom-left readback coordinates into SVG space at each texture size',()=>{
    const record=read('observations/furnace');
    const steps=heatData(record);
    assert.deepEqual(steps.map(s=>[s.width,s.height]),[[128,80],[160,88],[192,96],[224,104]]);
    const html=heatmap(record);
    const grids=[...html.matchAll(/<svg [^>]+>(.*?)<\/svg>/gs)].map(m=>m[1]);
    assert.equal(grids.length,8);
    let count=0;
    for(const [i,{width,height,sides,changed}] of steps.entries()){
        const [desktop,lens]=sides;
        for(const [k,frame] of sides.entries()){
            const grid=grids[2*i+k];
            assert.equal(frame.length,96);
            for(const [j,color] of frame.entries()){
                const x=10*(j%12),y=70-10*Math.floor(j/12);
                const hex=color[0].toString(16).padStart(2,'0').repeat(3);
                assert(grid.includes(`<rect x="${x}" y="${y}" width="9" height="9" fill="#${hex}"/>`));
                const mark=`<rect x="${x+0.9}" y="${y+0.9}" width="7.2"`;
                assert.equal(grid.includes(mark),desktop[j][0]!==lens[j][0]);
            }
        }
        for(const {j,x,y,unity,lens:value} of changed){
            assert.equal(x,Math.floor(((j%12)+.5)*width/12));
            assert.equal(y,Math.floor((Math.floor(j/12)+.5)*height/8));
            assert.equal(Math.abs(value-unity),1);
            assert(html.includes(`(${x}, ${y})</small> ${unity} → ${value}`));
            count++;
        }
    }
    assert.equal(count*4,record.furnace.summary.reduce((n,r)=>n+r.missed,0));
    assert.equal(count,13);
});

test('The documentation rejects unsigned results and altered player or Lens recordings',()=>{
    for(const [path,key,render] of [['simulator/trichrome','trichrome',attachments],
        ['observations/furnace','furnace',heatmap]]){
        const record=read(path);
        assert.throws(()=>render({...record,signatureVerified:false}));
        assert.throws(()=>render({...record,warningCount:1}));
        for(const side of ['desktop','lens']){
            const changed=structuredClone(record);
            const bytes=Buffer.from(changed[key][side],'base64');
            bytes.writeFloatLE(-1,bytes.length-4);
            changed[key][side]=bytes.toString('base64');
            assert.throws(()=>render(changed));
        }
    }
});
