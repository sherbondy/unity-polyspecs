import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath,polyPicture} from '../tools/runtime.mjs';

const demo='../Validation/Fixtures/pictures';
const {samples,hits}=JSON.parse(readFileSync('Validation/Fixtures/pictures/reference.json','utf8'));
const {v,sub}=polyMath();

test('The compiled picture probe uses the same texture objects and SpriteState value semantics as Unity',()=>{
    const a=play(demo),s=a.state;
    a.tick(48);
    assert.deepEqual(a.logs,[]);
    assert.deepEqual(a.messages,[['pictures.result','23']]);
    const panel=s.find('Profile'),border=s.find('Border'),raw=s.find('Raw card');
    assert.equal(panel.ui.fill,.6);
    assert.equal(panel.ui.shape,3);
    assert(panel.parts[0].picture.indices.length>=9);
    assert.equal(border.ui.shape,2);
    assert(border.parts[0].picture.indices.length>54);
    assert.deepEqual(Array.from(raw.rect),[-16,-4,32,8]);
    assert.deepEqual(Array.from(raw.parts[0].uv),[.5,.25,.3,.6]);
    const cached=panel.parts[0].picture;
    a.tick(12);
    assert.equal(panel.parts[0].picture,cached);
});

// Compare integral area, centroid and UV moments as well as independent
// coverage probes. Equal triangle counts alone would miss flipped textures.
function measure(data){
    const v=data.vertices,ix=data.indices,m=[0,0,0,0,0];
    assert(v.every(Number.isFinite));
    assert(ix.every(i=>i>=0&&i<v.length/8));
    for(let f=0;f<ix.length;f+=3){
        const a=8*ix[f],b=8*ix[f+1],c=8*ix[f+2];
        const mass=((v[c]-v[a])*(v[b+1]-v[a+1])-(v[b]-v[a])*(v[c+1]-v[a+1]))*.5;
        assert(mass>=-1e-7,'front winding');
        m[0]+=mass;
        [0,1,6,7].forEach((k,j)=>m[j+1]+=mass*(v[a+k]+v[b+k]+v[c+k])/3);
    }
    return m;
}

function sampleAt(data,X,Y){
    const v=data.vertices,ix=data.indices;
    for(let f=0;f<ix.length;f+=3){
        const a=8*ix[f],b=8*ix[f+1],c=8*ix[f+2];
        const ax=v[b]-v[a],ay=v[b+1]-v[a+1],bx=v[c]-v[a],by=v[c+1]-v[a+1];
        const x=X-v[a],y=Y-v[a+1],det=ax*by-ay*bx;
        if(Math.abs(det)<1e-6)continue;
        const s=(x*by-y*bx)/det,t=(ax*y-ay*x)/det;
        if(s>=-1e-6&&t>=-1e-6&&s+t<=1+1e-6){
            const [u,w]=[6,7].map(k=>Math.round((v[a+k]*(1-s-t)+v[b+k]*s+v[c+k]*t)*4095));
            return u+4096*w;
        }
    }
    return -1;
}
test('1,071 Unity Image meshes agree on area and all 37,485 coverage and atlas lookups',()=>{
    const a=play(demo),{badge,trim}=a.script('PictureProbe');
    let covered=0,worst=0;
    assert.equal(samples.length,1071);
    for(const row of samples){
        const {rect,style,size,method,origin,cw,amount,center,area}=row;
        const sprite=style===1||style===2?trim:badge;
        const u={shape:style,fillMethod:method,fillOrigin:origin,clockwise:cw,fill:amount,fillCenter:center,
            pivot:{x:.35,y:.7},aspect:size===1,multiplier:size?1.4:1};
        const g=polyPicture(u,rect,sprite),m=measure(g);
        worst=Math.max(worst,...m.map((val,i)=>Math.abs(val-area[i])/(1+Math.abs(area[i]))));
        for(let id=0;id<35;id++){
            const x=rect[0]+rect[2]*(id%7+.37)/7,y=rect[1]+rect[3]*(Math.floor(id/7)+.43)/5;
            const expected=row.coverage[id];
            assert.equal(sampleAt(g,x,y),expected,[style,size,method,origin,cw,amount,id].join('/'));
            if(expected>=0)covered++;
        }
    }
    assert(worst<.00001,worst);
    assert.equal(covered,13468);
});

test('7,904 transparent sprite queries replay through ray and near hit tests against the Unity alpha sampler',()=>{
    const a=play(demo),s=a.state,n=s.find('Profile'),c=n.components['UI.Image'];
    const {badge,trim}=a.script('PictureProbe');
    const set=(property,value)=>s.call('UI.Image','set_'+property,c,[value]);
    let total=0,opaque=0;
    for(const {style,aspect,threshold,bits} of hits){
        set('sprite',style===1||style===2?trim:badge);
        set('type',style);set('preserveAspect',aspect);set('alphaHitTestMinimumThreshold',threshold);
        s.ui.refresh();
        const r=n.rect;
        for(let y=0;y<13;y++)for(let x=0;x<19;x++){
            const local=v(r[0]+r[2]*(x+.31)/19,r[1]+r[3]*(y+.47)/13);
            const p=s.project(n,local),want=bits[y*19+x]==='1';
            const ray={origin:sub(p,v(0,0,1)),direction:v(0,0,1)};
            const label=[style,aspect,threshold,x,y].join('/');
            assert.equal(s.ui.hit(ray,null,2,-1)?.n===n,want,'ray '+label);
            assert.equal(s.ui.hit(null,p,.01,-1)?.n===n,want,'tip '+label);
            total++;opaque+=+want;
        }
    }
    assert.equal(total,7904);
    assert(opaque>2000&&opaque<6500);
});

test('Clones use the current image, dimensions and UVs, with a private mesh and no transient hover override',()=>{
    const a=play(demo),s=a.state;
    a.tick(48);
    const panel=s.find('Profile'),raw=s.find('Raw card'),{badge,trim}=a.script('PictureProbe');
    const clone=n=>s.duplicate(n,[s.map[n.parent].components.Transform,false]);
    const call=(n,key,...args)=>s.call(n.kind,key,n.components[n.kind],args);
    call(panel,'set_sprite',badge);
    call(panel,'set_overrideSprite',trim);
    call(panel,'set_alphaHitTestMinimumThreshold',.8);
    const copy=clone(panel),card=clone(raw);
    s.ui.refresh();
    assert.equal(call(copy,'get_sprite'),badge);
    assert.equal(call(copy,'get_overrideSprite'),badge);
    assert.equal(call(copy,'get_alphaHitTestMinimumThreshold'),0);
    assert.equal(call(copy,'get_fillAmount'),.6);
    assert.notEqual(copy.parts[0].picture,panel.parts[0].picture);
    assert.deepEqual(Array.from(card.rect),[-16,-4,32,8]);
    assert.deepEqual(Array.from(card.parts[0].uv),[.5,.25,.3,.6]);
    call(copy,'set_fillAmount',0);
    call(card,'set_uvRect',{x:0,y:0,width:1,height:1});
    s.ui.refresh();
    assert.equal(copy.parts[0].picture.indices.length,0);
    assert(panel.parts[0].picture.indices.length>0);
    assert.deepEqual(Array.from(raw.parts[0].uv),[.5,.25,.3,.6]);
});

test('Degenerate fills and extreme tiled dimensions are bounded, including hollow centers',()=>{
    const {trim}=play(demo).script('PictureProbe');
    const rect=[-10,-10,200000,900000];
    for(const fillCenter of [true,false]){
        const mesh=polyPicture({shape:2,multiplier:9,fillCenter},rect,trim);
        assert(mesh.vertices.length>64&&mesh.vertices.length<=65000*8);
        assert(mesh.vertices.every(Number.isFinite));
        assert(mesh.indices.every(i=>i<mesh.vertices.length/8));
    }
    for(const fill of [0,.0009,-1]){
        assert.equal(polyPicture({shape:3,fill},rect,trim).vertices.length,0);
    }
});

test('Truncated or oversized alpha planes fail before input can read outside the sprite',()=>{
    for(const bytes of [[1],[0,8],[3,80],[5,80]]){
        const a=play(demo),s=a.state,n=s.find('Profile');
        const {badge}=a.script('PictureProbe'),info=s.doc.textureInfo[badge.texture];
        n.ui.sprite=badge.index;n.ui.overrideSprite=null;n.ui.alphaThreshold=.3;
        Object.assign(info,{sourceWidth:2,sourceHeight:2,alpha:Buffer.from(bytes).toString('base64'),packedAlpha:true});
        assert.throws(()=>s.ui.pictures.hit(n,0,0),/alpha mask/);
    }
});
