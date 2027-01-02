import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {parse} from 'acorn';
import {analyze} from 'eslint-scope';

// Classic Lens scripts share top-level declarations. Analyze files
// separately to keep the parser's peak memory independent of bundle size.
// Do not treat Node or browser names as available on the glasses.
function check(modules,provided=[]){
    const symbols=new Map([...provided].map(name=>[name,'host']));
    const uses=[],errors=[];
    for(const [file,source] of modules){
        const tree=parse(source,{ecmaVersion:2022,locations:true,ranges:true});
        const scope=analyze(tree,{ecmaVersion:2022,sourceType:'script',optimistic:true,ignoreEval:true}).globalScope;
        for(const {name} of scope.variables){
            if(symbols.has(name))errors.push(file+' redeclares '+name+' from '+symbols.get(name));
            symbols.set(name,file);
        }
        for(const {identifier} of scope.through){
            const {name,loc}=identifier;
            uses.push([name,file+':'+loc.start.line]);
        }
    }
    for(const [name,source] of uses)if(!symbols.has(name))errors.push(source+' missing '+name);
    return errors;
}

test('method extraction keeps lexical variables and resolves late-bound files',()=>{
    const source='function bind(a){return eq(a,b)}\nfunction eq(a,b){return a===b}';
    assert.deepEqual(check([['bridge',source]]),['bridge:1 missing b']);
    assert.deepEqual(check([['first','function assign({a:b}){return [eq(b,b),{b}]}'],
        ['last','function eq(a,b){return a===b}']]),[]);
    assert.deepEqual(check([['a','function fn(){}'],['b','function fn(){}']]),['b redeclares fn from a']);
    assert.deepEqual(check([['lens','if(typeof process!=="undefined")use()']],['use']),['lens:1 missing process']);
});

test('runtime names resolve to an SDK declaration, JavaScript built-in or Lens global',()=>{
    const root='Playground/Packages/com.polyspecs.bridge/Runtime~/';
    const files=readdirSync(root).filter(name=>name.endsWith('.js')).sort();
    assert(files.includes('bindings.js')&&files.includes('lens.js'));
    function* sources(){
        for(const name of files)yield [name,readFileSync(root+name,'utf8')];
        // Experimental point confidence is emitted by the exporter only when
        // requested. Parse its actual declaration just like a runtime module.
        const exporter=readFileSync(root+'../Editor/LensBuild.cs','utf8');
        const confidence=exporter.match(/js\.AppendLine\("(function polyPointConfidence\([^"\n]+)"\);/);
        assert.ok(confidence,'point confidence provider must be emitted by LensBuild');
        yield ['LensBuild.cs',confidence[1]];
        // Optional transport is included only by encrypted Play to Lens.
        yield ['lan.js',readFileSync(root+'../Tools~/lan.js','utf8')];
    }
    const language='Array ArrayBuffer BigInt Boolean DataView Date Error Float32Array Float64Array Infinity '+
        'Int16Array Int32Array Int8Array Intl JSON Map Math NaN Number Object Promise Proxy RangeError RegExp Set String Symbol TypeError '+
        'Uint16Array Uint32Array Uint8Array Uint8ClampedArray WeakMap WeakRef WeakSet decodeURI decodeURIComponent '+
        'encodeURIComponent globalThis parseFloat parseInt undefined';
    const lens='AnchorModule Audio Base64 BlendMode Camera CameraModule ClearColorOption CullMode DepthClearOption '+
        'DeviceTrackingMode DynamicResource FilteringMode GameControllerModule GeoLocation GeoLocationAccuracy '+
        'GestureModule HorizontalAlignment HorizontalOverflow LayerSet LightType LoadStatus MeshBuilder MeshIndexType '+
        'MeshShadowMode MeshTopology NativeARTrackingState NativePlaneTrackingType ObjectTracking3D ProceduralTextureProvider '+
        'Rect RenderTargetProvider ShadowType StencilClearOption StencilFace StencilFunction StencilOperation '+
        'TextDecoder TextEncoder TextInputSystem TextureFormat TextureUsage TrackedPlaneClassification TrackedPlaneOrientation VerticalAlignment '+
        'VerticalOverflow VideoStatus WorldRaycast WrapMode crypto getDeltaTime getRealTimeNanos getTime global isNull '+
        'mat4 print quat require script vec2 vec3 vec4 vec4b';
    assert.deepEqual(check(sources(),[...language.split(' '),...lens.split(' ')]),[]);
});
