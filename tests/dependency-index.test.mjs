import test from 'node:test';
import assert from 'node:assert/strict';
import {dependencyStats,dependencyStatus,searchDependencies} from '../docs/web/dependency-index.js';
import {dependencyLookup,references} from '../docs/package-results.mjs';

const installed={'pkg-ui':{}};
const entries=[
    ['Core.Widget::get_Order()->System.Int32',[0,1],'pkg-ui',['pkg-ui',0],['pkg-ui',0]],
    ['Core.Widget::Paint(System.Int32)->System.Void',[1],'paint',null,['paint',3]],
    ['Core.Widget::Paint(System.String)->System.Void',[0],'pkg-ui',['pkg-ui',4],null],
    ['Core.Widget::Draw()->System.Void',[0],'assembly',null,null],
    ['Core.Widget::@seed',[0,1],null,null,null]
];
const index={schema:1,packages:['One','Two'],entries};

test('dependency search keeps overloads, call-only hits, shared members and missing signatures separate',()=>{
    assert.deepEqual(entries.map(row=>dependencyStatus(row,installed)),['installed','other','invoked','built','missing']);
    assert.deepEqual(dependencyStats(entries,installed),{required:5,built:4,calls:2,original:1,total:2,unseen:3});
    const find=(text,name='',state='')=>searchDependencies(index,installed,text,name,state);
    assert.deepEqual(find('pAint  widget'),entries.slice(1,3));
    assert.deepEqual(find('Paint string'),entries.slice(2,3));
    assert.deepEqual(find('Core.Widget.Order','Two'),[entries[0]]);
    assert.deepEqual(find('Widget::get_Order','One','installed'),[entries[0]]);
    assert.deepEqual(find('Widget.seed'),[entries[4]]);
    assert.deepEqual(find('','One','unseen'),entries.slice(2));
    assert.deepEqual(find('','Two','unseen'),[entries[4]]);
    assert.deepEqual(find('','One','other'),[]);
    assert.deepEqual(find('','Two','other'),[entries[1]]);
    assert.deepEqual(find('','Unknown'),[]);
    assert.deepEqual(find('pat[tern*'),[]);
});

test('the package summary reconciles the original declaration survey and links to the versioned index',()=>{
    const api={packages:installed,
        unique:{declarations:5,compiled:2,observed:2},
        platformDependencies:{One:{declarations:4,compiled:2,observed:2},Two:{declarations:3,compiled:1,observed:1}}};
    for(const row of [api.unique,...Object.values(api.platformDependencies)])Object.assign(row,{clients:row.observed,scenes:0});
    const table=references(api,index);
    assert.match(table,/Distinct dependencies/);
    const lookup=dependencyLookup(api,index,{'Core.Widget':['Widget',{Order:'-order'}]},'0.72.0');
    assert.match(lookup,/data-total="5"/);
    assert.match(lookup,/Widget-order/);
    assert.match(lookup,/package-api67\.json/);
    assert.match(lookup,/data-dependency="0\.72\.0"/);
    assert.throws(()=>references({...api,unique:{...api.unique,observed:3}},index),/Inconsistent package coverage/);
});
