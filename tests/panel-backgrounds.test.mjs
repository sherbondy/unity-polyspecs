import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const api='UIElements.';
function view(raw={}){
    const root={rect:[0,0,100,60],graphic:{mesh:'unit',texture:'art'},imageSize:[32,16],...raw};
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],aspect:1.5,ortho:1,
        ui:true,panelBackgrounds:true,clip:true,toolkit:{graphic:{mesh:'unit'},styleVersion:67},
        nodes:[{id:1,name:'Panel',document:{enabled:true,layout:{width:360,height:240,root:{rect:[0,0,360,240],children:[root]}}}}]},[],{});
    const e=s.map[1].document.root.children[0];
    const set=(k,v)=>s.call(api+'IStyle','set_'+k,e.style,[v]);
    const inline=k=>s.call(api+'IStyle','get_'+k,e.style,[]);
    const get=k=>s.call(api+'IResolvedStyle','get_'+k,e.resolved,[]);
    const tick=()=>{s.tick(1/60);return e.node.parts[0].picture};
    return {s,e,get,inline,set,tick};
}
const pct=value=>({value,unit:1}),px=value=>({value,unit:0});
const size=(x,y)=>({m_Keyword:0,m_Value:{m_SizeType:0,m_X:x,m_Y:y}});
const rule=(x,y)=>({m_Keyword:0,m_Value:{x,y}});
const anchor=(keyword,offset)=>({m_Keyword:0,m_Value:{keyword,offset}});
const clear={m_Keyword:1};
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-5,x+' != '+y);
function picture(data){
    assert.equal(data.stride,8);
    const {vertices,indices}=data;
    assert.equal(vertices.length%8,0);
    assert.equal(indices.length%3,0);
    assert(vertices.every(Number.isFinite));
    const points=Array.from({length:vertices.length/8},(_,i)=>Array.from(vertices.slice(i*8,(i+1)*8)));
    let area=0;
    for(let i=0;i<indices.length;i+=3){
        const [a,b,c]=indices.slice(i,i+3).map(x=>points[x]);
        const twice=(a[0]-b[0])*(c[1]-b[1])-(a[1]-b[1])*(c[0]-b[0]);
        assert(twice>0,'flipped face');
        area+=twice*.5;
    }
    for(const [x,y,,,,,u,v] of points){
        assert(x>=-50.00001&&x<=50.00001&&y>=-30.00001&&y<=30.00001);
        assert(u>=-1e-5&&u<=1.00001&&v>=-1e-5&&v<=1.00001);
    }
    const bounds=i=>[Math.min(...points.map(p=>p[i])),Math.max(...points.map(p=>p[i]))];
    return {points,area,bounds};
}

test('Background anchors retain percentage units across a live resize and clear back to the stylesheet',()=>{
    const {tick,set,get,inline}=view({backgroundSize:[2,0,0]});
    let data=picture(tick());
    near(data.area,5000);
    assert.deepEqual(data.bounds(1),[-25,25]);
    assert.equal(inline('backgroundSize').m_Keyword,1);
    assert.equal(get('backgroundSize').m_SizeType,2);
    const payload=size(pct(25),px(20));
    set('backgroundSize',payload);
    set('backgroundPositionX',anchor(4,px(5)));
    set('backgroundPositionY',anchor(2,pct(10)));
    data=picture(tick());
    near(data.area,500);
    assert.deepEqual(data.bounds(0),[20,45]);
    assert.deepEqual(data.bounds(1),[-26,-6]);
    assert.equal(get('backgroundPositionX').offset.value,5);
    assert.equal(get('backgroundPositionY').offset.unit,1);
    assert.equal(inline('backgroundSize').m_Value.m_X.unit,1);
    const x=get('backgroundPositionX');
    x.offset.value=81;
    assert.equal(get('backgroundPositionX').offset.value,5);
    set('width',{$style:true,value:px(80)});
    const resized=tick();
    assert.deepEqual(picture(resized).bounds(0),[15,35]);
    set('width',{$style:true,value:px(100)});
    set('backgroundSize',clear);
    set('backgroundPositionX',clear);
    set('backgroundPositionY',clear);
    near(picture(tick()).area,5000);
    assert.equal(get('backgroundSize').m_SizeType,2);
});

test('Cover crops pixels, automatic dimensions preserve source aspect and a reset removes the generated mesh',()=>{
    const {tick,set,get}=view();
    tick();
    set('backgroundSize',{m_Keyword:0,m_Value:{m_SizeType:1,m_X:px(0),m_Y:px(0)}});
    const cover=picture(tick());
    near(cover.area,6000);
    near(cover.bounds(6)[0],10/120);near(cover.bounds(6)[1],110/120);
    set('backgroundSize',size(px(30),{value:0,unit:2}));
    const auto=picture(tick());
    near(auto.area,450);
    assert.deepEqual(auto.bounds(1),[-7.5,7.5]);
    assert.deepEqual(auto.bounds(6),[0,1]);
    set('backgroundSize',clear);
    assert.equal(tick(),null);
    assert.equal(get('backgroundSize').m_X.unit,1);
    assert.equal(get('backgroundSize').m_X.value,100);
});

test('NoRepeat, Space, Round and Repeat retain the intended gutters and crop outside tiles',()=>{
    const {set,get,tick}=view();
    set('backgroundSize',size(px(32),px(16)));
    for(let x=0;x<4;x++)for(let y=0;y<4;y++){
        set('backgroundRepeat',rule(x,y));
        const data=picture(tick());
        near(data.area,[32,96,100,100][x]*[16,48,60,60][y]);
        assert.equal(get('backgroundRepeat').x,x);
        assert.equal(get('backgroundRepeat').y,y);
        if(x===2&&y===2)assert.equal(data.points.length,3*4*4);
        if(x===3&&y===3){
            assert.equal(data.points.length,5*5*4);
            near(data.points[0][6],30/32);
            near(data.points[0][7],6/16);
        }
    }
});

test('Tiled nine-slices preserve full corners and crop the final tile in each strip',()=>{
    const {tick}=view({unitySliceType:1,unitySliceTop:2,unitySliceBottom:2,unitySliceLeft:4,unitySliceRight:4});
    const data=picture(tick());
    near(data.area,6000);
    assert.equal(data.points.length,(2+Math.ceil(92/24))*(2+Math.ceil(56/12))*4);
    assert.deepEqual(data.points[0].slice(6),[0,1]);
    assert.deepEqual(data.points[2].slice(6),[.125,.875]);
    const end=data.points.find(p=>p[0]===46&&p[1]===30&&p[6]<.875);
    near(end[6],24/32);
});

test('Repeated backgrounds respect rounded clips and preserve the original border on a reset',()=>{
    const {set,tick}=view({borderTopLeftRadius:20,borderBottomRightRadius:20,borderTopWidth:1});
    const base=picture(tick());
    assert(base.area<6000&&base.area>5600);
    set('backgroundSize',size(px(10),px(15)));
    set('backgroundRepeat',rule(3,3));
    const pattern=picture(tick());
    near(pattern.area,base.area);
    assert(pattern.points.length>base.points.length);
    set('backgroundSize',clear);set('backgroundRepeat',clear);
    assert.equal(picture(tick()).points.length,base.points.length);
});
