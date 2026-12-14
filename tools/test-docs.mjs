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
