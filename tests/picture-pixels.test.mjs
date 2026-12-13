import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {inflateSync} from 'node:zlib';
import {setImmediate} from 'node:timers/promises';

// Independent of CoreGraphics, so Linux CI can recompute the mobile URP ↔
// Simulator numbers from the reviewed images. Accept only these fixtures'
// 768 × 576 RGBA8, non-interlaced format. The published SHA-256 covers
// the whole file including metadata and checksums.
const width=768,height=576,stride=width*4;
function paeth(a,b,c){
    const x=Math.abs(b-c),y=Math.abs(a-c),z=Math.abs(a+b-2*c);
    return x<=y&&x<=z?a:y<=z?b:c;
}
function pixels(path,digest){
    const file=readFileSync(path);
    assert.equal(createHash('sha256').update(file).digest('hex'),digest,path);
    assert.equal(file.readUInt32BE(0),0x89504e47);
    assert.equal(file.readUInt32BE(16),width);
    assert.equal(file.readUInt32BE(20),height);
    assert.deepEqual([...file.subarray(24,29)],[8,6,0,0,0]);
    const chunks=[];
    for(let p=8;p<file.length;){
        const length=file.readUInt32BE(p);
        if(file.toString('ascii',p+4,p+8)==='IDAT')chunks.push(file.subarray(p+8,p+8+length));
        p+=length+12;
        assert(p<=file.length);
    }
    const count=(stride+1)*height,raw=inflateSync(Buffer.concat(chunks),{maxOutputLength:count});
    assert.equal(raw.length,count);
    // Reuse the inflate buffer. After the filter byte at each row,
    // all unfiltered writes trail the unread scanline by at least one byte.
    const out=raw.subarray(0,stride*height);
    let j=0;
    for(let y=0;y<height;y++){
        const filter=raw[j++];
        assert(filter<=4);
        for(let i=y*stride,end=i+stride;i<end;i++){
            const a=i%stride<4?0:out[i-4],b=y?out[i-stride]:0,c=!y||i%stride<4?0:out[i-stride-4];
            out[i]=raw[j++]+(filter===0?0:filter===1?a:filter===2?b:filter===3?(a+b)>>1:paeth(a,b,c));
        }
    }
    for(let i=0;i<out.length;i+=4){
        const alpha=out[i+3]/255;
        if(alpha<1)for(let k=0;k<3;k++)out[i+k]=Math.round(out[i+k]*alpha);
    }
    return out;
}
function visible(img,i){
    return Math.abs(img[i]-img[0])>2||Math.abs(img[i+1]-img[1])>2||Math.abs(img[i+2]-img[2])>2;
}
function extent(img,start,end){
    let min=width,max=0,count=0;
    for(let y=336;y<height;y++)for(let x=start;x<end;x++){
        if(!visible(img,y*stride+x*4))continue;
        count++;
        min=Math.min(min,x);max=Math.max(max,x);
    }
    return [min,max,count];
}
function region(a,b,left,right,bottom){
    const bins=new Uint32Array(256);
    let count=0,total=0,missing=0,peak=0;
    for(let y=0;y<bottom;y++)for(let x=left;x<right;x++){
        const i=y*stride+x*4,one=visible(a,i),two=visible(b,i);
        if(!one&&!two)continue;
        if(one!==two)missing++;
        count++;
        for(let k=i;k<i+3;k++){
            const d=Math.abs(a[k]-b[k]);
            total+=d;peak=Math.max(peak,d);bins[d]++;
        }
    }
    let p99=0,n=0;
    if(count)while((n+=bins[p99])<=Math.floor(count*3*.99))p99++;
    return {pixels:count,coverageDisagreements:missing,max:peak,p99,meanAbsoluteChannelError:total/(count*3||1)};
}
const report=name=>JSON.parse(readFileSync('Validation/'+name+'.json','utf8'));
for(const dir of ['pictures','canvas-masks'])for(const layered of [false,true]){
    const key=dir+(layered?'-layers':''),mask=dir==='canvas-masks';
    test(key+' matches every recorded foreground RGB measurement and the signed build passed',async()=>{
        const proof=report('simulator/'+key),data=report(key);
        assert.equal(proof.label,key);
        assert.equal(proof.signatureVerified,true);
        assert.equal(proof.errors,0);
        assert(proof.checkpoints.some(x=>x.endsWith(' PASS')));
        assert.equal(data.linearTransparency,layered);
        assert.deepEqual(data.charts.map(c=>c.name),mask?['nested','visible','moved']:['sweep','slice','tint']);
        let foreground=0;
        for(const c of data.charts){
            // Let the test worker flush progress and reclaim each image pair.
            await setImmediate();
            const file='Validation/Fixtures/'+dir+'/'+c.name;
            const a=pixels(file+'-unity.png',c.unitySha256),b=pixels(file+(layered?'-layer.png':'-simulator.png'),c.simulatorSha256);
            const columns=mask?['West','Middle','East']:['Border','Profile','Raw card'];
            const edges=[0,268,523,width];
            for(const [i,name] of columns.entries()){
                const result=region(a,b,edges[i],edges[i+1],mask?336:height);
                if(name==='Middle'&&c.name==='moved'){
                    assert.equal(result.pixels,0);continue;
                }
                const expected=c.regions.find(r=>r.name===name);
                assert.deepEqual({name,...result},expected,c.name+'/'+name);
                assert.equal(result.coverageDisagreements,0);
                if(layered)assert(result.max<=(mask?0:9));
                foreground+=result.pixels;
            }
            if(mask)for(const [i,label] of c.labels.entries()){
                const left=i*384,right=left+384;
                assert.deepEqual(extent(a,left,right),label.unity);
                assert.deepEqual(extent(b,left,right),label.simulator);
                if(c.name!=='visible'){
                    assert(Math.abs(label.unity[0]-label.simulator[0])<=4);
                    assert.equal(label.unity[1],label.simulator[1]);
                }
            }
        }
        assert.equal(foreground,mask?166828:94578);
    });
}
