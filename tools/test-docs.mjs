// Browser smoke tests for built documentation. Resolve every request locally,
// even when checking links from a private usage report. Never upload a report.
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync,realpathSync,statSync} from 'node:fs';
import {join,sep} from 'node:path';
import {chromium} from 'playwright-core';
import {bindings} from '../docs/reference.mjs';
import {namespace,splitCall} from '../docs/symbols.mjs';

const origin='https://polyspecs.test';
const root=realpathSync('docs/dist');
const screenshot=process.argv.includes('--screenshots');
const members=JSON.parse(readFileSync('Validation/usage.json','utf8')).members;
const listed=members.filter(([name])=>{
    const [type,method]=splitCall(name);
    return bindings[type]?.split(' ').includes(method);
});
const count=n=>n.toLocaleString('en-US');
const sites=rows=>count(rows.reduce((n,r)=>n+r[2],0));
if(screenshot)mkdirSync('.work/qa',{recursive:true});

async function render(browser,width,height){
    const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce',serviceWorkers:'block'});
    page.setDefaultTimeout(12000);
    const errors=[];
    page.on('pageerror',e=>errors.push(String(e)));
    await page.route('**/*',route=>{
        const url=new URL(route.request().url());
        if(url.origin!==origin){
            errors.push('Unexpected external request to '+url.origin);
            return route.abort();
        }
        try{
            const file=realpathSync(join(root,decodeURIComponent(url.pathname),url.pathname.endsWith('/')?'index.html':''));
            if(file.startsWith(root+sep)&&statSync(file).isFile())return route.fulfill({path:file});
        }catch{}
        errors.push('Missing file '+url.pathname);
        return route.fulfill({status:404,body:''});
    });
    // Intercept clipboard writes even on hosts with a shared system clipboard.
    await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
        writeText:async value=>{window.copiedByDocs=value}
    }}));
    const go=async path=>{
        await page.goto(origin+path,{waitUntil:'load'});
        await page.evaluate(()=>document.fonts.ready);
    };
    const snap=async(name,region)=>{
        const extra=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
        assert(extra<=1,'Page overflow in '+name+' at '+width);
        if(region)assert(await region.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Panel overflow in '+name+' at '+width);
        if(screenshot)await (region??page).screenshot({path:'.work/qa/'+name+width+'.png'});
    };
    const one=selector=>page.locator(selector);
    const query=one('[data-binding-search]');
    await go('/bindings/');
    await snap('bindings');
    await one('#group-xri summary').click();
    await one('#group-xri a[href="/bindings/unityengine-xr-interaction-toolkit-interactors/"]').click();
    await page.waitForURL('**/bindings/unityengine-xr-interaction-toolkit-interactors/');
    assert.match(await one('[data-namespace-doc]').getAttribute('href'),/toolkit@3\.7\/api\/UnityEngine\.XR\.Interaction\.Toolkit\.Interactors\.html$/);
    await query.fill('poke');
    await query.press('Escape');
    const poke=one('.bound-type[data-type$=".XRPokeInteractor"]');
    await poke.locator('summary').click();
    assert.equal(await poke.locator('a[href$="_XRPokeInteractor_enableUIInteraction"]').count(),1);
    await one('[data-il]').check();
    await poke.locator('[data-calls="get_enableUIInteraction set_enableUIInteraction"] .il-names').first().waitFor();
    await snap('poke');
    await go('/bindings/');
    await query.fill('Transform.position');
    const transform='/bindings/unityengine/#type-transform--position';
    assert.equal(await one('[data-binding-hits] a').first().getAttribute('href'),transform);
    await query.press('Enter');
    await page.waitForURL(origin+transform);
    await one('#type-transform--position').waitFor();
    assert(await one('#type-transform details').evaluate(el=>el.open));
    assert.match(await one('#type-transform--position a').first().getAttribute('href'),
        /^https:\/\/docs\.unity3d\.com\/\d+\.\d+\/Documentation\/ScriptReference\/Transform-position\.html$/);
    const offset=await one('#type-transform--position').evaluate(row=>{
        const label=row.closest('.type-body').querySelector('.type-link');
        const ref=row.closest('.type-body').querySelector('.type-doc');
        return [label.getBoundingClientRect().top-document.querySelector('.mast').getBoundingClientRect().bottom,
            row.getBoundingClientRect().top-ref.getBoundingClientRect().bottom];
    });
    assert(offset.every(v=>v>=-1),'Member header covered by navigation at '+width);
    await snap('transform');
    await go('/bindings/#type-rigidbody2d');
    await page.waitForURL('**/bindings/unityengine/#type-rigidbody2d');
    await one('#type-rigidbody2d .type-body').waitFor();
    await query.fill('nothing_with_this_name');
    await one('[data-no-results]').waitFor();
    await one('[data-clear]').click();
    await query.fill('get_position');
    await one('#type-transform--position .call-label').waitFor();
    assert.equal(await one('#type-transform--rotation').isVisible(),false);
    await page.keyboard.press('Control+k');
    await one('#search input').fill('XRHandSubsystem');
    await one('#matches a[href*="type-xr-hands-xrhandsubsystem"]').first().click();
    await one('#type-xr-hands-xrhandsubsystem .type-body').waitFor();

    await go('/bindings/unityengine-ui/');
    const usage=one('[data-usage-view]');
    const pick=key=>usage.locator('[data-'+key+']');
    await one('.ns-uses').click();
    await page.waitForFunction(()=>document.querySelector('[data-namespace]')?.value==='UnityEngine.UI');
    assert.equal(await pick('browse').getAttribute('href'),'/bindings/unityengine-ui/');
    await pick('namespace').selectOption('');
    assert.equal(await pick('listed').innerText(),count(listed.length));
    assert((await pick('note').innerText()).includes(sites(listed)+' of '+sites(members)));
    await pick('namespace').selectOption('Unity.Mathematics');
    assert.equal(await pick('listed').innerText(),count(listed.filter(([call])=>namespace(splitCall(call)[0])==='Unity.Mathematics').length));
    await pick('member').fill('Random.NextFloat');
    const row=usage.locator('.usage-item').first();
    assert.match(await row.locator('.usage-links a').last().getAttribute('href'),/Mathematics.Random.NextFloat/);
    await pick('presence').selectOption('missing');
    await pick('namespace').selectOption('UnityEngine');
    await pick('member').fill('Gizmos.DrawLine');
    assert.equal(await row.locator('.usage-links span').innerText(),'Unlisted');
    assert.match(await row.locator('.usage-links a').getAttribute('href'),/Gizmos.DrawLine.html/);
    await snap('missing');
    await pick('presence').selectOption('listed');
    await pick('member').fill('UnityEngine.Transform.position');
    const links=usage.locator('.usage-item .usage-links');
    assert.equal(await links.count(),2);
    assert.equal(await links.first().locator('a').first().getAttribute('href'),transform);
    await links.first().locator('a').first().click();
    await one('#type-transform--position').waitFor();

    const action=(panel,name)=>panel.getByRole('button',{name,exact:true}).click();
    await go('/bindings/unityengine/#type-color--aliceBlue');
    const alice=one('#type-color--aliceBlue');
    await alice.waitFor();
    assert.equal(await alice.getAttribute('data-swatch'),'#F0F8FF');
    assert.match(await alice.locator('a').first().getAttribute('href'),/Color-aliceBlue\.html$/);
    await query.fill('#F0F8FF');
    await alice.waitFor();
    assert.equal(await one('[data-swatch]:visible').count(),1);
    await alice.locator('[data-copy]').click();
    assert.equal(await page.evaluate(()=>window.copiedByDocs),'#F0F8FF');
    await query.fill('aliceBlue');
    assert.equal(await one('[data-swatch]:visible').count(),1);
    await query.fill('');
    await alice.waitFor();
    await alice.scrollIntoViewIfNeeded();
    await snap('color');
    await go('/bindings/unityengine-playables/#type-playables-playablegraph--Evaluate');
    const evaluate=one('#type-playables-playablegraph--Evaluate');
    await evaluate.waitFor();
    assert.match(await evaluate.locator('a').first().getAttribute('href'),/Playables\.PlayableGraph\.Evaluate\.html$/);
    assert.equal(await evaluate.evaluate(el=>el.closest('details.ns-topic').querySelector('summary h2').firstChild.textContent),'Build a graph');
    await go('/bindings/unityengine-timeline/#type-timeline-timelineasset');
    await one('#type-timeline-timelineasset .type-body').waitFor();
    assert.match(await one('#type-timeline-timelineasset .type-body .type-doc').getAttribute('href'),/UnityEngine\.Timeline\.TimelineAsset\.html$/);
    await go('/bindings/unityengine-ai/#type-ai-navmeshagent--SetDestination');
    const destination=one('#type-ai-navmeshagent--SetDestination');
    await destination.waitFor();
    assert.match(await destination.locator('a').first().getAttribute('href'),/AI\.NavMeshAgent\.SetDestination\.html$/);
    await go('/bindings/unity-ai-navigation/#type-unity-ai-navigation-navmeshsurface--BuildNavMesh');
    const build=one('#type-unity-ai-navigation-navmeshsurface--BuildNavMesh');
    await build.waitFor();
    assert.match(await build.locator('a').first().getAttribute('href'),/Unity\.AI\.Navigation\.NavMeshSurface\.html#.*BuildNavMesh/);
    await go('/navigation/');
    const brook=one('[data-brook]');
    assert.deepEqual(errors,[]);
    await brook.scrollIntoViewIfNeeded();
    await one('[data-brook][data-at="0"]').waitFor();
    const lily=i=>brook.locator('[data-lily="'+i+'"]');
    const stage=i=>one('[data-brook][data-at="'+i+'"][data-moving=false]').waitFor();
    assert(await brook.locator('canvas').evaluate(el=>{
        const pixels=el.getContext('2d').getImageData(0,0,el.width,el.height).data;
        let filled=0;
        for(let i=3;i<pixels.length;i+=4)if(pixels[i]>0)filled++;
        return filled>el.width*el.height*.48;
    }));
    await snap('brook',brook);
    await lily(3).focus();
    assert.equal(await brook.locator('[data-path]').innerText(),'Partial');
    await lily(3).press('Enter');
    assert.match(await brook.locator('[data-hint]').innerText(),/middle island first/);
    await lily(1).press('Space');
    await stage(1);
    assert.equal(await brook.getAttribute('data-collected'),'1');
    await action(brook,'Show NavMesh');
    await lily(2).hover();
    assert.equal(await brook.locator('[data-path]').innerText(),'Complete');
    await snap('route',brook);
    await lily(2).click();
    await action(brook,'Pause');
    assert.equal(await brook.getAttribute('data-paused'),'true');
    await action(brook,'Step');
    await action(brook,'Resume');
    await stage(2);
    assert.equal(await brook.locator('[data-crossings]').innerText(),'1');
    await action(brook,'Swap bridges');
    assert.equal(await brook.locator('[data-gate]').innerText(),'Right');
    await action(brook,'Reset');
    await stage(0);
    await action(brook,'Watch test run');
    assert.equal(await brook.getAttribute('data-replay'),'true');
    if(width>800){
        await brook.getByText('Test passed. Four crossings, three lights, home and reset.',{exact:true}).waitFor({timeout:23000});
    }else await action(brook,'Stop test run');
    assert.equal(await brook.getAttribute('data-replay'),'false');
    assert.equal(await brook.getAttribute('data-collected'),'0');
    assert.deepEqual(errors,[]);
    await go('/playables/');
    const rail=one('[data-rail]');
    assert.deepEqual(errors,[]);
    await rail.scrollIntoViewIfNeeded();
    await one('[data-rail][data-playing=false]').waitFor();
    assert.equal(await rail.locator('.rail-hint').innerText(),'Choose Sun or Moon to start');
    assert(await rail.locator('canvas').evaluate(el=>{
        const p=el.getContext('2d').getImageData(0,0,el.width,el.height).data;
        let pixels=0,gold=0;
        for(let i=0;i<p.length;i+=4)if(p[i+3]===255){pixels++;if(p[i]>210&&p[i+1]>130&&p[i+2]<145)gold++}
        return pixels>el.width*el.height*.45&&gold>1500;
    }),'Railway and parcel geometry');
    await snap('rail',rail);
    await rail.locator('[data-line=sun]').press('Space');
    assert.equal(await rail.getAttribute('data-playing'),'true');
    await one('[data-rail][data-delivered="1"]').waitFor();
    await action(rail,'Moon');
    await action(rail,'Pause');
    const time=async()=>parseFloat(await rail.locator('[data-time]').innerText());
    const phase=await time();
    await action(rail,'Step');
    assert((await time())>phase&&(await time())-phase<=.0021);
    assert.equal(await rail.locator('[data-line=moon]').getAttribute('aria-pressed'),'true');
    await action(rail,'Resume');
    await one('[data-rail][data-delivered="2"]').waitFor();
    await action(rail,'Reset');
    assert.equal(await rail.getAttribute('data-delivered'),'0');
    assert.equal(await rail.getAttribute('data-playing'),'false');
    await action(rail,'Watch test run');
    assert.equal(await rail.getAttribute('data-replay'),'true');
    if(width===1440){
        await rail.getByText('Test passed. Five deliveries and a reset.',{exact:true}).waitFor({timeout:24000});
    }else await action(rail,'Stop test run');
    assert.equal(await rail.getAttribute('data-replay'),'false');
    assert.equal(await rail.getAttribute('data-delivered'),'0');
    assert.deepEqual(errors,[]);
    await go('/bindings/unityengine-uielements/#type-uielements-painter2d--Arc');
    await one('#type-uielements-painter2d--Arc').waitFor();
    assert.match(await one('[data-namespace-doc]').getAttribute('href'),/ScriptReference\/UnityEngine\.UIElementsModule\.html$/);
    assert.equal(await one('#type-uielements-painter2d').evaluate(el=>el.closest('details.ns-topic').querySelector('summary h2').firstChild.textContent),'Custom drawing');
    assert.match(await one('#type-uielements-painter2d--Arc a').first().getAttribute('href'),/UIElements\.Painter2D\.Arc\.html$/);
    await snap('painter');
    await go('/toolkit/');
    const sky=one('[data-sky]'),west=sky.locator('.west'),east=sky.locator('.east');
    assert.deepEqual(errors,[]);
    assert.equal(await sky.locator('[data-sky-kind]').innerText(),'Play here');
    await sky.scrollIntoViewIfNeeded();
    await snap('sky',sky);
    await west.press('Shift+ArrowRight');
    assert.equal(await west.getAttribute('aria-valuenow'),'43');
    await west.press('ArrowLeft');
    assert.equal(await west.getAttribute('aria-valuenow'),'38');
    await sky.locator('.sky-reset').press('Enter');
    assert.equal(await west.getAttribute('aria-valuenow'),'28');
    const surface=sky.locator('canvas');
    await surface.scrollIntoViewIfNeeded();
    const box=await surface.boundingBox();
    const point=(x,y)=>[box.x+x/960*box.width,box.y+y/600*box.height];
    await page.mouse.move(...point(360,282));
    await page.mouse.down();await page.mouse.move(...point(716,282));await page.mouse.up();
    assert.equal(await west.getAttribute('aria-valuenow'),'0');
    assert.equal(await east.getAttribute('aria-valuenow'),'152');
    // Dispatch a touch stream through Chromium, including two simultaneous
    // down events. The scene has to advance the score through its own timer.
    const input=await page.context().newCDPSession(page);
    const tip=(id,a)=>{
        const t=a*Math.PI/180;
        const [x,y]=point((id===1?244:716)+123*Math.cos(t),282+123*Math.sin(t));
        return {id,x,y};
    };
    const touch=(type,touchPoints)=>input.send('Input.dispatchTouchEvent',{type,touchPoints});
    await touch('touchStart',[tip(1,28),tip(2,152)]);
    await touch('touchMove',[tip(1,230),tip(2,313)]);
    await touch('touchEnd',[]);
    await input.detach();
    await one('[data-sky][data-links="1"]').waitFor();
    if(width<600){
        await action(sky,'Reset');
        assert.equal(await sky.getAttribute('data-links'),'0');
    }
    await action(sky,'Watch test run');
    assert.equal(await sky.getAttribute('data-running'),'true');
    if(width===1440){
        await one('[data-sky][data-links="3"]').waitFor({timeout:18000});
        await snap('sky-won',sky);
        await sky.getByText('Test passed',{exact:true}).waitFor();
    }else await action(sky,'Stop test run');
    assert.equal(await sky.getAttribute('data-links'),'0');
    assert.deepEqual(errors,[]);
    await go('/rebinding/');
    const panel=one('[data-picker]');
    const launch=label=>action(panel,label);
    assert.deepEqual(errors,[]);
    assert.equal(await panel.locator('[data-picker-state]').innerText(),'Ready');
    await launch('Space');
    assert.equal(await panel.locator('[data-launches]').innerText(),'1');
    await launch('Change control');
    assert(await panel.getByRole('button',{name:'Save',exact:true}).isDisabled());
    await launch('Right pinch');
    assert.equal(await panel.locator('[data-picker-path]').innerText(),'<HandInteraction>{RightHand}/pinchTouched');
    await launch('Left pinch');
    assert.equal(await panel.locator('[data-launches]').innerText(),'1');
    await launch('Right pinch');
    assert.equal(await panel.locator('[data-launches]').innerText(),'2');
    await launch('Save');
    await snap('picker',panel);
    await launch('Defaults');
    assert.equal(await panel.locator('[data-picker-control]').innerText(),'Space');
    await launch('Reload');
    assert.equal(await panel.locator('[data-picker-control]').innerText(),'Right pinch');
    await launch('Change control');await launch('Cancel');
    assert.equal(await panel.locator('[data-picker-control]').innerText(),'Right pinch');
    await launch('Change control');await launch('Q');await launch('Q');
    assert.equal(await panel.locator('[data-launches]').innerText(),'3');
    await go('/generation/');
    const lab=one('[data-byte-lab]');
    await action(lab,'Exact fit');
    assert.equal(await lab.locator('[data-size]').innerText(),'29 / 29 bytes');
    assert.equal(await lab.locator('.omitted').count(),0);
    await action(lab,'Split boundary');
    assert.equal(await lab.locator('[data-size]').innerText(),'28 / 29 bytes');
    assert.equal(await lab.locator('.omitted').count(),3);
    assert.equal(await lab.locator('.free').count(),1);
    assert.equal(await lab.locator('[data-contents]').innerText(),'1234567890123456789012345678');
    await snap('gen',lab);
    await lab.locator('select').selectOption('64');
    assert.equal(await lab.locator('[data-size]').innerText(),'31 / 61 bytes');
    await lab.locator('[data-input]').fill('a'.repeat(60)+'🚀');
    assert.equal(await lab.locator('.omitted').count(),4);
    await lab.locator('select').selectOption('4096');
    assert.equal(await lab.locator('[data-size]').innerText(),'64 / 4,093 bytes');
    await one('[data-theme]').click();
    await snap('widebytes',lab);

    await lab.locator('[data-input]').fill('a'.repeat(4092)+'雪');
    assert.equal(await lab.locator('[data-size]').innerText(),'4,092 / 4,093 bytes');
    assert.equal(await lab.locator('.omitted').count(),3);

    await go('/ui/');
    const deck=one('[data-hit-lab]');
    const list=deck.locator('[data-hit-rows] li');
    const inspect=async names=>assert.deepEqual(await list.locator('span:first-child').allTextContents(),names);
    await inspect(['Ribbon','Background']);
    await action(deck,'Masked edge');
    await inspect(['Background']);
    await action(deck,'Outside');
    await inspect([]);
    await action(deck,'Center');
    await deck.locator('[data-hit-group]').uncheck();
    await inspect(['Background']);
    await deck.locator('[data-hit-group]').check();
    await deck.locator('[data-hit-physics]').check();
    await inspect(['Block','Tile']);
    await snap('deck',deck);
    const x=deck.locator('[data-hit-x]');
    await x.press('End');
    await inspect([]);
    await action(deck,'Center');
    await deck.locator('[data-hit-physics]').uncheck();
    await snap('deckui',deck);

    await go('/projects/');
    const trial=one('[data-courier]');
    await action(trial,'Crouch');
    assert.equal(await trial.locator('[data-step]').innerText(),'14 / 180');
    assert.equal(await trial.locator('[data-facing]').innerText(),'Right');
    await action(trial,'Turn');
    assert.equal(await trial.locator('[data-step]').innerText(),'84 / 180');
    assert.equal(await trial.locator('[data-facing]').innerText(),'Left');
    await action(trial,'Second jump');
    await snap('courier',trial);
    const frames=trial.locator('input');
    await frames.press('End');
    assert.equal(await trial.locator('[data-counter]').innerText(),'240 / 240');
    await action(trial,'Play replay');
    await page.waitForFunction(()=>Number(document.querySelector('[data-courier] input').value)<240);
    await action(trial,'First jump');
    assert.equal(await trial.locator('[data-step]').innerText(),'38 / 180');
    assert.equal(await trial.locator('[data-replay]').getAttribute('aria-label'),'Play replay');

    await go('/compute/');
    const path=one('[data-path-study]');
    await path.locator('input').press('End');
    assert.equal(await path.locator('[data-counter]').innerText(),'128 / 128');
    await snap('compute',path);
    assert.deepEqual(errors,[]);
    await page.close();
    console.log('Verified navigation, usage links, raycasting, byte inspector and replays at',width);
}
const browser=await chromium.launch({headless:true,executablePath:process.env.POLYSPECS_CHROMIUM||undefined});
try{
    for(const [w,h] of [[1440,960],[390,830],[320,590]])await render(browser,w,h);
}finally{await browser.close()}
