import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const M=polyMath(),api='UIElements.';
function board(){
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,toolkit:{graphic:{mesh:'unit'}},
        aspect:1.6,ortho:1,nodes:[{id:1,name:'Board',document:{enabled:true,layout:{width:480,height:300,
            root:{rect:[0,0,480,300],children:[{type:api+'VisualElement',name:'Card',rect:[20,40,240,80],
                background:[.1,.5,.7,1]}]}}}}]},[]);
    const card=s.map[1].document.root.children[0];
    const call=(type,member,instance,...a)=>s.call(api+type,member,instance,a);
    const value=(type,...a)=>call(type,'.ctor',null,...a);
    const get=(t,method,...args)=>s.call(t.$type,method,t,args);
    const keyword=(type,key)=>s.call(api+type,'op_Implicit',null,[key],null,api+'StyleKeyword');
    const write=(key,v)=>call('IStyle','set_'+key,card.style,v);
    const inline=key=>call('IStyle','get_'+key,card.style);
    const resolved=key=>call('IResolvedStyle','get_'+key,card.resolved);
    return {s,card,call,value,get,keyword,write,inline,resolved};
}
// Values recorded from the public UnityEngine.UIElements structs in 6000.7.1f1.
test('Translate, Scale and Rotate retain units, typed equality, object equality and Unity hashes',()=>{
    const {s,value,call,get}=board();
    const zero=t=>s.zero(api+t),none=t=>call(t,'None',null);
    const px=n=>call('Length','Pixels',null,n),pc=n=>call('Length','Percent',null,n);
    const angle=call('Angle','Turns',null,.5);
    const a=value('Translate',pc(25),px(4),-2),b=value('Scale',M.v2(3,4));
    const r=value('Rotate',value('Angle',30),M.v(2,0,0));
    const rows=[
        [zero('Translate'),'0 0 0',0],[none('Translate'),'0 0 0',0],
        [value('Translate',px(1),px(2),3),'1px 2px 3',-750780416],[a,'25% 4px -2',-1821900007],
        [call('Translate','op_Implicit',null,M.v2(3,4)),'3px 4px 0',-1530920960],
        [zero('Scale'),'(0.00, 0.00, 0.00)',0],[none('Scale'),'(1.00, 1.00, 1.00)',1197473792],
        [b,'(3.00, 4.00, 1.00)',1956642816],[value('Scale',M.v(1,2,3)),'(1.00, 2.00, 3.00)',1427111936],
        [zero('Rotate'),'0 (0.00, 0.00, 0.00)',0],[none('Rotate'),'0 (0.00, 0.00, 1.00)',220201157],
        [value('Rotate',zero('Angle')),'0 (0.00, 0.00, 1.00)',220200960],
        [value('Rotate',angle),'0.5turn (0.00, 0.00, 1.00)',1981811019],
        [r,'30deg (2.00, 0.00, 0.00)',766509056],
        [value('Rotate',M.q()),'0 (1.00, 0.00, 0.00)',880803840],
        [value('StyleScale',b),'(3.00, 4.00, 1.00)',-601882624],
        [value('StyleTranslate',a),'25% 4px -2',-1739797051],
        [value('StyleRotate',r),'30deg (2.00, 0.00, 0.00)',-638582784]
    ];
    for(const [t,display,hash] of rows){
        const c=M.copy(t);
        assert.equal(get(t,'ToString'),display);
        assert.equal(get(t,'GetHashCode'),hash,display);
        assert.equal(get(t,'Equals',{$box:true,value:c}),1);
        assert.equal(get(t,'Equals',null),0);
        assert.equal(get(t,'Equals',px(0)),0);
        assert.equal(s.call(t.$type,'op_Equality',null,[t,c]),1);
        assert.equal(s.call(t.$type,'op_Inequality',null,[t,c]),0);
    }
    const t=none('Translate'),u=none('Rotate');
    assert.equal(get(t,'Equals',zero('Translate')),0);
    assert.equal(get(none('Scale'),'Equals',value('Scale',M.v(1,1,1))),1);
    assert.equal(get(u,'Equals',value('Rotate',zero('Angle'))),0);
    get(t,'set_x',px(2));get(t,'set_y',pc(5));get(t,'set_z',4);
    assert.equal(get(t,'ToString'),'2px 5% 4');
    assert.equal(get(t,'Equals',value('Translate',px(2),pc(5),4)),0);
    get(u,'set_angle',angle);
    assert.equal(get(u,'Equals',value('Rotate',angle)),0);
    assert.equal(get(u,'Equals',value('Rotate',value('Angle',180))),0);
    assert.equal(get(value('Angle',120.25),'GetHashCode'),-822706176);
    assert.equal(get(value('Angle',0,1),'ToString'),'0grad');
    assert.equal(get(value('Angle',0),'ToString'),'0');
});

test('Style keywords hide stored typed values without overwriting them',()=>{
    const {value,call,get,keyword}=board();
    const rows=[['Translate',value('Translate',8,3,11),932184064],
        ['Scale',value('Scale',M.v(3,4,2)),-1958739968],
        ['Rotate',value('Rotate',value('Angle',45)),-1764491264]];
    for(const [kind,v,hash] of rows){
        const style='Style'+kind,wrapper=value(style,v);
        assert.equal(get(wrapper,'GetHashCode'),hash);
        for(const key of [1,4,3,2]){
            get(wrapper,'set_keyword',key);
            assert.equal(get(wrapper,'get_keyword'),key);
            assert.equal(get(wrapper,'GetHashCode'),hash^key);
            const clean=keyword(style,key);
            assert.equal(get(clean,'GetHashCode'),key);
            assert.equal(get(clean,'Equals',wrapper),0);
            if(key===2)assert.throws(()=>get(wrapper,'get_value'),/Auto|NotImplemented/);
            else{
                const def=kind==='Rotate'&&key===4?value('Rotate',value('Angle',0)):call(kind,'None',null);
                assert.equal(get(get(wrapper,'get_value'),'Equals',def),1);
            }
        }
        get(wrapper,'set_keyword',0);
        assert.equal(get(get(wrapper,'get_value'),'Equals',v),1);
        get(wrapper,'set_keyword',3);
        get(wrapper,'set_value',v);
        assert.equal(get(wrapper,'get_keyword'),0);
        assert.equal(get(get(wrapper,'get_value'),'Equals',v),1);
    }
});
test('Percent translation resolves against local size. Inline values and copied structs stay independent',()=>{
    const {s,card,call,value,get,keyword,write,inline,resolved}=board();
    for(const key of ['scale','rotate','translate'])assert.equal(inline(key).keyword,1);
    const pc=n=>call('Length','Percent',null,n);
    const pos=value('Translate',pc(25),pc(-10),4),original=value('StyleTranslate',pos);
    write('translate',original);
    write('scale',call('StyleScale','op_Implicit',null,M.v2(.75,1.5)));
    write('rotate',call('StyleRotate','op_Implicit',null,M.axisAngle(45,M.v(0,0,1))));
    s.tick(1/60);
    assert.deepEqual(resolved('translate'),M.v(60,-8,4));
    assert.equal(resolved('scale').$type,api+'Scale');
    assert.deepEqual(get(resolved('scale'),'get_value'),M.v(.75,1.5,1));
    assert.equal(resolved('rotate').$type,api+'Rotate');
    assert.ok(Math.abs(resolved('rotate').angle.value-45)<.001);
    assert.deepEqual(card.node.s,M.v(.75,1.5,1));
    const t=inline('translate');
    get(t.value,'set_x',pc(90));get(original.value,'set_x',pc(70));
    assert.equal(inline('translate').value.x.value,25);
    assert.equal(get(inline('translate'),'get_value').y.unit,1);
    write('width',value('StyleLength',320));
    s.tick(1/60);
    assert.equal(resolved('translate').x,80);
    for(const key of ['scale','rotate','translate']){
        const kind='Style'+key[0].toUpperCase()+key.slice(1);
        for(const k of [3,4,1]){
            write(key,keyword(kind,k));
            s.tick(1/60);
            assert.equal(inline(key).keyword,k);
            if(key==='rotate')assert.equal(get(resolved(key),'Equals',call('Rotate','None',null)),+(k!==4));
        }
    }
    assert.deepEqual(resolved('scale').value,M.v(1,1,1));
    assert.deepEqual(resolved('translate'),M.v(0,0,0));
    assert.equal(resolved('rotate').angle.value,0);
    assert.deepEqual(card.node.s,M.v(1,1,1));
});
