import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function fixture(){
    const entry={$textAsset:0};
    const scene=polyScene({v:1,nodes:[],resourceIndex:true,textAssets:[{name:'Map',text:'port',size:4}],
        scenes:[{index:0,path:'Data.unity',name:'Data'}],storage:{},bundles:[],
        resources:{'one:TextAsset/Maps/Port':entry,'all:TextAsset/Maps':[entry]}},[]);
    const api=(method,...args)=>scene.call('ResourcesAPI',method,null,args);
    const base=(method,...args)=>scene.call('ResourcesAPIInternal',method,null,args);
    return {scene,api,base};
}

test('Resource provider selection belongs to the player and clearing it restores the original default',()=>{
    const a=fixture(),b=fixture();
    const before=a.api('get_ActiveAPI');
    assert.equal(before.$type,'ResourcesAPI');
    assert.notEqual(before,b.api('get_ActiveAPI'));
    assert.equal(a.api('get_overrideAPI'),null);
    const custom={$type:'Examples.Mount'};
    a.api('set_overrideAPI',custom);
    assert.equal(a.api('get_ActiveAPI'),custom);
    assert.equal(a.api('get_overrideAPI'),custom);
    assert.equal(b.api('get_overrideAPI'),null);
    a.api('set_overrideAPI',null);
    assert.equal(a.api('get_ActiveAPI'),before);
});

test('Native base lookup bypasses provider dispatch and shares asset identity across load forms',()=>{
    const {scene,api,base}=fixture();
    api('set_overrideAPI',{$type:'Examples.Mount'});
    const file=base('Load','Maps/Port','TextAsset');
    assert.equal(scene.call('TextAsset','get_text',file,[]),'port');
    assert.equal(base('Load','Missing','TextAsset'),null);
    const list=base('LoadAll','Maps','TextAsset');
    assert.equal(list[0],file);
    list.pop();
    assert.equal(base('LoadAll','Maps','TextAsset')[0],file);
    const async=base('LoadAsyncInternal','Maps/Port','TextAsset');
    assert.equal(async.isDone,0);
    scene.tick(1/30);
    assert.equal(async.isDone,1);
    assert.equal(async.asset,file);
    assert.equal(base('FindShaderByName','Sprites/Default'),scene.call('Shader','Find',null,['Sprites/Default']));
});

test('An AssetBundleRequest stays a ResourceRequest with its own native result',()=>{
    const {scene}=fixture();
    let reads=0;
    const item=scene.decode({$textAsset:0});
    const request={$type:'AssetBundleRequest',$bundleRequest:true,isDone:0,action:req=>{reads++;req.asset=item;}};
    assert.ok(scene.matches(request,'ResourceRequest'));
    assert.ok(scene.matches(request,'AsyncOperation'));
    assert.ok(!scene.matches({...request,$type:'AssetBundleCreateRequest'},'ResourceRequest'));
    for(let i=0;i<2;++i)assert.equal(scene.call('ResourceRequest','get_asset',request,[]),item);
    assert.equal(reads,1);
    assert.equal(request.isDone,1);
});
