import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const ui='UIElements.',type=ui+'VisualElement';
function scene(){
    const assets=[{name:'paper',type:ui+'StyleSheet',fields:{
        rules:[
            [[0,'Button']],
            [[0,'Button',':active']],
            [[0,'Button',':checked']],
            [[0,'#Card',':checked'],[1,'Button']]
        ].map((parts,index)=>({parts,index,specificity:index*10+1})),
        declarations:[{backgroundColor:[.1,.1,.1,1]},{backgroundColor:[.2,.3,.4,1]},
            {backgroundColor:[.5,.4,.3,1]},{backgroundColor:[.9,.8,.7,1]}]
    }}];
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,styleSheets:true,
        toolkit:{graphic:{mesh:'unit'}},xr:{hands:true},aspect:1.6,ortho:1,assets,
        nodes:[{id:1,name:'Desk',document:{enabled:true,layout:{width:500,height:220,
            root:{name:'Board',rect:[0,0,500,220],children:[
                {name:'Card',rect:[30,34,330,120],children:[
                    {type:ui+'Button',name:'Go',text:'Go',rect:[12,18,240,75]}
                ]}
            ]}}}}]},[]);
    const root=s.map[1].document.root,card=root.children[0],button=card.children[0];
    const act=(name,value,e=button)=>s.call(type,name,e,value==null?[]:[value]);
    const read=(state,e=button)=>act('get_has'+state+'PseudoState',null,e);
    const tick=()=>s.tick(1/60);
    const red=()=>button.node.parts[0].color.r;
    s.call(ui+'VisualElementStyleSheetSet','Add',act('get_styleSheets',null,root),[s.decode({$asset:0})]);
    tick();
    function point(held,slot=2){
        const p=s.world(button.node).p;
        s.spatial.update({slot,mode:1,x:.5,y:.5,held,strength:+held,ray:[p.x,p.y,p.z-1,0,0,1]});
        tick();
    }
    const lose=(slot=2)=>{s.spatial.update({slot,cancel:true});tick()};
    return {read,act,tick,button,card,red,point,lose};
}

test('explicit active and checked changes invalidate a previously matched selector',()=>{
    const {read,act,tick,red}=scene();
    assert.equal(red(),.1);
    act('SetActivePseudoState',true);
    assert.deepEqual([read('Active'),read('Inactive')],[1,0]);
    tick();assert.equal(red(),.2);
    act('SetCheckedPseudoState',true);
    tick();assert.equal(red(),.5);
    act('SetActivePseudoState',false);
    assert.deepEqual([read('Active'),read('Inactive'),read('Checked')],[0,1,1]);
    tick();assert.equal(red(),.5);
    act('SetCheckedPseudoState',false);
    tick();assert.equal(red(),.1);
});

test('changing a parent pseudo-state restyles descendants without changing their own state',()=>{
    const {read,act,tick,card,red}=scene();
    act('SetCheckedPseudoState',true,card);
    tick();assert.equal(red(),.9);
    assert.deepEqual([read('Checked',card),read('Checked')],[1,0]);
    act('SetCheckedPseudoState',false,card);
    tick();assert.equal(red(),.1);
});

test('the next hand press and release take ownership after SetActivePseudoState',()=>{
    const {read,act,tick,point,lose,red}=scene();
    act('SetActivePseudoState',false);tick();
    point(false);point(true);
    assert.deepEqual([read('Hover'),read('Active')],[1,1]);
    assert.equal(red(),.2);
    act('SetActivePseudoState',false);tick();
    assert.equal(read('Active'),0);
    point(true);assert.equal(read('Active'),0);
    point(false);point(true);assert.equal(read('Active'),1);
    act('SetActivePseudoState',true);tick();
    lose();assert.deepEqual([read('Hover'),read('Active')],[0,0]);
    assert.equal(red(),.1);
});

test('a second hand can keep a shared button active across tracking loss',()=>{
    const {point,read,lose,card}=scene();
    point(false,1);point(true,1);point(false);point(true);
    assert.equal(read('Active'),1);
    lose(1);assert.equal(read('Active'),1);
    lose();assert.deepEqual([read('Active'),read('Hover',card)],[0,0]);
});
