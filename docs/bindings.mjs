import {readFileSync} from 'node:fs';
import {apiPath,catalog,bindings,hooks} from './reference.mjs';
import {esc,icon} from './design.mjs';
import {format,keySlug,copyText} from './render.mjs';
import {namespace,namespacePath,namespaceReference,memberName,memberLabel,typeLabel,unityLabel,unityReference,splitCall,sourceRoot} from './symbols.mjs';
import {tree,namespaces} from './binding-tree.mjs';

const refs=JSON.parse(readFileSync('docs/unity-links.json','utf8'));
const core='https://docs.unity3d.com/'+refs.version+'/Documentation/ScriptReference/';
// Pair the literal property reads with the swatches Unity returned in the
// public fixture. HTML color names differ from Unity's own named colors.
const palette=(()=>{
    const data=JSON.parse(readFileSync('Validation/Fixtures/palette/reference.json','utf8'));
    const code=readFileSync('Validation/Runtime/PaletteProbe.cs','utf8');
    const block=code.match(/var palette=new Color\[\]\{([^}]+)\}/)[1];
    const colors=new Map();
    for(const [,name] of block.matchAll(/Color\.(\w+)/g)){
        const rgba=data.text[colors.size];
        if(!/^[A-F0-9]{8}$/.test(rgba)||colors.has(name)||!bindings.Color.split(' ').includes('get_'+name))
            throw Error('Unexpected Unity color '+name);
        const [r,g,b]=rgba.match(/../g).map(s=>parseInt(s,16));
        const max=Math.max(r,g,b),d=max-Math.min(r,g,b);
        const h=d?((max===r?(g-b)/d:max===g?2+(b-r)/d:4+(r-g)/d)+6)%6*60:0;
        const family=d<16?'Neutrals and transparent':h<15||h>=345?'Reds':h<45?'Oranges and browns':
            h<75?'Yellows':h<165?'Greens':h<195?'Teals and cyans':h<255?'Blues':h<300?'Violets':'Pinks';
        colors.set(name,{family,hex:'#'+(rgba.endsWith('FF')?rgba.slice(0,6):rgba)});
    }
    return colors;
})();
const words=(n,unit)=>format(n)+' '+unit+(n===1?'':'s');
const api=new Map(catalog.types.map(t=>[t.ns+'.'+t.name,t]));
export const bindingPath=key=>namespacePath(namespace(key))+'#'+keySlug(key);
const count=Object.keys(bindings).length;
const total=namespaces.reduce((s,n)=>s+n.count,0);

// Unity publishes these implementation types in the matching 6000.7
// reference source without separate pages in the scripting index.
const unitySource={
    'Awaitable+Awaiter':'Awaitable.Awaiter',
    'Awaitable\x601+Awaiter':'AwaitableT',
    'Awaitable+AwaitableAsyncMethodBuilder':'Awaitable.AsyncMethodBuilder',
    'Awaitable+AwaitableAsyncMethodBuilder\x601':'Awaitable.AsyncMethodBuilderT',
    'AsyncOperationAwaitableExtensions':'Awaitable.AsyncOperation',
    'AsyncInstantiateOperation\x601+Awaiter':'AsyncInstantiateOperation.bindings',
    'MainThreadAwaitable':'Awaitable.Threading',
    'BackgroundThreadAwaitable':'Awaitable.Threading'
};

// URLs are constructed only from the selected official index entries. No fallback
// to an invented member page when Unity documents a type but omits a member.
export function reference(key,name){
    if(key.startsWith('PolySpecs.')){
        const t=api.get(key);
        if(!t)return;
        const member=name&&t.members.find(m=>m.mapped.some(call=>memberName(call)===name));
        if(name&&!member)return;
        return ['PolySpecs',apiPath(t.name)+(member?'#'+member.id:'')];
    }
    if(key.startsWith('System.')){
        if(name)return;
        return ['.NET','https://learn.microsoft.com/en-us/dotnet/api/'+key.toLowerCase().replaceAll('+','.').replaceAll('\x60','-')+'?view=netstandard-2.1'];
    }
    // The Input System package uses these helpers internally. Direct
    // developers to the corresponding public package methods.
    if(key==='InputSystem.InputManager'){
        const method=({RegisterControlLayout:'RegisterLayout',TryLoadControlLayout:'LoadLayout',
            TryGetDeviceById:'GetDeviceById'})[name]||name;
        const dest=reference('InputSystem.InputSystem',method);
        if(dest)return [method?'InputSystem.'+method:'InputSystem',dest[1]];
        return;
    }
    if(!name&&key==='InputSystem.Layouts.InputControlLayout+Collection')
        return ['InputControlLayout',reference('InputSystem.Layouts.InputControlLayout')[1]];
    if(!name&&['Playables.PlayableHandle','Playables.PlayableOutputHandle'].includes(key)){
        const owner=key.slice(0,-6);
        return [typeLabel(owner),reference(owner)[1]];
    }
    if(!name&&key==='LowLevel.PlayerLoopSystem+UpdateFunction')
        return ['updateDelegate',reference('LowLevel.PlayerLoopSystem','updateDelegate')[1]];
    if(!name&&Object.hasOwn(unitySource,key))
        return ['Unity C# reference',sourceRoot+'Runtime/Export/Scripting/'+unitySource[key]+'.cs'];
    if(key==='IntegrationInfo'||key==='Physics'&&name==='GetCurrentIntegrationInfo')
        return ['Unity C# reference',sourceRoot+'Modules/Physics/ScriptBindings/Physics.bindings.cs'];
    if(key==='UISystemProfilerApi'&&(!name||name==='AddMarker'))
        return ['Unity C# reference',sourceRoot+'Modules/UI/ScriptBindings/UICanvas.bindings.cs'];
    if(!name&&key==='Unity.Collections.NativeSliceExtensions')
        return ['NativeSlice',reference('Unity.Collections.NativeSlice\x601')[1]];
    if(!name&&key.startsWith('Unity.Collections.')&&key.endsWith('+Enumerator')&&!refs.types[key]){
        const owner=key.slice(0,-11);
        const parent=reference(owner,'GetEnumerator');
        if(parent)return ['GetEnumerator',parent[1]];
    }
    return unityReference(refs,key,name);
}

function browser(all){
    const title=all?'Search all namespaces, types and members':'Filter types and members';
    return `<div class="bindings-controls" data-browser="${all?'all':'local'}" hidden>
    <div class="filterbar">${icon('search')}<input type="search" aria-label="${title}" placeholder="${all?'Search all bindings':title}" autocomplete="off" spellcheck="false" data-binding-search><output aria-live="polite"></output></div>
    ${all?'':`<div class="bindings-options"><label><input type="checkbox" data-il> Compiler names</label>
    <label><input type="checkbox" data-evidence> Runtime evidence</label>
    <button type="button" data-disclose>Expand all</button></div>`}
    <p class="empty" data-no-results hidden>No matching bindings. Try another name or <button type="button" data-clear>clear the search</button>.</p></div>`;
}

function textBreak(name){
    return esc(name).replaceAll('.','.<wbr>');
}
function familyView({id,title,icon:glyph,caption,nodes}){
    const n=nodes.reduce((s,item)=>s+item.types.length,0);
    const prefix=id==='xri'?'UnityEngine.XR.Interaction.Toolkit.':'';
    const compact=name=>prefix&&name.startsWith(prefix)?'· '+name.slice(prefix.length):name;
    return `<details class="ns-family" id="group-${id}"${id==='engine'?' open':''}><summary>${icon(glyph)}
        <span><b>${title}</b><small>${caption}</small></span>
        <small>${words(n,'type')}</small></summary>
        <div class="ns-list">${nodes.map(({name,path,types})=>`<a href="${path}" aria-label="${esc(name)}" title="${esc(name)}"><span>${textBreak(compact(name))}</span><small>${words(types.length,'type')}</small></a>`).join('')}</div></details>`;
}

function overview(page,index){
    const title='Standalone Unity bindings';
    const summary=`Find a Unity call, check its standalone binding and open the API reference. Browse ${format(total)} entries across ${format(count)} types and ${namespaces.length} namespaces.`;
    const jumps=['UnityEngine','UnityEngine.UI','UnityEngine.UIElements','UnityEngine.InputSystem','UnityEngine.XR.Hands','UnityEngine.XR.Interaction.Toolkit.Interactors','UnityEngine.XR.ARFoundation'];
    const messages=hooks.map(name=>{
        const target=reference('MonoBehaviour',name);
        index(name,'Unity messages','/bindings/#message-'+name);
        return `<span id="message-${name}">${target?`<a href="${target[1]}">${name}</a>`:name}</span>`;
    }).join('');
    // Earlier releases linked to /bindings/#type-… from reports and bookmarks.
    // Keep a real link usable via :target even when JavaScript is disabled.
    const previous=Object.keys(bindings).map(key=>`<a class="old-binding" id="${keySlug(key)}" href="${bindingPath(key)}">Open ${esc(typeLabel(key))}</a>`).join('');
    page('/bindings/',title,summary,'Reference',`<h1>${title}</h1><p>${summary}</p>${previous}
        <p>Search <a href="/engine/">engine API coverage</a> to find individual overloads across Unity’s built-in modules, including calls outside the binding list.</p>
        ${browser(true)}
        <div data-binding-hits hidden></div>
        <div data-directory>
        <div class="ns-jumps">${jumps.map((n,i)=>`<a href="${namespacePath(n)}">${['UnityEngine','uGUI','UI Toolkit','Input System','XR Hands','XRI interactors','AR Foundation'][i]}</a>`).join('')}</div>
        <h2>Namespaces</h2>
        <div class="ns-groups">${tree.map(familyView).join('')}</div>
        <h2>Unity messages</h2>
        <p>The bridge calls these methods on translated behaviours. Follow a name to Unity’s event documentation. PolySpecs adds <code>OnLensTap</code> and <a href="/interop/"><code>OnLensMessage</code></a>.</p>
        <div class="hook-links">${messages}</div>
        <h2>Reading the reference</h2>
        <p>A listed name means the standalone compiler recognizes the call. Check overloads with <strong>Analyze</strong> and test behavior in the Simulator. See <a href="/support/">compatibility</a> for limits and the <a href="/usage/">API usage explorer</a> for calls found in real projects.</p>
        <p>Read and write access count separately. Choose <strong>Compiler names</strong> in a namespace to see the exact entries, such as <code>get_position</code> and <code>set_position</code>. Methods in your own translated scripts follow a separate path.</p>
        <p>Open a blue member name to read its API reference. Use <strong>#</strong> to link to the same row in PolySpecs. Links use the <a href="${core}">${unityLabel(refs.version)} Scripting API</a>, versioned package references and Microsoft Learn. A type link covers members without their own public page. Where a type has left the current index, the link shows the last documented version.</p></div>`);
}

function memberRow(key,id,name,keys,usage){
    const target=reference(key,name);
    const label=esc(memberLabel(key,name));
    const access=keys.map(k=>({get:'read',set:'write',add:'add',remove:'remove'})[k.split('_')[0]]).filter(Boolean);
    const swatch=key==='Color'?palette.get(name):null;
    const text=`<span class="call-label">${label}</span><span class="il-names">${keys.map(esc).join(' · ')}</span>`;
    const link=target?`<a href="${target[1]}" title="${esc(typeLabel(key)+'.'+memberLabel(key,name))} · ${target[0]}">${text}</a>`:`<span>${text}</span>`;
    const chip=swatch?`<span class="palette-color" style="--ink:${swatch.hex}" aria-hidden="true"></span>`+
        copyText(name+' hex '+swatch.hex,swatch.hex,swatch.hex):'';
    const extra=swatch?` data-swatch="${swatch.hex}" data-family="${esc(swatch.family)}"`:'';
    const counts=profile=>keys.map(k=>Object.hasOwn(profile?.members||{},k)?profile.members[k].join(','):'-').join('|');
    return `<div class="call-row" data-baseline="${counts(usage.baseline)}" data-measured="${counts(usage.current)}" id="${id}--${name}" data-calls="${esc(keys.join(' '))}"${extra}>${link}${chip}${!swatch&&access.length?`<small>${access.join(' · ')}</small>`:''}<a class="call-hash" href="#${id}--${name}" aria-label="Link to ${label}">#</a></div>`;
}
// Keep deep links stable when a large type gains new calls. Categories
// only change disclosure and filtering, never the type or member id.
const uniforms=[
    ['Colors and vectors',/Color|Vector/i],
    ['Textures and sampling',/Texture|Texel/i],
    ['Matrices and buffers',/Matrix|Buffer/i],
    ['Numbers',/Float|Int/]
];
const selectionTopics=[
    ['Focus and interaction groups',/Focus|focus|Group/],
    ['Selection and activation',/Select|select|Activat|activat/],
    ['Hover feedback',/Hover|hover/],
    ['Gaze and dwell',/Gaze/],
    ['Attachments and processing',/./]
];
const memberTopics={
    TerrainData:[
        ['Height queries and edits',/Height|Steep|Normal|height/],
        ['Holes',/Hole|hole/],
        ['Layers and vegetation',/lpha|Layer|tree|detail|baseMap/],
        ['Dimensions and creation',/./]
    ],
    Terrain:[
        ['Elevation and data',/Height|terrainData|GetPosition|Flush/],
        ['Tiles and neighbors',/Neighbor|Connect|grouping|ctiveTerrain/],
        ['Drawing and quality',/./]
    ],
    'XR.Interaction.Toolkit.XRInteractionManager':selectionTopics,
    'XR.Interaction.Toolkit.Interactors.XRInteractionGroup':[
        ['Focus',/Focus|focus/],
        ['Members',/Member|Group|Interactor/],
        ['Registration and events',/./]
    ],
    'XR.Interaction.Toolkit.Interactables.XRBaseInteractable':selectionTopics,
    'XR.Interaction.Toolkit.Interactors.XRBaseInteractor':selectionTopics,
    'XR.Interaction.Toolkit.Interactors.XRSocketInteractor':selectionTopics,
    QualitySettings:[
        ['Levels and pipeline',/Level|Pipeline|names|ColorSpace/],
        ['Lighting and shadows',/Light|shadow|Shadow|Probe/],
        ['Textures and meshes',/Texture|mip|Mip|Skin|skin|LOD|lod|anisotropic/],
        ['Rendering and frame pacing',/./]
    ],
    Application:[
        ['Lifecycle and events',/focus|[Qq]uit|onBefore|logMessage|Memory|isPlaying|[Ff]ocused/],
        ['Identity and environment',/Name|version|Version|identifier|GUID|Id|platform|isMobile|isBatch|isEditor/],
        ['Storage and paths',/Path|URL/],
        ['Settings and diagnostics',/./]
    ],
    Camera:[
        ['Draws and command buffers',/CommandBuffer|commandBuffer|^Render$|^RenderWith/],
        ['Projection and clipping',/Matrix|Plane|Frustum|Projection|orthographic|Culling/],
        ['World, screen and viewport',/ToScreen|ToViewport|ToWorld|ToRay|^Screen|^Viewport|^World|pixel|^rect$|^aspect$|Aspect/],
        ['Physical lens and stereo',/GateFit|gateFit|[Ff]ocal|[Ss]ensor|[Ll]ens|Physical|[Ff]ieldOfView|[Ss]tereo/],
        ['Render targets and output',/Texture|target|Clear|clear|background|HDR|MSAA|renderingPath|depth/],
        ['Visibility and sorting',/Mask|Cull|[Ss]ort|layer|Transparency|occlusion/i],
        ['Camera selection and settings',/./]
    ],
    Material:[
        ['Shaders and passes',/Pass|pass|Shader|shader|Keyword|Tag|GI|Illumination|Queue|Instancing/],
        ...uniforms,['Properties and copying',/./]
    ],
    MaterialPropertyBlock:[...uniforms,['Block and properties',/./]],
    Shader:[
        ['Property metadata',/Property/],['Lookup and keywords',/Keyword|^Find$|Supported|passCount|renderQueue/],
        ...uniforms,['Other globals',/./]
    ],
    'Rendering.CommandBuffer':[
        ['Render targets and copies',/RenderTarget|TemporaryRT|Blit|CopyTexture/],
        ['Draws and camera matrices',/^Draw|View|Projection/],
        ['Global shader values',/^SetGlobal/],
        ['Recording and lifetime',/./]
    ],
    RenderTexture:[
        ['Create, release and reuse',/ctor|Create|Release|Temporary|Discard/],
        ['Size and format',/width|height|depth|format|dimension|volume|descriptor|graphicsFormat/],
        ['Sampling and output',/./]
    ]
};
function calls(key,id,ordered,usage){
    const row=([name,keys])=>memberRow(key,id,name,keys,usage);
    const topics=Object.hasOwn(memberTopics,key)?memberTopics[key]:null;
    if(!topics&&key!=='Color'&&!key.startsWith('Unity.Mathematics.'))return ordered.map(row).join('');
    const panels=new Map();
    const single=[];
    for(const item of ordered){
        const name=item[0];
        let title;
        if(topics)title=topics.find(([,test])=>test.test(name))[0];
        else if(key==='Color')title=palette.get(name)?.family;
        else if(key==='Unity.Mathematics.math'){
            title=/^(uint|int|bool|float|double)[234](x[234])?$/.test(name)?'Create vectors and matrices':
                /^(Euler|angle|back|conjugate|determinant|down|fastinverse|forward|inverse|left|mul$|nlerp|orthonormalize|quaternion|right|RigidTransform|rotate|slerp|transform|transpose|up)/.test(name)?'Transforms and rotations':
                /^(as(float|int|uint)|bitmask|countbits|lzcnt|reversebits|ror|rol|tzcnt|ispow2|ceilpow2|ceillog2|floorlog2)/.test(name)?'Binary operations':
                /^(acosh?|asinh?|atan|cos|degrees|exp|log|pow|radians|sin|tan|sqrt|rsqrt)/.test(name)?'Angles, powers and logarithms':
                'Scalar and vector operations';
        }else if(/^[xyzw]{2,4}$/.test(name))title=name.length+'-component swizzles';
        if(!title){single.push(item);continue}
        if(!panels.has(title))panels.set(title,[]);
        panels.get(title).push(item);
    }
    const intro=key==='Color'?'<p class="palette-tip">Open a color family to see the '+palette.size+' swatches from Unity. Select a hex value to copy it, or use the filter above to find a color by name or hex.</p>':'';
    return intro+single.map(row).join('')+Array.from(panels).sort(([a],[b])=>a.localeCompare(b,'en')).map(([label,entries])=>
        `<details class="call-group"><summary><span>${label}</span><small>${entries.length}</small></summary>${entries.map(row).join('')}</details>`).join('');
}
function typeView({key,label,members,usage},index){
    const id=keySlug(key),path=bindingPath(key);
    index(namespace(key)+'.'+label,'Standalone binding',path,key+' '+members.join(' ').replaceAll('_',' '));
    const byName=new Map();
    for(const k of members){
        const name=memberName(k);
        if(!byName.has(name))byName.set(name,[]);
        byName.get(name).push(k);
    }
    const ordered=[...byName].sort(([a],[b])=>a.localeCompare(b,'en'));
    const ref=reference(key);
    const hint=key.startsWith('Terrain')?'Open <a href="/terrain/#choose-a-tile-size">tile and layer limits</a> or <a href="/terrain/#play-breakwater">edit a working harbor</a>.':
        key.startsWith('TextCore.')&&ref?.[0]==='Unity C# reference'?
        'Unity uses this code for text layout and editing. For game scripts, <a href="/text-input/#update-a-textmeshpro-score">use a TextMeshPro label</a>. Some members are internal to Unity.':
        key.startsWith('InputForUI.')||['UIElements.PointerDeviceState','UIElements.WorldSpaceInput'].includes(key)?
        'Unity uses this internal type to route input. In game code, use <a href="/toolkit/#poke-a-world-space-document">UI Toolkit pointer events</a>.':
        key==='XR.Interaction.Toolkit.Interactors.XRPokeInteractor'||key==='XR.Interaction.Toolkit.UI.TrackedDeviceGraphicRaycaster'?
        '<a href="/hands/#trace-a-poke">Trace a poke</a> from hover to button click or <a href="/ui/#drive-stock-xri-poke">set up a world-space Canvas</a>.':
        key.startsWith('XR.Interaction.Toolkit.Locomotion.')?'<a href="/rigs/#movement-and-comfort">Set up locomotion</a> and check body movement in the rig.':
        key==='CharacterController'?'<a href="/physics/#check-steps-and-slopes">Compare movement, step height and collision flags</a>.':
        ['Physics','ModifiableContactPair','ContactPair','ContactPairHeader','ContactPairPoint'].includes(key)?
        'See <a href="/physics/#change-a-collision-before-the-bounce">when to read and modify contacts</a>.':
        key==='MeshCollider'?'See <a href="/terrain/#rebuild-a-mesh-collider">when to assign sharedMesh</a> for a changing mesh.':
        /^XR\.Interaction\.Toolkit\..*(Focus|InteractionGroup|InteractionManager)/.test(key)?'Trace <a href="/controls/#keep-focus-after-release">how hand groups gain and lose focus</a> with Breakwater.':
        key==='XR.Interaction.Toolkit.Interactors.XRSocketInteractor'?'Read the <a href="/controls/#use-a-custom-socket">grid and lock example</a>. Inherited callbacks link to XRBaseInteractor.':
        key==='XR.Interaction.Toolkit.Interactables.XRBaseInteractable'?'Try <a href="/controls/#fly-updraft">Updraft</a> to compare ray and poke input on the same control.':
        key==='QualitySettings'?'Read <a href="/performance/#pick-a-quality-tier">which settings affect rendering</a> before using them to tune frame time.':
        key==='LODGroup'?'See <a href="/performance/#change-detail-with-distance">how a view selects a level</a> and which transitions need adaptation.':
        key==='Gizmos'?'Enable <a href="/performance/#inspect-a-collider-or-ray">Draw gizmos</a> when exporting a development preview.':
        key==='Unity.Profiling.ProfilerMarker'||key==='Profiling.Profiler'||key==='FrameTimingManager'?'Check <a href="/performance/#read-the-frame-meter">what the frame meter measures</a> before comparing platforms.':
        key==='UnityException'?'Check <a href="/async/#verify-a-package">filtered catches and cleanup order</a>.':
        key.startsWith('Networking.UnityWebRequest')?'<a href="/requests/">Set web origins</a> and check the <a href="/requests/#handle-additional-methods">direct HTTP methods and redirects</a>.':
        key.startsWith('Rendering.AsyncGPUReadback')||key==='ComputeShader'||key==='ComputeBuffer'||key==='GraphicsBuffer'?'<a href="/gpu/">Run a compute kernel</a> and check <a href="/gpu/#keep-a-readback-valid">readback lifetimes</a>.':
        key==='IntegrationInfo'?'Read the selected physics backend with <a href="'+bindingPath('Physics')+'--GetCurrentIntegrationInfo">Physics.GetCurrentIntegrationInfo</a>.':
        Object.hasOwn(unitySource,key)||key.startsWith('Awaitable')||key.startsWith('System.Threading.Tasks.')?'Check <a href="/async/">awaits, cancellation and scheduling</a> on the Lens thread.':
        key==='Playables.PlayableHandle'||key==='Playables.PlayableOutputHandle'?'Unity documents the owning struct. Use its methods to check validity before reading this handle.':
        key==='UISystemProfilerApi'?'Unity publishes AddMarker in its Canvas bindings. Recording markers requires a profiler on the host.':
        key==='LowLevel.PlayerLoopSystem+UpdateFunction'?'Assign a managed callback to updateDelegate to run it in the selected phase.':
        key==='ParticleSystemJobs.IParticleSystemJobExtensions'?'Unity describes particle scheduling under OnParticleUpdateJobScheduled.':
        ref?.[0]==='GetEnumerator'?'Unity describes this iterator on the collection’s GetEnumerator page.':
        key==='Unity.Collections.NativeSliceExtensions'?'The Unity link explains how the returned NativeSlice shares the original array’s storage.':
        /^AI\.NavMesh(Surface|Link|Modifier|ModifierVolume)$/.test(key)?
        'Older NavMeshComponents scripts used this namespace. The links point to the equivalent <a href="/bindings/unity-ai-navigation/">AI Navigation package</a> component.':
        key==='UIElements.VisualElementTransformExtensions'?'Unity documents these methods under VisualElementExtensions.':
        ['xri26','xri31','urp12','srp175','6000.5'].includes(refs.types[key]?.[0])?'These legacy APIs are documented in '+ref[0]+'.':
        !ref?'This binding has no separate public API page in the current indexes.':'';
    const link=ref?`<a class="type-doc" href="${ref[1]}" aria-label="${esc(label)} · ${ref[0]} reference">${icon('docs')}${ref[0]}</a>`:'';
    return `<section class="bound-type" id="${id}" data-type="${esc(key)}">
        <details><summary><span>${esc(label)}</span><small>${words(byName.size,'member')}</small></summary>
        <div class="type-body" data-baseline="${usage.baseline?.totals.join(',')||'-'}" data-methods="${usage.current?.totals.join(',')||'-'}"><div class="type-handle"><a class="type-link" href="#${id}" title="${esc(label)}" aria-label="Link to ${esc(label)}"># ${esc(label)}</a>${link}${copyText(label,namespace(key)+'.'+label,'Copy type')}</div>
        ${hint?`<p>${hint}</p>`:''}${calls(key,id,ordered,usage)}</div></details>${link}</section>`;
}

// Give long lists a second level. Keep every type in its real namespace and
// preserve the same permalink when a topic or category changes.
const topics={
    'UnityEngine.Rendering':[
        ['Command buffers and targets',/CommandBuffer|RenderTarget|RTHandle/],
        ['Render pipeline and context',/Pipeline|Context|GraphicsSettings/],
        ['Geometry and sorting',/./]
    ],
    'UnityEngine.AI':[
        ['Agents and obstacles',/^NavMesh(Agent|Obstacle)$/],
        ['Find a route',/^NavMesh$|^NavMesh(Path|Hit|QueryFilter|Triangulation)$/],
        ['Build and register surfaces',/^NavMesh(Build|Data)/],
        ['Links and crossings',/Link(Data|Instance)$|^OffMeshLink$/],
        ['Legacy NavMeshComponents',/./]
    ],
    'UnityEngine.Playables':[
        ['Build a graph',/^(PlayableGraph|PlayableDirector|PlayableAsset|PlayableBinding)$/],
        ['Evaluate behavior',/FrameData|PlayableBehaviour|ScriptPlayable</],
        ['Route outputs',/Output/],
        ['Nodes and handles',/./]
    ],
    'UnityEngine.Animations':[
        ['Play and mix clips',/Playable/],
        ['Constrain transforms',/./]
    ],
    'UnityEngine.Timeline':[
        ['Signals and markers',/Marker|Signal/],
        ['Tracks and clips',/./]
    ],
    'Unity.Mathematics':[
        ['Math functions and rotations',/^(math|quaternion|RigidTransform|AffineTransform|Random)$/],
        ['Vectors',/^[a-z]+[234]$/],
        ['Float matrices',/^float/],
        ['Double matrices',/^double/],
        ['Integer matrices',/^u?int/],
        ['Boolean matrices',/^bool/]
    ],
    'Unity.Collections':[
        ['Arrays and slices',/^Native(Array|Slice)/],
        ['Lists and references',/^Native(List|Reference)/],
        ['Hash maps and sets',/^(Native.*Hash|NativeKeyValue|KVPair)/],
        ['Queues',/^Native(Ring)?Queue/],
        ['Inline strings and runes',/^(FixedString|Unicode)/],
        ['Inline lists',/^FixedList/],
        ['Sorting',/^(NativeSort|SortJob)/],
        ['Other types',/./]
    ],
    UnityEngine:[
        ['Objects and scripts',/^(Object|GameObject|Transform|MonoBehaviour|Behaviour|Component|ScriptableObject|ExposedReference<.+>|IExposedPropertyTable|PropertyName|Debug|UnityException|LayerMask|ISubsystem|SubsystemManager)$/],
        ['Quality and diagnostics',/^(QualitySettings|SystemInfo|Gizmos|FrameTimingManager|LOD|LODGroup)$/],
        ['Async operations',/^(Awaitable|Async|BackgroundThreadAwaitable|MainThreadAwaitable)/],
        ['Asset bundles and caching',/^(AssetBundle|Caching|Cache$|CachedAssetBundle|BuildCompression)/],
        ['Time and application',/^(Time|Wait|Application|Json|PlayerPrefs|Resources|Screen|Resolution|Display|RefreshRate)/],
        ['Math and geometry',/^(Mathf|Bounds|Color|Vector|Matrix|Quaternion|Gradient|Rect$|RectInt|Plane|Ray$|Random|Pose)/],
        ['Input and UI',/^(Canvas|Cursor|Touch|Event|GUI|RectOffset|RectTransform|Input|Font|TextMesh)/],
        ['Animation and sound',/^(Anim|RuntimeAnimator|Motion|Keyframe|AvatarMask|Audio)/],
        ['Particles',/^Particle/],
        ['Joints and effectors',/Joint|Effector|ConstantForce/],
        ['Sprites and grids',/^(Sprite|Grid)/],
        ['2D physics',/^(?!Texture).*2D/],
        ['Terrain and heightmaps',/^Terrain/],
        ['3D physics',/Collider|Collision|Physics|IntegrationInfo|Rigidbody|CharacterController|ControllerColliderHit|ContactPoint|RaycastHit/],
        ['Meshes and materials',/Mesh|Material|Shader|^Renderer$/],
        ['Cameras and rendering',/./]
    ],
    'UnityEngine.XR.Interaction.Toolkit':[
        ['Focus events',/Focus/],
        ['Hover and selection',/Hover|Select/],
        ['Manager and activation',/./]
    ],
    'UnityEngine.XR.ARFoundation':[
        ['Planes and boundaries',/^ARPlane/],
        ['Raycasts',/^ARRaycast/],
        ['Anchors',/^ARAnchor/],
        ['Sessions and trackables',/./]
    ],
    'UnityEngine.XR.ARSubsystems':[
        ['Planes and boundaries',/Plane/],
        ['Raycasts',/Raycast/],
        ['Anchors and persistent IDs',/Anchor|Guid/],
        ['Sessions, results and trackables',/./]
    ],
    'UnityEngine.XR.Interaction.Toolkit.Interactors':[
        ['Groups and membership',/Group/],
        ['Poke, ray and socket',/Poke|Ray|NearFar|Socket/],
        ['Selection and activation',/Select|Hover|Activate|Scale/],
        ['Base types and lookup',/./]
    ],
    'UnityEngine.XR.Interaction.Toolkit.Interactables':[
        ['Focus',/Focus/],
        ['Grab and snap',/Grab|Snap/],
        ['Selection and activation',/Select|Hover|Activate|Strength/],
        ['Base types',/./]
    ],
    'UnityEngine.UIElements':[
        ['Controls and fields',/Field|Button|Label|Image|Scroll|Slider|Toggle|TextElement|ProgressBar/],
        ['Data binding',/Bind|Converter|DataSource/],
        ['Custom drawing',/Painter|Mesh|^Angle$/],
        ['Pointer input and focus',/Pointer|Clickable|Focus|Manipulator/],
        ['Style and layout',/Style|Translate|^Scale|^Length|Background|Transform/],
        ['Events and scheduling',/Event|Notify|Clickable|Schedul/],
        ['Panels and visual trees',/./]
    ],
    'UnityEngine.InputSystem':[
        ['Actions and maps',/^(InputAction($|Map|Asset|Property|Reference|\.)|PlayerInput|InputValue)/],
        ['Binding and setup',/Binding|Setup|Rebind|ControlScheme/],
        ['Devices and controls',/./]
    ],
    'System.Collections.Generic':[
        ['Dictionaries and sets',/^(Dictionary|HashSet|KeyValue)/],
        ['Lists, stacks and queues',/^(List|Queue|Stack)/],
        ['Collection interfaces',/./]
    ],
    'UnityEngine.UI':[
        ['Controls',/Button|Dropdown|InputField|Toggle|Selectable|Slider|Scrollbar|Navigation/],
        ['Layout',/Layout|Fitter|ScrollRect/],
        ['Graphics and state',/./]
    ],
    System:[
        ['Delegates',/Action|Delegate|Comparison|Converter|Func|Predicate/],
        ['Exceptions',/Exception/],
        ['Numbers and values',/Math|ValueTuple|Int|TimeSpan|Nullable|Double|Single|Boolean/],
        ['Arrays and spans',/^(Array|MemoryExtensions|ReadOnlySpan|Span)/],
        ['Types and text',/./]
    ]
};
function sections(name,types,index){
    const parts=topics[name];
    if(!parts)return '<section data-initial><h2>Types</h2>'+types.map(t=>typeView(t,index)).join('')+'</section>';
    const buckets=parts.map(()=>[]);
    for(const type of types)buckets[parts.findIndex(([,test])=>test.test(type.label))].push(type);
    return buckets.map((rows,i)=>rows.length?'<details data-initial class="ns-topic"><summary><h2>'+parts[i][0]+'</h2><small>'+words(rows.length,'type')+'</small></summary>'+
        rows.map(t=>typeView(t,index)).join('')+'</details>':'').join('');
}
export function bindingPages(page,index){
    const current=JSON.parse(readFileSync('Validation/bindings67.json','utf8'));
    const baseline=JSON.parse(readFileSync('Validation/api-surface.json','utf8'));
    if(!current.bindingUsage||!baseline.bindingUsage)throw Error('Missing API usage inventory');
    overview(page,index);
    const uses=new Map();
    for(const [call,,,ids] of JSON.parse(readFileSync('Validation/usage.json','utf8')).members){
        const ns=namespace(splitCall(call)[0]);
        if(!uses.has(ns))uses.set(ns,new Set());
        for(const id of ids)uses.get(ns).add(id);
    }
    for(const {id,title,nodes} of tree)for(const {name,path,types,count} of nodes){
        const prefix=name.slice(0,name.lastIndexOf('.')+1);
        const heading=prefix?`<span>${textBreak(prefix)}</span>${esc(name.slice(prefix.length))}`:name;
        const summary=`${words(types.length,'type')} · ${words(count,'compiler name')} in ${name}`;
        const warning=name.startsWith('UnityEngine.AddressableAssets')||name.startsWith('UnityEngine.ResourceManagement.')?
            'Learn how to <a href="/local-assets/">load and release a local prefab</a>. Compare <a href="/local-assets/#load-a-group-by-label">label queries</a> and register computed keys before export.':
            id==='ar'?
            'Try <a href="/tabletop/#place-the-harbor">placing the Tide Bell harbor</a> to see how a raycast hit becomes a tracked anchor.':
            name==='UnityEngine.Networking'?
            'Follow the <a href="/requests/">web requests guide</a> for approved origins, response limits and a coroutine that handles a failed request.':
            name==='UnityEngine.Jobs'?
            'Use the <a href="/compute/#move-a-group-of-transforms">transform job example</a> and check the <a href="/reports/transform-jobs.json">reference poses</a>.':
            name==='UnityEngine.Audio'?
            'See <a href="/audio/">source playback and mixer group limits</a>. The clock continues to work in silent builds.':
            name==='Unity.Collections.LowLevel.Unsafe'?
            'Only the value returned while iterating a <a href="/generation/#choose-storage-by-lifetime">native map</a> is available here. This binding does not expose native pointers.':
            name==='Unity.Burst'?
            'See <a href="/compute/#share-one-value-across-jobs">SharedStatic storage and type hashes</a>. The Lens reports Burst compilation and dynamic library loading as unavailable. The capability checks and LoadAdditionalLibrary return false.':
            name==='System.Collections.Generic'?
            'Try <a href="/lightwell/">Lightwell</a> to see how a queue, a set of coordinates and an undo stack work together. See the <a href="/compute/#work-with-a-grid">grid example</a>.':
            ['Unity.Mathematics','Unity.Collections','Unity.Jobs','UnityEngine.ParticleSystemJobs'].includes(name)?
            'See the <a href="/compute/">collections, math and jobs guide</a> for storage lifetimes, an interactive path replay and standalone limits. Try <a href="/generation/">seeded placement and fixed storage</a>.':
            name==='UnityEngine.UIElements.Experimental'?
            'Use <a href="/forms/#change-styles-at-runtime">Ferry Desk</a> to try a style animation and an easing curve on a booking message.':
            name==='UnityEngine.UIElements'||name==='Unity.Properties'?
            'Try <a href="/toolkit/#play-sky-dial">Sky Dial</a> for pointer capture, <a href="/toolkit/#bind-the-score">data binding</a> and custom drawing. See <a href="/forms/">Ferry Desk</a> for fields, scrolling and runtime USS.':
            name==='UnityEngine.Rendering'?
            'Use <a href="/bindings/unityengine/#type-camera">Camera</a> to schedule draws and <a href="/bindings/unityengine/#type-rendertexture">RenderTexture</a> to store the result. See <a href="/cameras/">camera and draw limits</a>, <a href="/volumes/">Volumes and color grading</a> and <a href="/renderer-features/">custom URP passes</a>.':
            name==='UnityEngine.Rendering.Universal'||name.startsWith('UnityEngine.Rendering.RenderGraphModule')?
            'Try <a href="/renderer-features/">Harbor Grade</a>, a working renderer feature. Follow the <a href="/renderer-features/#adapt-a-custom-pass">pass lifecycle</a> or <a href="/volumes/#inspect-the-recorded-colors">compare recorded URP colors</a>.':
            name==='UnityEngine.AI'?
            'Try <a href="/samples/glowbrook/">Glowbrook</a> to walk a route and switch bridges. See <a href="/navigation/">navigation limits</a> and <a href="/bindings/unity-ai-navigation/">surface components</a>.':
            name==='Unity.AI.Navigation'?
            'The package supplies these scene components. See <a href="/bindings/unityengine-ai/">UnityEngine.AI</a> for agent, path and runtime build calls. <a href="/navigation/">Set up a walkable surface</a>.':
            ['UnityEngine.Animations','UnityEngine.Playables','UnityEngine.Timeline'].includes(name)?
            'Compare two <a href="/humanoid/">Humanoid Avatars</a> or try <a href="/playables/#drive-pocket-rail">Pocket Rail</a> and review the <a href="/playables/">Playables and Timeline guide</a>. See <a href="/samples/pocket-rail/">how the switches work</a>.':
            name==='UnityEngine'?
            'Find a type below. Browse <a href="#type-color">named colors</a>, <a href="#type-transform">transforms</a>, <a href="#type-animator">animation controllers</a>, <a href="#type-terraindata">heightmaps</a> or <a href="#type-camera">cameras</a>.':
            name.startsWith('UnityEngine.XR.Interaction.Toolkit')?
            'See <a href="/controls/#keep-focus-after-release">focus by hand group</a>, <a href="/controls/#fly-updraft">custom instruments</a> and <a href="/rigs/">using a sample rig</a>.':
            name==='UnityEngine.InputSystem'?
            'See <a href="/input/">input mapping</a>, <a href="/interactions/">binding and interaction callbacks</a>, <a href="/composition/">key lookup and composition</a>, <a href="/rebinding/">runtime rebinding</a>, <a href="/input-menus/#adjust-sensitivity">sensitivity settings</a> and <a href="/touch/">hand-driven touch</a>.':
            name==='UnityEngine.InputSystem.UI'?
            'Connect an <a href="/input-menus/#connect-the-actions">Input System UI Input Module</a>. <a href="/input-menus/#follow-a-control-into-play">Follow a rebinding</a> from the menu into gameplay.':
            name==='UnityEngine.InputSystem.Utilities'?
            'Use <a href="/input-menus/#adjust-sensitivity">typed parameter overrides</a> to change a processor for selected bindings.':
            name==='UnityEngine.InputSystem.LowLevel'?
            'Follow <a href="/composition/#listen-for-drafts-and-commits">IMECompositionString events</a> from an active keyboard.':
            title==='Unity Editor'?'Only the listed scene reference calls are available. The Unity Editor runs on your computer.':
            'Open a type to inspect its calls. Check overloads with Analyze and review <a href="/support/">runtime limits</a>.';
        const samples=uses.has(name)?` · <a class="ns-uses" href="/usage/?namespace=${encodeURIComponent(name)}#explore-member-names">Usage in ${words(uses.get(name).size,'source')} ↗</a>`:'';
        const source=namespaceReference(refs,name);
        const external=source?` · <a data-namespace-doc href="${esc(source[1])}">${esc(source[0])} ↗</a>`:'';
        const body=`<h1 class="ns-title">${heading}</h1><p>${words(types.length,'type')} · ${words(count,'compiler name')}${external}${samples}</p>
        <p class="ns-tip">${warning}</p>${browser(false)}
        <div class="ns-evidence" hidden>
            <label>Test set <select data-profile aria-label="Unity test set">
                <option value="6.7">Unity 6.7 LTS</option>
                <option value="6.2">Unity 6.2</option>
            </select></label>
            <p aria-live="polite"><span data-current-tests>${Object.keys(current.programs).length} signed Simulator replays across <a href="/packages/#check-dependency-coverage">packages</a>, input, UI and engine tests.</span>
            <span data-earlier-tests hidden>Separate Unity 6000.2 reference player with the earlier engine and networking suites.</span>
            Counts show public declarations, compiled references and observed calls. <a href="/usage/#read-runtime-evidence">How to read the counts</a></p>
        </div>
        <div class="ns-types">${sections(name,types.map(t=>({...t,usage:{current:current.bindingUsage[t.key],baseline:baseline.bindingUsage[t.key]}})),index)}</div>
        <div class="ns-foot"><a href="/bindings/#group-${id}">Browse ${title}</a><a href="/bindings/#reading-the-reference">Reading the reference</a></div>`;
        page(path,name,summary,title,body);
    }
}
