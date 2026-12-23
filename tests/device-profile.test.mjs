import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {polyScene,pkg} from '../tools/runtime.mjs';

function setup(host={},adapter={},extra={}){
    const s=polyScene({v:1,nodes:[],types:{},int64:true,host,...extra},[],adapter);
    const use=name=>(member,...args)=>s.call(name,member,null,args);
    return {s,app:use('Application'),local:use('Device.Application'),info:use('SystemInfo'),
        phone:use('Device.SystemInfo'),panel:use('Device.Screen'),screen:use('Screen')};
}
test('Device and core names share a frame-coherent battery state, including host loss and recovery',()=>{
    let n=0,power;
    const {s,info,phone}=setup({device:true},{battery(){n++;if(!power)throw Error('offline');return power}});
    for(const [reading,charge,state] of [
        [undefined,-1,0],[{batteryLevel:NaN,isCharging:true},-1,0],[{batteryLevel:101},-1,0],
        [{batteryLevel:-1,isCharging:false},-1,0],[{batteryLevel:20},.2,0],[{batteryLevel:20,isCharging:true},.2,1],
        [{batteryLevel:0,isCharging:false},0,2],[{batteryLevel:100,isCharging:true},1,4],[{batteryLevel:100,isCharging:false},1,4]]){
        power=reading;
        const before=n;
        for(const call of [phone,info,phone]){
            assert.equal(call('get_batteryLevel'),Math.fround(charge));
            assert.equal(call('get_batteryStatus'),state);
        }
        assert.equal(n,before+1);
        s.tick(1/30);
    }
});
test('Language access requires both an enabled profile and a request',()=>{
    let n=0;
    for(const enabled of [false,true]){
        const {local,app}=setup({language:enabled},{language(){n++;return 17}});
        assert.equal(n,0);
        assert.equal(app('get_systemLanguage'),enabled?17:43);
        assert.equal(local('get_systemLanguage'),enabled?17:43);
        assert.equal(n,enabled?2:0);
    }
    const file=pkg+'/Runtime~/';
    const code=read(file+'deviceLanguage.js','utf8');
    assert.doesNotMatch(read(file+'lens.js','utf8'),/localizationSystem/);
    let raw;
    const language=runInNewContext(code+'\npolyDeviceLanguage',{global:{localizationSystem:{getLanguage(){
        if(raw===false)throw Error('off');return raw;
    }}}});
    for(const [value,expected] of [['en-US',10],['de_CH',15],['iw',17],['ZH-Hant-HK',41],['zh_CN',40],
        ['zh-hans',40],['zh',6],['hr',31],['hi-IN',42],['nb',26],['__proto__',43],['constructor',43],
        ['und',43],['',43],[false,43],[null,43]]){
        raw=value;
        assert.equal(language(),expected);
    }
});
test('Panel layout replaces previous entries and produces independent, comparable values',()=>{
    const {s,panel,screen}=setup();
    const list=[false,false];
    const eq=(a,b)=>s.call('DisplayInfo','Equals',a,[b]);
    const get=()=>panel('get_mainWindowDisplayInfo');
    const original=get(),copy=get();
    screen('GetDisplayLayout',list);
    assert.equal(list.length,1);
    assert.equal(eq(original,list[0]),1);
    assert.equal(list[0].width,panel('get_width'));
    assert.equal(list[0].height,panel('get_height'));
    assert.notEqual(original.workArea,copy.workArea);
    copy.workArea.width--;
    assert.equal(eq(original,copy),0);
    copy.workArea.width++;
    copy.refreshRate.numerator*=2;
    assert.equal(eq(copy,original),0);
    copy.refreshRate.denominator*=2;
    assert.equal(eq(copy,original),1);
    const version=list.$version;
    s.call('DisplayInfo','GetLayout',null,[list]);
    assert.equal(list.$version,version+1);
    const modes=s.call('DisplayInfo','get_resolutions',copy,[]);
    modes[0].width++;
    assert.equal(get().width,original.width);
    for(const key of ['currentBackbufferMSAASamples','msaaSamples'])
        assert.equal(panel('get_'+key),1);
    assert.throws(()=>panel('GetDisplayLayout',null));
});
test('Vertex layout, tile byte counts and dispatch capabilities follow runtime allocations',()=>{
    const {s,phone,info}=setup({device:true},{},{graphicsFormats:{GraphicsFormat:{keys:['GetBlockSize'],4:[4],8:[4]}}});
    for(const f of [phone,info]){
        for(let i=0;i<12;i++)for(let d=0;d<=5;d++){
            const size=[4,2,1,1,2,2,1,1,2,2,4,4][i];
            assert.equal(f('SupportsVertexAttributeFormat',i,d),+(d>0&&d<5&&d*size%4===0));
        }
        assert.equal(f('SupportsVertexAttributeFormat',12,4),0);
        assert.equal(f('get_supportsSetConstantBuffer'),0);
        assert.equal(f('get_supportsRayTracing'),0);
        assert.equal(f('get_supportsGeometryShaders'),0);
        assert.equal(f('get_deviceUniqueIdentifier'),info('get_unsupportedIdentifier'));
        assert.equal(f('get_supportedRandomWriteTargetCount'),0);
        assert.equal(f('get_maxConstantBufferSize'),0);
    }
    for(const [fmt,count,size] of [[4,1,4],[8,2,8],[8,4,16],[8,8,32],[8,3,0],[0,1,0]])
        assert.equal(s.call('Device.SystemInfo','GetTiledRenderTargetStorageSize',null,[fmt,count],'GraphicsFormat/Int32'),size);
    s.compute={supported:()=>true,images:{supports:g=>g===8}};
    assert.equal(phone('get_supportsSetConstantBuffer'),1);
    assert.equal(info('get_constantBufferOffsetAlignment'),4);
    assert.equal(phone('get_maxConstantBufferSize'),65536);
    for(const load of [false,true]){
        assert.equal(info('SupportsTypedUAVShaderLoadStoreOnGraphicsFormat',8,load),1);
        assert.equal(info('SupportsTypedUAVShaderLoadStoreOnGraphicsFormat',4,load),0);
    }
});
test('Device and Application share frame caps, vetoes and shutdown subscriptions',()=>{
    const {s,app,local}=setup();
    local('set_targetFrameRate',47);
    assert.equal(app('get_targetFrameRate'),47);
    app('set_targetFrameRate',30);
    assert.equal(local('get_targetFrameRate'),30);
    const seen=[],veto={$nativeDelegate:()=>0},skip={$nativeDelegate:()=>seen.push('removed')};
    app('add_wantsToQuit',veto);
    local('add_unloading',skip);
    app('remove_unloading',skip);
    local('add_unloading',{$nativeDelegate:()=>seen.push('unload')});
    app('add_quitting',{$nativeDelegate:()=>seen.push('quit')});
    local('Quit');
    assert.deepEqual(seen,[]);
    local('remove_wantsToQuit',veto);
    app('Quit');s.host.close();
    assert.deepEqual(seen,['unload','quit']);
});
