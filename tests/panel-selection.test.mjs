import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const api='UIElements.',selection=api+'ITextSelection',text=api+'TextElement',field=api+'TextInputBaseField\x601';
function setup(advanced=false){
    const sessions=[];
    const categories=[[0,14],[32,11],[33,24],[48,8],[58,24],[65,0],[91,24],[97,1],[123,24],[192,1],[0x300,5],[0x370,1],[0x2000,11],[0x3000,4],[0x1f000,28]].map(([start,type])=>start*32+type);
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,editFields:true,keyboard:true,panelSelection:true,styleSheets:advanced,
        toolkit:{graphic:{mesh:'unit'}},categories,nodes:[{id:1,name:'Page',document:{enabled:true,layout:{width:360,height:240,
            root:{unityTextGenerator:advanced?1:0,rect:[0,0,360,240],children:[
                {type:api+'TextField',name:'Title',rect:[5,5,320,40],value:'First. Go  now!\nLast',entry:{}},
                {type:api+'Label',name:'Body',rect:[5,66,300,65],text:'Red <b>oak</b>\\nHill'},
            ]}}}}]},[],{keyboard:options=>{
                const driver={options,keyboard:{$type:'TouchScreenKeyboard'},closed:false,changes:[],
                    close(){this.closed=true},update(...args){this.changes.push(args)}};
                sessions.push(driver);
                return driver;
            }});
    const [input,caption]=s.map[1].document.panel.root.children;
    const method=(type,x)=>(name,...args)=>s.call(type,name,x,args);
    const edit=method(field,input),label=method(text,caption);
    const move=method(selection,edit('get_textSelection'));
    const mark=method(selection,label('get_selection'));
    const tick=()=>s.tick(1/60);
    return {s,input,caption,method,edit,label,mark,move,tick,sessions};
}

test('Word movement visits separators, spaces and hard paragraph boundaries',()=>{
    const {move,tick}=setup();
    tick();
    const step=(name,n)=>{
        move(name);
        assert.equal(move('get_cursorIndex'),n,name);
        assert.equal(move('get_selectIndex'),n,name);
        assert.equal(move('HasSelection'),0);
    };
    move('SelectRange',0,0);
    step('MoveWordForward',5);
    step('MoveToStartOfNextWord',7);
    step('MoveToStartOfNextWord',11);
    step('MoveToEndOfPreviousWord',7);
    step('MoveWordBackward',0);
    move('SelectRange',8,3);
    step('MoveForward',8);
    step('MoveToParagraphEnd',15);
    step('MoveForward',16);
    step('MoveToParagraphStart',16);
    step('MoveBackward',15);
    step('MoveToParagraphStart',0);
    move('SelectRange',11,13);
    step('MoveToEndOfPreviousWord',11);
    move('SelectRange',7,0);
    step('MoveToStartOfNextWord',7);
});

test('Keyboard selection uses UTF-16 offsets while the standard generator counts characters',()=>{
    const {method,input,move,tick,sessions}=setup();
    tick();
    method(api+'TextField',input)('set_value','a🚀b');
    method(api+'Focusable',input)('Focus');
    tick();
    move('SelectRange',1,1);
    move('MoveForward');
    assert.equal(move('get_cursorIndex'),2);
    assert.deepEqual(sessions[0].changes.at(-1),['a🚀b',3,3]);
    move('SelectAll');
    assert.equal(move('get_selectIndex'),3);
    assert.equal(input.node.control.anchor,4);
    move('SelectNone');
    assert.equal(move('get_cursorIndex'),0);
});

test('Selectable labels keep ranges while interaction is disabled and can show a separate caption',()=>{
    const {caption,label,method,mark,tick}=setup();
    const loose=method(api+'Label',null)('.ctor','Detached');
    assert.throws(()=>method(text,loose)('get_parsedText'),e=>e.$type==='System.InvalidOperationException');
    tick();
    assert.throws(()=>label('get_parsedText'),e=>e.$type==='System.NotImplementedException');
    assert.equal(mark('get_cursorIndex'),-1);
    mark('set_isSelectable',1);
    label('set_parseEscapeSequences',1);
    tick();
    assert.equal(caption.node.label.text,'Red <b>oak</b>\nHill');
    mark('SelectAll');
    assert.equal(mark('get_selectIndex'),12);
    mark('set_isSelectable',0);
    assert.equal(mark('HasSelection'),0);
    assert.equal(mark('get_selectIndex'),-1);
    mark('set_isSelectable',1);
    assert.equal(mark('get_selectIndex'),12);
    method(api+'ITextElementExperimentalFeatures',caption)('SetRenderedText','Oak');
    label('MarkDirtyText');tick();
    assert.equal(caption.node.label.text,'Oak');
    assert.equal(label('get_text'),'Red <b>oak</b>\\nHill');
    label('set_enableRichText',0);
    label('set_text','<b>Elm</b>');
    tick();mark('SelectAll');
    assert.equal(mark('get_selectIndex'),10);
    assert.equal(caption.node.ui.plain,true);
    assert.equal(caption.node.label.text,'<b>Elm</b>');
});

test('Hiding the keyboard keeps the field focused without opening the OS input panel',()=>{
    const {method,input,edit,tick,sessions,move}=setup();
    tick();
    const opts=method(api+'ITextEdition',edit('get_textEdition'));
    opts('set_hideSoftKeyboard',1);
    edit('set_doubleClickSelectsWord',0);
    assert.equal(move('get_doubleClickSelectsWord'),0);
    assert.equal(edit('get_hideSoftKeyboard'),1);
    method(api+'Focusable',input)('Focus');tick();
    assert.equal(sessions.length,0);
    assert.equal(edit('get_touchScreenKeyboard'),null);
    edit('set_hideSoftKeyboard',0);tick();
    assert.equal(sessions.length,1);
    const keyboard=opts('get_touchScreenKeyboard');
    assert.equal(keyboard,edit('get_touchScreenKeyboard'));
    assert.equal(keyboard.driver,sessions[0]);
    opts('set_hideSoftKeyboard',1);tick();
    assert(sessions[0].closed);
    assert.equal(opts('get_touchScreenKeyboard'),null);
});

test('Dynamic Advanced selections use the logical buffer and inherit the panel generator',()=>{
    const {move,edit,label,mark,method,caption,tick}=setup(true);
    tick();
    mark('set_isSelectable',1);
    label('set_parseEscapeSequences',1);
    method(api+'ITextElementExperimentalFeatures',caption)('SetRenderedText','Oak');
    tick();
    assert.equal(label('get_parsedText'),'Red oak\nHill');
    mark('SelectAll');
    assert.equal(mark('get_selectIndex'),label('get_text').length);
    assert.equal(caption.node.label.text,'Red <b>oak</b>\nHill');
    edit('SetValueWithoutNotify','I 🚀 go e\u0301');
    tick();
    move('SelectRange',3,3);
    assert.equal(move('get_cursorIndex'),3);
    move('MoveForward');assert.equal(move('get_cursorIndex'),4);
    move('MoveBackward');assert.equal(move('get_cursorIndex'),2);
    move('MoveWordForward');assert.equal(move('get_cursorIndex'),5);
    move('SelectAll');move('MoveForward');
    move('MoveBackward');assert.equal(move('get_cursorIndex'),8);
});
