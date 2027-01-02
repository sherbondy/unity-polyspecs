// Browser smoke tests for built documentation. Resolve every request locally,
// even when checking links from a private usage report. Never upload a report.
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync,realpathSync,statSync} from 'node:fs';
import {join,sep} from 'node:path';
import {chromium} from 'playwright-core';
import {bindings} from '../docs/reference.mjs';
import {reference} from '../docs/bindings.mjs';
import {unpackRGB} from './rgb-rows.mjs';
import {namespace,splitCall} from '../docs/symbols.mjs';

const origin='https://polyspecs.test';
const localManual=process.argv.indexOf('--manual');
const root=realpathSync(localManual<0?'docs/dist':process.argv[localManual+1]);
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
    const action=(panel,name)=>panel.getByRole('button',{name,exact:true}).click();
    const checkScrubber=async record=>{
        const size=await record.locator('.ar-row').evaluate(row=>({
            panel:row.clientWidth,range:row.querySelector('input').getBoundingClientRect().width,
            steps:[...row.querySelectorAll('button')].map(el=>el.getBoundingClientRect().width)
        }));
        assert(size.steps.length===2&&size.steps.every(n=>n>=38&&n<=48),JSON.stringify(size));
        assert(size.range>=90&&size.range>=size.panel*.42,JSON.stringify(size));
    };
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
    {
        await go('/sprites/#compare-sprite-colors');
        const study=one('[data-sprite-study]'),pick=study.locator('input'),images=study.locator('img');
        const colors=study.locator('.ss-colors output'),frame=study.locator('button[data-ss-frame]');
        assert.equal(await images.count(),6);
        await images.evaluateAll(xs=>Promise.all(xs.map(x=>x.decode())));
        assert.equal(await pick.inputValue(),'13');
        assert.deepEqual(await colors.allTextContents(),['208 172 31','187 155 30','208 172 31']);
        await snap('sprite-study',study);
        await frame.last().click();
        assert.equal(await frame.last().getAttribute('aria-pressed'),'true');
        assert(await images.last().isVisible());
        await study.locator('[data-ss-worst]').click();
        assert.equal(await pick.inputValue(),'17');
        assert.deepEqual(await colors.allTextContents(),['24 9 12','16 9 13','24 9 13']);
        await pick.press('Home');
        assert.equal(await pick.inputValue(),'1');
        await pick.press('ArrowRight');
        assert.equal(await pick.inputValue(),'2');
        const stage=study.locator('.ss-plane');
        const box=await stage.boundingBox();
        await stage.click({position:{x:box.width*.485,y:box.height*.396}});
        assert.equal(await pick.inputValue(),'13');
        const sources=['default','layers'].map(k=>JSON.parse(readFileSync('Validation/simulator/sprite-'+k+'.json')).comparison.observed.samples);
        const ref=JSON.parse(readFileSync('Validation/Fixtures/sprite-press/reference.json'));
        for(let i=0;i<6;i++){
            await frame.nth(i).click();
            assert.equal(await images.nth(i).getAttribute('src'),'/images/sprite-'+sources[0][i].frame+'.png');
            await pick.press('Home');
            for(let j=0;j<22;j++){
                const start=i*66+j*3,values=[ref.samples.slice(start,start+3),...sources.map(data=>data[i].pixels.slice(j*3,j*3+3))];
                assert.deepEqual(await colors.allTextContents(),values.map(row=>row.join(' ')));
                if(j<21)await pick.press('ArrowRight');
            }
        }
        await snap('sprite-mesh',study);
    }
    {
        await go('/cloth/#compare-the-meshes');
        const replay=one('[data-cloth]'),range=replay.locator('[data-scrub]');
        const canvas=replay.locator('[data-mesh]'),data=JSON.parse(readFileSync('Validation/simulator/cloth-50.json')).cloth.rows;
        const select=replay.locator('[data-sheet]'),loaded=replay.locator('[data-controls]:enabled');
        assert.equal(await select.inputValue(),'1');
        await loaded.waitFor();
        await snap('cloth',replay);
        for(const [j,row] of data.entries()){
            await select.selectOption(String(j));
            await loaded.waitFor();
            assert.equal(Number(await range.inputValue()),row.peakFrame);
            assert.equal(await replay.locator('[data-max]').textContent(),row.peakMm.toFixed(3)+' mm');
            assert((await canvas.getAttribute('aria-label')).includes('vertex '+row.peakVertex+'.'));
            await range.press('Home');
            assert.equal(await range.getAttribute('aria-valuetext'),'Frame 1 of 110');
            await replay.locator('button[data-peak]').click();
            assert.equal(await replay.locator('[data-surface=gap]').getAttribute('aria-pressed'),'true');
            assert.equal(Number(await range.inputValue()),row.peakFrame);
            assert(await replay.locator('[data-ramp]').isVisible());
        }
        await replay.locator('[data-orbit]').press('End');
        assert.equal(await replay.locator('[data-angle]').textContent(),'85°');
        await replay.locator('[data-surface=unity]').click();
        assert(!(await replay.locator('[data-ramp]').isVisible()));
        assert((await canvas.getAttribute('aria-label')).includes('unity view'));
        await range.press('Home');
        await replay.locator('[data-play]').click();
        await page.waitForFunction(()=>+document.querySelector('[data-cloth] [data-scrub]').value>1);
        await replay.locator('[data-surface=lens]').click();
        assert.equal(await replay.locator('[data-play]').textContent(),'Play');
        await replay.locator('button[data-peak]').click();
        await snap('cloth-gap',replay);
    }
    {
        const catalog=JSON.parse(readFileSync('Validation/unity67-library/results.json','utf8'));
        await go('/packages/');
        const panel=one('[data-trials]');
        const visible=panel.locator('details:not([hidden])');
        const search=panel.locator('input[name=q]');
        const status=panel.locator('select[name=result]');
        const library=panel.locator('select[name=library]');
        assert.equal(await visible.count(),catalog.editor.totals.total);
        const radio=value=>panel.locator('input[value="'+value+'"]');
        for(const [which,report] of [['player',catalog.player],['play',catalog.editor]]){
            await radio(which).check();
            for(const state of ['blocked','unavailable','matched','different']){
                await status.selectOption(state);
                const expected=report.rows.filter(r=>(r.blocked?'blocked':r.unavailable?'unavailable':r.matched?'matched':'different')===state);
                assert.equal(await visible.count(),expected.length);
                if(expected.length){
                    await visible.first().locator('summary').click();
                    assert(await visible.first().locator('.trial-detail').isVisible());
                    await snap('trial-'+which+'-'+state,panel);
                }else assert(await panel.locator('[data-empty]:visible').count());
            }
            await status.selectOption('');
        }
        await library.selectOption('TextMesh Pro');
        await search.fill('dropdown');
        assert.equal(await visible.count(),1);
        assert.equal(await visible.first().getAttribute('id'),'sample-tmp26');
        await visible.first().locator('summary').click();
        // The native details toggle event updates the shareable URL on
        // its next task. Reload that URL, including the expanded row.
        await page.waitForURL(url=>url.hash==='#sample-tmp26',{timeout:12000});
        assert.equal(new URL(page.url()).searchParams.get('library'),'TextMesh Pro');
        await page.reload();
        assert.equal(await visible.count(),1);
        assert(await one('#sample-tmp26 .trial-detail').isVisible());
        await radio('play').focus();
        await page.keyboard.press('ArrowLeft');
        assert(await radio('player').isChecked());
        assert.equal(await visible.count(),1);
        assert.equal(await visible.first().getAttribute('id'),'player-sample-tmp26');
        assert(await one('#player-sample-tmp26 .trial-detail').isVisible());
        assert.equal(new URL(page.url()).hash,'#player-sample-tmp26');
        assert.equal(new URL(page.url()).searchParams.get('library'),'TextMesh Pro');
        await one('#player-sample-tmp26 [data-other-run]').click();
        await one('#sample-tmp26 .trial-detail').waitFor();
        assert.equal(await search.inputValue(),'dropdown');
        assert.equal(await library.inputValue(),'TextMesh Pro');
        assert.equal(await visible.count(),1);
        await one('#sample-tmp26 [data-other-run]').click();
        await one('#player-sample-tmp26 .trial-detail').waitFor();
        assert.equal(await visible.count(),1);
        await search.fill('missing scene name');
        assert(await panel.locator('[data-empty]:visible').count());
        await panel.locator('[data-clear]').click();
        assert.equal(await visible.count(),84);
        assert.equal(new URL(page.url()).search,'');
        await go('/packages/#sample-tmp20');
        assert(await one('#sample-tmp20 .trial-detail').isVisible());
        assert(await radio('play').isChecked());
        await snap('packages',panel);
        await go('/packages/?result=blocked#player-sample-root');
        assert(await one('#player-sample-root .trial-detail').isVisible());
        await one('#player-sample-root [data-other-run]').click();
        assert(await one('#sample-root .trial-detail').isVisible());
        assert(await radio('play').isChecked());
        await page.goBack();
        assert(await one('#player-sample-root .trial-detail').isVisible());
    }
    {
        const benchmark=JSON.parse(readFileSync('Validation/parity.json','utf8'));
        const versions=Object.keys(benchmark.releases);
        const current=benchmark.version,previous=versions.at(-2);
        const chosen=one('#benchmark-release');
        const verifyScore=async v=>{
            const result=benchmark.releases[v];
            assert.equal(await chosen.inputValue(),v);
            assert.equal(await one('.parity [data-score]').textContent(),result.score+'%');
            assert.equal(await one('.parity-meter .met').count(),result.passed.length);
            assert.equal(await one('.parity-area [data-met=true]').count(),result.passed.length);
            const focus=Object.entries(benchmark.priorities[v]);
            assert.deepEqual(await one('[data-priorities] a').allTextContents(),focus.map(e=>e[1]));
            for(const [key] of focus){
                assert.equal(await one('[data-priorities] a[href="#check-'+key+'"]').count(),1);
                assert.equal(await one('#check-'+key).getAttribute('data-met'),'false');
            }
            assert.equal(await one('.parity-static [data-name-count]').textContent(),count(result.names)+' / '+count(benchmark.scope.names));
        };
        await go('/');
        const update=one('.release-row');
        assert.equal(await update.locator('.release').getAttribute('href'),'/releases/');
        assert((await update.textContent()).includes('v'+current));
        const feature=update.locator('.release-feature');
        assert.equal(await feature.getAttribute('href'),'/renderer-features/#split-a-camera-image');
        assert(await update.evaluate(el=>el.offsetHeight<60));
        await snap('landing');
        await feature.click();
        await one('#split-a-camera-image').waitFor();
        assert.equal(page.url(),origin+'/renderer-features/#split-a-camera-image');
        const split=one('[data-attachments]'),bars=split.locator('.pass-state:visible');
        assert.equal(await bars.count(),1);
        assert.equal(await bars.getAttribute('data-step'),'3');
        assert.equal(await bars.locator('.pass-bands i').count(),144);
        assert.equal(await bars.locator('.pass-caption b').textContent(),'72 of 72 pixels match');
        await snap('mrt-white',split);
        await split.getByRole('radio',{name:'Cyan'}).check();
        assert.equal(await bars.getAttribute('data-step'),'0');
        const rowColors=await bars.locator('.pass-bands').evaluateAll(rows=>rows.map(row=>
            Array.from(row.children,i=>i.style.backgroundColor)));
        assert.deepEqual(rowColors[0],Array(24).fill('rgb(0, 0, 0)'));
        for(let i=0;i<6;i+=2)assert.deepEqual(rowColors[i],rowColors[i+1]);
        assert.equal(rowColors[2].filter(v=>v==='rgb(0, 255, 0)').length,21);
        await snap('mrt-cyan',split);
        await go('/gpu/#inspect-a-compute-heatmap');
        const heat=one('[data-heatmap]'),picture=heat.locator('.pass-state:visible');
        await picture.waitFor();
        assert.equal(await picture.getAttribute('data-step'),'0');
        assert.equal(await picture.locator('svg').count(),2);
        let outliers=0;
        for(let k=0;k<4;k++){
            const size=heat.getByRole('radio').nth(k);
            if(k)await heat.getByRole('radio').nth(k-1).press('ArrowRight');
            assert(await size.isChecked());
            assert.equal(await picture.getAttribute('data-step'),String(k));
            const different=await picture.locator('.pass-values span').count();
            outliers+=different;
            assert.equal(await picture.locator('rect[stroke="#ffea43"]').count(),2*different);
            assert.equal(await picture.locator('.pass-caption b').textContent(),different+' of 96 pixels '+(different===1?'differs':'differ'));
            if(k===2)await snap('heatmap',heat);
        }
        assert.equal(outliers*4,JSON.parse(readFileSync('Validation/observations/furnace.json','utf8')).furnace.summary.reduce((n,r)=>n+r.missed,0));
        await go('/build/#trace-a-keyboard-edit');
        await one('#trace-a-keyboard-edit').waitFor();
        assert.equal(page.url(),origin+'/build/#trace-a-keyboard-edit');
        const keyboard=one('.keyboard-trace');
        const checkEdit=async(index,lengths,counts)=>{
            const step=keyboard.locator('.key-step:visible');
            assert.equal(await step.count(),1);
            assert(await keyboard.locator('input').nth(index).isChecked());
            assert.deepEqual(await step.locator('.key-lengths span').allTextContents(),lengths);
            assert.deepEqual(await step.locator('dd').allTextContents(),counts);
            assert.equal(await step.locator('.key-outcome b').textContent(),(index?'Restored':'Saved')+' · Lunación');
            await snap(index?'keyboard-cancel':'keyboard-submit',keyboard);
        };
        await checkEdit(1,['9','10','11','12','8'],['9','2','1']);
        await keyboard.getByRole('radio',{name:/Submit/}).check();
        await checkEdit(0,['5','6','7','8'],['4','1','1']);
        await keyboard.getByRole('radio',{name:/Submit/}).press('ArrowRight');
        await checkEdit(1,['9','10','11','12','8'],['9','2','1']);
        assert.equal(await keyboard.locator('a').getAttribute('href'),'/reports/palmtop.json');

        await go('/toolkit/#compare-panel-filters');
        await one('#compare-panel-filters').waitFor();
        assert.equal(page.url(),origin+'/toolkit/#compare-panel-filters');
        const panelFilters=one('[data-panel-samples][aria-busy="false"]');
        await panelFilters.waitFor();
        assert.match(await panelFilters.locator('[data-pixel-count]').textContent(),/^\d+ of 390 points match exactly$/);
        assert(await panelFilters.locator('[data-image="2"]').isEnabled());
        await snap('panel-filters',panelFilters);

        await go('/input/#follow-two-touches');
        await one('#follow-two-touches').waitFor();
        assert.equal(page.url(),origin+'/input/#follow-two-touches');
        const touches=one('[data-touch-trace]');
        const sample=touches.locator('input');
        await touches.locator('[data-comparison]').filter({hasText:'9 of 13 values equal'}).waitFor();
        const checkTouches=async(n,x,y,keys,contact)=>{
            assert.equal(await sample.inputValue(),String(n));
            assert.deepEqual(await touches.locator('[data-axis]').allTextContents(),[x,y]);
            assert.deepEqual(await touches.locator('.tc-center [data-held]').allTextContents(),keys);
            assert.equal(await touches.locator('[data-touch]').textContent(),contact?'Touch active':'Touch released');
            const equal={39:9,42:10,43:11,59:13,87:12,88:13}[n];
            assert.equal(await touches.locator('[data-comparison]').textContent(),equal+' of 13 values equal');
            assert.equal(await touches.locator('tbody tr[data-different]').count(),13-equal);
            assert(await touches.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
        };
        const idle='0.00, 0.00',right='-0.52, 0.63';
        await checkTouches(39,'-0.97, 0.00',right,[],true);
        await snap('touches',touches);
        await touches.locator('summary').click();
        assert.equal(await touches.locator('tbody tr').count(),13);
        assert.equal(await touches.locator('tbody tr').first().locator('td').first().textContent(),'-0.96874994');
        await touches.locator('summary').click();
        await touches.locator('[data-sample="43"]').click();
        await checkTouches(43,idle,right,[],true);
        await touches.locator('[data-prev]').click();
        await checkTouches(42,'-0.97, 0.00',right,[],true);
        assert.equal(await touches.locator('[data-anchor]').first().textContent(),'UI -161, -129');
        await touches.locator('select').selectOption({index:0});
        await checkTouches(42,'-0.97, 0.00',right,[],true);
        await touches.locator('[data-sample="59"]').click();
        await checkTouches(59,idle,idle,['A','B'],true);
        await touches.locator('[data-sample="87"]').click();
        await checkTouches(87,idle,'0.92, -0.40',['West'],false);
        await sample.press('ArrowRight');
        await checkTouches(88,idle,idle,[],false);
        await sample.press('End');
        assert(await touches.locator('[data-next]').isDisabled());
        await sample.press('Home');
        assert(await touches.locator('[data-prev]').isDisabled());
        await go('/hands/#trace-a-poke');
        await one('#trace-a-poke').waitFor();
        assert.equal(page.url(),origin+'/hands/#trace-a-poke');
        const poke=one('[data-poke]');
        await poke.locator('[role=status]').filter({hasText:'pointer down in both runs'}).waitFor();
        const eventCounts=async expected=>{
            for(const q of ['[data-player]','[data-lens]']){
                assert.deepEqual(await poke.locator(q+' b').allTextContents(),expected.split(''));
            }
        };
        await eventCounts('100');
        assert.equal(await poke.locator('[data-readout]').textContent(),'1 mm to surface');
        await poke.locator('[data-cue=select]').click();
        await eventCounts('000');
        assert.equal(await poke.locator('[data-contact]').textContent(),'Selected  ·  Pointer up');
        await poke.locator('input').press('ArrowRight');
        await eventCounts('100');
        await poke.locator('[data-cue=up]').click();
        await eventCounts('111');
        await poke.locator('[data-prev]').click();
        await eventCounts('100');
        assert.match(await poke.locator('[role=status]').textContent(),/Selection ended/);
        await poke.locator('[data-next]').click();
        await eventCounts('111');
        await poke.locator('[data-cue=down]').click();
        await snap('poke',poke);
        await poke.locator('select').selectOption('1');
        await eventCounts('111');
        assert.equal(await poke.locator('[data-readout]').textContent(),'0.5 mm to surface');
        await poke.locator('input').press('End');
        await eventCounts('111');
        assert(await poke.locator('[data-next]').isDisabled());
        await poke.locator('select').selectOption('2');
        await eventCounts('110');
        assert.match(await poke.locator('[role=status]').textContent(),/without a click/);
        await poke.locator('[data-cue=out]').click();
        await eventCounts('100');
        await snap('poke-ray',poke);
        await poke.locator('input').press('Home');
        await eventCounts('000');
        assert(await poke.locator('[data-prev]').isDisabled());
        await go('/playables/#inspect-a-timeline');
        await one('#inspect-a-timeline').waitFor();
        const chart=one('[data-timeline]');
        await chart.locator('p[role=status]').filter({hasText:'Player ·'}).waitFor();
        assert.equal(page.url(),origin+'/playables/#inspect-a-timeline');
        assert.equal(await chart.locator('[data-object] option').count(),12);
        const pose=chart.locator('[data-distance]');
        assert.match(await pose.textContent(),/^0\.64[0-9] mm$/);
        await chart.locator('[data-object]').selectOption({label:'Can'});
        await chart.locator('[data-child]').click();
        assert.equal(await chart.locator('output').textContent(),'418 / 660');
        assert.equal(await chart.locator('[data-active]').textContent(),'Active');
        await chart.locator('[data-back]').click();
        assert.equal(await chart.locator('[data-active]').textContent(),'Inactive');
        await chart.locator('[data-forward]').click();
        assert.equal(await chart.locator('[data-active]').textContent(),'Active');
        await chart.locator('[data-view]').selectOption('21');
        await chart.locator('[data-signal]').click();
        assert.equal(await chart.locator('output').textContent(),'601 / 660');
        assert.match(await chart.locator('[role=status]').textContent(),/Volume 10%/);
        await chart.locator('input').press('Home');
        assert(await chart.locator('[data-back]').isDisabled());
        await chart.locator('input').press('End');
        assert(await chart.locator('[data-forward]').isDisabled());
        await chart.locator('[data-object]').selectOption({label:'Table'});
        assert(await chart.locator('[data-peak]').isDisabled());
        await chart.locator('[data-object]').selectOption({label:'Player'});
        await chart.locator('[data-view]').selectOption('02');
        await chart.locator('[data-peak]').click();
        assert.match(await pose.textContent(),/^0\.64[0-9] mm$/);
        assert(!/NaN|Infinity/.test(await chart.innerText()));
        assert(await chart.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
        await go('/physics-core-2d/#compare-pinball');
        await one('#compare-pinball').waitFor();
        assert.equal(page.url(),origin+'/physics-core-2d/#compare-pinball');
        await go('/input/#run-the-unity-input-samples');
        await one('#run-the-unity-input-samples').waitFor();
        assert.equal(page.url(),origin+'/input/#run-the-unity-input-samples');
        for(const sample of ['readpad','directpad','mappedpad','playerpad']){
            const link=one('a[href="/reports/'+sample+'.json"]');
            assert(await link.first().isVisible(),sample);
            const report=JSON.parse(readFileSync('Validation/simulator/'+sample+'.json'));
            assert(report.signatureVerified&&report.errors===0&&report.packageBytes<=25000000,sample);
        }
        await go('/renderer-features/#compare-camera-passes');
        await one('#compare-camera-passes').waitFor();
        assert.equal(page.url(),origin+'/renderer-features/#compare-camera-passes');
        assert(await one('[data-pass-reader]').isVisible());
        await go('/projects/#compare-a-game-input');
        {
            const clock=one('[data-frame-clock]');
            await clock.waitFor();
            const c=selector=>clock.locator(selector);
            assert.equal(await c('option').count(),19);
            assert.equal(await c('[data-limit="60"]').getAttribute('aria-pressed'),'true');
            await c('select').selectOption('station04');
            const series=await clock.evaluate(root=>JSON.parse(root.querySelector('template').content.textContent));
            for(const [sample,limit]of [['station04',60],['matchtouch',30],['patterns',60],['warriors',30]]){
                await c('select').selectOption(sample);
                await c('[data-limit="'+limit+'"]').click();
                const {times}=series[sample][limit];
                const fps=times.length*1e6/times.reduce((a,b)=>a+b,0);
                const sorted=times.slice().sort((a,b)=>a-b);
                assert.equal(await c('[data-avg]').textContent(),fps.toFixed(2)+' fps');
                assert.equal(await c('[data-p95]').textContent(),(sorted[Math.ceil(.95*times.length)-1]/1000).toFixed(2)+' ms');
                assert.equal(await c('[data-late]').textContent(),times.filter(x=>x*30>1e6).length+' / '+times.length);
                const withinBudget=times.filter(v=>v*30>1e6).length*20<=times.length;
                assert.equal(await clock.evaluate(el=>el.classList.contains('met')),fps>=30&&withinBudget);
                const verify=async i=>assert.equal(await c('output').textContent(),'Frame '+(i+1)+' / '+times.length+' · '+(times[i]/1000).toFixed(2)+' ms');
                await c('input').focus();
                await c('input').press('Home');
                await verify(0);
                await c('input').press('ArrowRight');
                await verify(1);
                await c('input').press('End');
                await verify(times.length-1);
                await c('[data-slowest]').click();
                await verify(times.indexOf(sorted.at(-1)));
            }
            await c('[data-limit="60"]').click();
            await c('select').selectOption('station09');
            await c('.fc-plot').click({position:{x:12,y:14}});
            assert(Number(await c('input').inputValue())>1);
            assert(await clock.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.querySelector('svg').getBoundingClientRect().width>160));
            await snap('frame-times',clock);
        }
        {
            const root=one('[data-run-lab]'),part=name=>root.locator('[data-run-'+name+']');
            await part('plot').locator('circle.run-unity').waitFor();
            assert.equal(page.url(),origin+'/projects/#compare-a-game-input');
            assert.equal(await part('title').textContent(),'Frame 40');
            assert.equal(await part('count').textContent(),'6 / 118');
            assert.equal(await part('tab').first().getAttribute('aria-pressed'),'true');
            await root.locator('[data-run-tab="0"]').click();
            assert.equal(await part('title').textContent(),'Frame 60');
            assert.equal(await part('status').textContent(),'126');
            assert.equal(await part('count').textContent(),'13 / 44');
            const source=await root.evaluate(el=>JSON.parse(el.dataset.runLab));
            assert.deepEqual(source.map(x=>x.length),[44,28,26,118]);
            await part('frame').focus();
            await page.keyboard.press('End');
            assert.equal(await part('title').textContent(),'Frame 215');
            assert.equal(await part('next').isDisabled(),true);
            assert.equal(await part('player').textContent(),'8.28596, 4.90000');
            await root.locator('[data-run-tab="1"]').click();
            assert.equal(await part('title').textContent(),'Undo');
            assert.equal(await part('count').textContent(),'11 / 28');
            const steps=Number(await part('compare').textContent());
            await part('prev').click();
            assert.equal(Number(await part('compare').textContent()),steps+1);
            await part('next').click();
            assert.equal(await part('status').textContent(),'Yes');
            await root.locator('[data-run-tab="2"]').click();
            assert.equal(await part('compare').textContent(),'Match');
            await part('frame').focus();
            await page.keyboard.press('End');
            assert.equal(await part('lens').textContent(),'100 / 100');
            assert.equal(await part('title').textContent(),'Reset');
            await root.locator('[data-run-tab="3"]').click();
            assert.equal(await part('title').textContent(),'Frame 40');
            assert.equal(await part('player').textContent(),'9 / 0');
            assert.equal(await part('status').textContent(),'12');
            await part('frame').focus();
            await page.keyboard.press('End');
            assert.equal(await part('title').textContent(),'Frame 925');
            assert.equal(await part('count').textContent(),'118 / 118');
            assert.equal(await part('lens').textContent(),'0 / 5,600');
            assert.equal(await part('compare').textContent(),'Match');
            assert.equal(await part('status').textContent(),'10');
            await snap('match-recording');
            assert(await root.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
            await part('tab').first().click();
            await snap('game-input');
        }
        await go('/elements/#inspect-the-grid');
        {
            const grid=one('[data-card-lab]'),part=name=>grid.locator('[data-card-'+name+']');
            await part('map').locator('g').first().waitFor();
            assert.equal(page.url(),origin+'/elements/#inspect-the-grid');
            assert.equal(await part('player').textContent(),'238 × 45 at 0, 52');
            assert.equal(await part('map').locator('g').count(),5);
            await snap('elements',grid);
            const recorded=await grid.evaluate(el=>JSON.parse(el.dataset.cardLab));
            for(let pass=0;pass<2;pass++){
                await part('view').nth(pass).click();
                for(let index=0;index<5;index++){
                    await part('key').nth(index).click();
                    const [x,y,w,h]=recorded[0][pass].cards[index];
                    const expected=w+' × '+h+' at '+x+', '+y;
                    assert.equal(await part('name').textContent(),'Card '+'ABCDE'[index]);
                    assert.equal(await part('player').textContent(),expected);
                    assert.equal(await part('lens').textContent(),expected);
                    assert.equal(await part('diff').textContent(),'0 pt');
                    const box=part('map').locator('g[data-chosen=true] rect');
                    assert.deepEqual(await box.evaluate(el=>['x','y','width','height'].map(k=>Number(el.getAttribute(k)))),[x,y,w,h]);
                }
            }
            await part('map').locator('g').nth(1).click();
            assert.equal(await part('lens').textContent(),'264 × 45 at 0, 52');
            await part('key').nth(2).focus();
            await page.keyboard.press('Enter');
            assert.equal(await part('lens').textContent(),'90 × 97 at 270, 52');
        }
        await go('/jobs/#find-the-nearest-target');
        {
            const lab=one('[data-seek-lab]'),pick=name=>lab.locator('[data-seek-'+name+']');
            await pick('map').locator('.seek-dot').first().waitFor();
            assert.equal(page.url(),origin+'/jobs/#find-the-nearest-target');
            assert.equal(await pick('stage').inputValue(),'4');
            assert.equal(await pick('index').locator('option').count(),20);
            assert.equal(await pick('map').locator('.seek-dot').count(),20);
            assert.equal(await pick('map').locator('.seek-gem').count(),36);
            const samples=[1,2,3,30,60,90,120,150,180];
            await snap('jobs',lab);
            const data=await lab.evaluate(node=>JSON.parse(node.dataset.seekLab));
            for(const stage of [1,2,3,4]){
                const current=data[stage-1];
                await pick('stage').selectOption(String(stage));
                assert.equal(await pick('proof').getAttribute('href'),'/reports/seek'+stage+'.json');
                assert.equal(await pick('stats').textContent(),stage===1?'504 positions compared':'3600 / 3600 exact matches');
                assert.equal(await pick('map').locator('.seek-edge').count(),stage===1?0:20);
                await pick('step').press('Home');
                assert(await pick('prev').isDisabled());
                const who=stage===1?19:20-stage;
                await pick('index').selectOption(String(who));
                for(const [index,frame] of samples.entries()){
                    if(index===1)await pick('next').click();
                    else if(index>1)await pick('step').press('ArrowRight');
                    assert.equal(await pick('at').textContent(),'Frame '+frame+' / 180');
                    assert.equal(await pick('step').getAttribute('aria-valuetext'),'Frame '+frame);
                    const [actual,points,hits]=current.snapshots[index];
                    assert.equal(actual,frame);
                    assert.equal(points.length,56);
                    const [x,y]=points[who];
                    assert.equal(await pick('coords').textContent(),'Seeker '+(who+1)+' · '+x.toFixed(1)+', '+y.toFixed(1)+' m');
                    const dist=q=>Math.hypot(x-q[0],y-q[1]);
                    if(stage>1){
                        const target=hits[who];
                        assert(target>=20&&target<56);
                        const d=dist(points[target]);
                        assert(d-Math.min(...points.slice(20).map(dist))<.0005);
                        assert.equal(await pick('distance').textContent(),d.toFixed(2)+' m to target');
                        assert.equal(await pick('map').locator('.seek-gem.chosen').count(),1);
                    }else assert.equal(await pick('distance').textContent(),'Actor positions only');
                    assert(!await pick('map').evaluate(el=>/NaN|Infinity|undefined/.test(el.outerHTML)));
                }
                assert(await pick('next').isDisabled());
                await pick('prev').click();
                assert.equal(await pick('at').textContent(),'Frame 150 / 180');
            }
        }
        await go('/xr-examples/#follow-the-hands');
        const xr=one('[data-xr-lab]'),field=name=>xr.locator('[data-xr-'+name+']');
        await field('map').locator('path').first().waitFor();
        assert.equal(page.url(),origin+'/xr-examples/#follow-the-hands');
        assert.equal(await field('selected').inputValue(),'08');
        assert.equal(await field('values').locator('div').count(),2);
        await snap('xr-claw',xr);
        const ids=await field('selected').locator('option').evaluateAll(xs=>xs.map(x=>x.value));
        assert.deepEqual(ids.sort(),['01','02','03','04','08','09']);
        let checks=0;
        for(const id of ids){
            const proof='/reports/station'+id+'.json';
            const {comparison}=JSON.parse(readFileSync(join(root,proof)));
            await field('selected').selectOption(id);
            assert.equal(await field('proof').getAttribute('href'),proof);
            for(const [view,horizontal,vertical] of [['side','Forward','Up'],['top','Right','Forward'],['front','Right','Up']]){
                await field('plane').selectOption(view);
                const labels=await field('map').locator('text').allTextContents();
                assert.deepEqual(labels.slice(0,2),['↑ '+vertical,horizontal+' →']);
            }
            await field('step').press('Home');
            assert(await field('prev').isDisabled());
            for(const [,order,frame,label] of comparison.checks){
                if(order===2)await field('next').click();
                else if(order>2)await field('step').press('ArrowRight');
                assert.equal(await field('title').textContent(),label);
                assert.equal(await field('index').textContent(),'Check '+order+' of '+comparison.checks.length);
                assert.equal(await field('map').locator('text').last().textContent(),'Frame '+frame);
                const invalid=await field('map').evaluate(node=>/NaN|Infinity|undefined/.test(node.outerHTML));
                assert(!invalid);
                const hands=await field('values').locator('div').allTextContents();
                assert.equal(hands.length,new Set(comparison.input.filter(r=>r[0]<=frame).map(r=>r[1])).size);
                checks++;
            }
            assert(await field('next').isDisabled());
            await field('prev').click();
            assert.equal(await field('step').inputValue(),String(comparison.checks.length-1));
            await snap('xr-'+id,xr);
        }
        assert.equal(checks,65);
        await go('/games/');
        const game=one('[data-game-lab]');
        await game.locator('.gl-gem.gl-here').waitFor();
        assert.equal(page.url(),origin+'/games/');
        assert.equal(await game.locator('[data-run] option').count(),6);
        assert.equal(await game.locator('[data-track] option:checked').textContent(),'Ball');
        assert.match(await game.locator('[data-progress]').textContent(),/3–0.*Won/);
        await game.locator('[data-prev]').click();
        assert.match(await game.locator('[data-count]').textContent(),/Step 13 \/ 14/);
        await game.locator('[data-next]').click();
        assert(await game.locator('[data-next]').isDisabled());
        await game.locator('[data-run]').selectOption({label:'Roguelike'});
        assert.equal(await game.locator('[data-game-json]').getAttribute('href'),'/reports/merchant.json');
        await game.locator('[data-track]').selectOption({label:'Door'});
        assert.match(await game.locator('[data-progress]').textContent(),/Door inactive/);
        await game.locator('[data-track]').selectOption({label:'Adventurer'});
        await snap('game-runs',game);
        const recorded=game.locator('[data-reference]');
        const before=await game.locator('[data-count]').textContent();
        const original=await game.locator('[data-errors]').textContent();
        assert.match(await game.locator('[data-baseline]').textContent(),/Editor/);
        assert.equal(await game.locator('[data-compare]').getAttribute('data-match'),'false');
        await recorded.selectOption('player');
        assert.match(await game.locator('[data-accuracy]').textContent(),/^73 \/ 73 /);
        assert.equal(await game.locator('[data-game-json]').getAttribute('href'),'/reports/sequence.json');
        assert.equal(await game.locator('[data-count]').textContent(),before);
        assert.equal(await game.locator('[data-track] option:checked').textContent(),'Adventurer');
        assert.match(await game.locator('[data-baseline]').textContent(),/Player/);
        assert.equal(await game.locator('[data-compare]').getAttribute('data-match'),'true');
        assert.notEqual(await game.locator('[data-errors]').textContent(),original);
        await recorded.selectOption('editor');
        assert.equal(await game.locator('[data-errors]').textContent(),original);
        assert.equal(await game.locator('[data-game-json]').getAttribute('href'),'/reports/merchant.json');
        await game.locator('[data-frame]').press('Home');
        assert(await game.locator('[data-prev]').isDisabled());
        assert.match(await game.locator('[data-count]').textContent(),/Step 1 \/ 14/);
        await go('/multiplayer/');
        const lab=one('[data-camera-lab]');
        await lab.locator('[data-view-errors] .cl-view').first().waitFor();
        assert.equal(page.url(),origin+'/multiplayer/');
        assert.equal(await lab.locator('[data-view-errors] .cl-view').count(),2);
        assert.equal(await lab.locator('[data-shot] option').count(),20);
        assert.equal(await lab.locator('[data-camera-data]').getAttribute('href'),'/reports/cameras16.json');
        assert.equal(await lab.locator('[data-color=B]').count(),16);
        await lab.locator('[data-layout="5"]').click();
        assert.equal(await lab.locator('[data-color=B]').count(),0);
        for(let k=0;k<8;k++){
            await lab.locator('[data-layout="'+k+'"]').click();
            const boards=await lab.locator('[data-board]').allTextContents();
            assert.equal(boards[0].length,32);
            assert.equal(boards[0],boards[1]);
        }
        await lab.locator('[data-layout="4"]').click();
        await lab.locator('[data-shot]').selectOption('3');
        await lab.locator('[data-moment="0"]').click();
        assert.equal(await lab.locator('[data-moment="0"]').getAttribute('aria-pressed'),'true');
        assert.equal(await lab.locator('[data-camera-data]').getAttribute('href'),'/reports/cameras03.json');
        assert.equal(await lab.locator('[data-view-errors] .cl-view').count(),3);
        assert(await lab.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
        const reference=lab.locator('[data-cameras-source]');
        await reference.selectOption('player');
        assert.equal(await lab.locator('[data-shot]').inputValue(),'3');
        assert.equal(await lab.locator('[data-moment="0"]').getAttribute('aria-pressed'),'true');
        assert.equal(await lab.locator('[data-camera-data]').getAttribute('href'),'/reports/relay.json');
        assert.match(await lab.locator('[data-cameras-ok]').textContent(),/^20 \/ 20 /);
        await lab.locator('[data-moment="2"]').click();
        const lateUpdate=lab.locator('[data-view-errors] .cl-view').filter({hasText:'Late Update Brain'});
        assert.match(await lateUpdate.textContent(),/3\.91 mm/);
        assert.match(await lateUpdate.textContent(),/0\.008°/);
        assert.equal(await lateUpdate.locator('strong').getAttribute('data-match'),'true');
        await reference.selectOption('shots');
        assert.equal(await lab.locator('[data-camera-data]').getAttribute('href'),'/reports/cameras03.json');
        await lab.locator('[data-shot]').selectOption('16');
        await lab.locator('[data-moment="2"]').click();
        await snap('camera-lab',lab);
        const timings=page.getByRole('region',{name:'Gameplay frame times'});
        assert.equal(await timings.getByRole('row').count(),3);
        await timings.evaluate(node=>{node.scrollLeft=node.scrollWidth});
        assert(await timings.evaluate(node=>node.scrollLeft+node.clientWidth>=node.scrollWidth-1));
        await go('/touch/#run-the-unity-touch-samples');
        await one('.touch-cadence').waitFor();
        assert.equal(page.url(),origin+'/touch/#run-the-unity-touch-samples');
        assert.equal(await one('.touch-cadence tbody tr').count(),5);
        assert(await one('.touch-cadence').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
        assert(await one('.touch-cadence tr:first-child .touch-tail').evaluate(el=>el.getBoundingClientRect().width>=35));
        await snap('touch-cadence',one('.touch-cadence'));
        await go('/video/#fit-a-video');
        await one('[data-movie-fit]').waitFor();
        await go('/cameras/#track-markers-in-a-camera');
        {
            const diagram=one('[data-lookout]');
            await diagram.waitFor();
            const states=[
                [0,128,128,128,128],
                [1,128,129,130,3],
                [1,0,1,2,3],
                [0,1,2,3,3],
                [0,129,130,130,130]
            ];
            const step=i=>diagram.locator('[data-view-step="'+i+'"]');
            const inspect=i=>diagram.locator('[data-depth="'+i+'"]');
            assert.equal(await step(1).getAttribute('aria-pressed'),'true');
            assert.equal(await inspect(4).getAttribute('aria-pressed'),'true');
            for(const [i,values] of states.entries()){
                if(i===2){await step(i).focus();await page.keyboard.press('Enter')}
                else await step(i).click();
                assert.equal(await step(i).getAttribute('aria-pressed'),'true');
                assert.equal(await diagram.locator('.lc-visible').count(),values.filter(k=>k&128).length);
                for(const [j,n] of values.entries()){
                    await inspect(j).click();
                    const expected=(n&128?'Visible':'Hidden')+' · band '+(n&127);
                    assert.deepEqual(await diagram.locator('[data-reading]').allTextContents(),[expected,expected]);
                    assert.equal(await diagram.locator('.lc-selected').getAttribute('data-sphere'),String(j));
                    assert.equal(await diagram.locator('[aria-pressed=true]').count(),2);
                }
                assert.ok(await diagram.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&
                    Array.from(el.querySelectorAll('button')).every(b=>b.scrollWidth<=b.clientWidth+1)));
                if(i===1||i===3)await snap(i===1?'lookout':'lookout-pan',diagram);
            }
            await step(1).click();
            await diagram.locator('[data-sphere="3"]').click();
            assert.match(await diagram.locator('[data-detail]').textContent(),/exactly on the band boundary/);
        }
        await go('/requests/#inspect-a-response-after-completion');
        {
            const trace=one('[data-protocol]');
            await trace.waitFor();
            const field=key=>trace.locator('[data-'+key+']');
            const examples=[
                ['final','before','after',11,'200 · Success','a,b','0','5'],
                ['empty','before','null',11,'200 · Success','null','null','null'],
                ['redirect','before','after',11,'200 · Success','a,b','0','5'],
                ['reject','before','after',11,'422 · ProtocolError','a,b','0','5'],
                ['body','before','after',3,'200 · Success','a,b','3','5']
            ];
            for(const [i,[path,start,end,size,code,...values]] of examples.entries()){
                const button=trace.locator('[data-case="'+i+'"]');
                if(i===2){await button.focus();await page.keyboard.press('Enter')}
                else await button.click();
                assert.equal(await trace.locator('[aria-pressed=true]').count(),1);
                assert.equal(await button.getAttribute('aria-pressed'),'true');
                assert.equal(await field('route').textContent(),(i===4?'PUT':'GET')+' /trailers/'+path);
                assert.equal(await field('code').textContent(),code);
                assert.equal(await field('header').textContent(),start);
                assert.equal(await field('trailer').textContent(),end);
                assert.equal(await field('size').textContent(),size+' bytes');
                for(const key of ['unity','lens'])assert.deepEqual(await field(key).allTextContents(),values);
                assert(await trace.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
                if(i===0||i===3)await snap(i?'trailers-error':'trailers',trace);
            }
        }
        await go('/interactions/#follow-a-press-through-two-interactions');
        {
            const record=one('[data-action-record]');
            await record.waitFor();
            const select=key=>record.locator('[data-'+key+']');
            const check=async(time,title,value)=>{
                assert.equal(await select('clock').textContent(),time+' ms');
                assert.equal(await select('state').textContent(),title);
                assert.equal(await select('unity').textContent(),value);
                assert.equal(await select('lens').textContent(),value);
                assert(await record.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
            };
            await check(160,'Hold takes over','Hold 74%');
            await checkScrubber(record);
            await snap('tap-hold',record);
            await action(record,'Quick tap');
            await check(80,'Tap performed','Tap fired');
            await action(record,'Hold');
            await check(180,'Hold performed','Hold fired');
            await action(record,'Trigger');
            await check(180,'Only the action is pressed','75% · down / up');
            await select('next').click();
            await check(200,'Both pressed','100% · down / down');
            await action(record,'Double tap');
            await check(280,'Double tap performed','Performed');
            await action(record,'Expired');
            await check(640,'Second tap expired','Waiting');
            await action(record,'Stick sweep');
            await check(120,'Outside the sector','1 of 4 active');
            await action(record,'Return');
            await check(160,'Back in the sector','3 of 4 active');
            await snap('stick-sweep',record);
            await action(record,'From east');
            await check(340,'Entered from the east','1 of 4 active');
            const timeline=record.locator('input');
            await timeline.press('Home');
            assert(await select('prev').isDisabled());
            await timeline.press('End');
            assert(await select('next').isDisabled());
            await action(record,'Shared button');
            await check(220,'Two actions share priority','2 in map · clone on');
            assert.equal(await select('record-source').getAttribute('href'),'/reports/shortcut.json');
            await action(record,'All four');
            await check(640,'All four actions fired','4 in map · clone on');
            await snap('shortcuts',record);
            await action(record,'Two bindings');
            await check(120,'Two controls, two actions','2 of 4 fired');
            await action(record,'New value');
            await check(200,'Glow gets the next change','1 of 4 fired');
            await timeline.press('End');
            assert.equal(await select('clock').textContent(),'780 ms');
            await action(record,'Tap or hold');
            await check(160,'Hold takes over','Hold 74%');
            assert.equal(await select('record-source').getAttribute('href'),'/reports/interactionqueue.json');
        }
        await go('/input/#follow-a-drag-through-ugui');
        {
            const panel=one('[data-pointer-record]');
            const current=panel.locator('[data-event]');
            const event=async(title,value)=>{
                assert.equal(await current.textContent(),title);
                for(const k of ['unity','lens'])assert.equal(await panel.locator('[data-'+k+']').textContent(),value);
                assert(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
            };
            await event('OnDrop','Hit B · Drag A');
            await checkScrubber(panel);
            await snap('pointer-drop',panel);
            await panel.locator('[data-prev]').click();
            await event('OnPointerUp','Hit B · Drag A');
            await action(panel,'Two touches');
            assert.equal(await panel.locator('[data-contacts] span').count(),2);
            await event('OnDrag','Hit A · Drag A');
            await action(panel,'Click');
            await event('OnPointerClick','Hit A · Drag A');
            await action(panel,'Outside');
            await event('OnPointerUp','Hit none · Drag B');
            await action(panel,'New touch');
            await event('OnPointerDown','Hit B · Drag none');
            assert.match(await panel.locator('[data-owner]').innerText(),/Touch 5 .*Panel ID 1$/);
            await panel.locator('input').press('Home');
            assert(await panel.locator('[data-prev]').isDisabled());
            await panel.locator('input').press('End');
            assert(await panel.locator('[data-next]').isDisabled());
        }
        await go('/packages/#compare-the-scenes');
        await one('[data-trials]').waitFor();
        assert.equal(await page.locator('[data-trials] [data-scene]').count(),168);
        await go('/asset-bundles/#follow-a-prefab-through-a-load');
        {
            const panel=one('[data-gantry]');
            await panel.waitFor();
            const steps=panel.locator('[data-g-step]');
            assert.equal(await steps.count(),6);
            const x=['0.000','0.625','0.875','0.875','0.000','0.375'];
            for(let i=0;i<6;i++){
                if(i===3){
                    await steps.nth(i).focus();
                    await page.keyboard.press('Enter');
                }else await steps.nth(i).click();
                assert.equal(await steps.nth(i).getAttribute('aria-pressed'),'true');
                assert.equal(await panel.locator('[aria-pressed=true]').count(),1);
                assert.equal(await panel.locator('[data-g-position]').textContent(),'Local X  '+x[i]);
                assert.equal(await panel.locator('[data-g-hit]').getAttribute('visibility'),[0,1,4].includes(i)?'visible':'hidden');
                assert.deepEqual(await panel.locator('[data-g-count]').allTextContents(),
                    i===3?['1','2','1','1']:['1','1','0','1']);
                if(i===1)await snap('gantry',panel);
            }
            assert.equal(await panel.locator('[data-g-delivery]').textContent(),'3 / 3 units');
            assert.equal(await panel.locator('[data-g-name]').textContent(),'Clone B / Sign');
            await snap('gantry-peer',panel);
        }
        await go('/text-input/#inspect-the-font-pages');
        {
            const demo=one('[data-atlas]');
            const active=demo.locator('[data-sheet]:visible');
            const status=active.locator('[role=status]');
            assert.match(await status.textContent(),/Slot 1 uses page 1/);
            assert.equal(await active.locator('[data-letter]').count(),20);
            const grow=demo.locator('[data-length="1"]');
            await grow.focus();
            await page.keyboard.press('Enter');
            assert.equal(await active.locator('[data-letter]').count(),35);
            assert.match(await status.textContent(),/Slot 1 uses page 3/);
            const letter=active.locator('[data-letter]');
            const chosen=active.locator('[data-letter][aria-current=true]');
            const picked=active.locator('[data-cell].picked text');
            const verifyLetter=async(index,expected)=>{
                assert.equal(await chosen.count(),1);
                assert.equal(await chosen.getAttribute('data-index'),String(index));
                assert.equal(await chosen.textContent(),expected);
                assert.equal(await picked.textContent(),expected);
                assert.equal(await active.locator('[data-letter][tabindex="0"]').count(),1);
                const v=+await chosen.getAttribute('data-vertex');
                const actual=(await status.textContent()).replaceAll('\u00a0',' ');
                assert(actual.includes(expected+' spans vertices '+v+'–'+(v+3)));
                assert(actual.includes('UV ('));
                for(const x of (await chosen.getAttribute('data-rect')).split(','))assert(actual.includes(x));
            };
            await letter.nth(0).click();
            await page.keyboard.press('ArrowRight');
            await verifyLetter(1,'B');
            await page.keyboard.press('End');
            await verifyLetter(34,'C');
            await page.keyboard.press('ArrowLeft');
            await verifyLetter(33,'D');
            await page.keyboard.press('Home');
            await verifyLetter(0,'A');
            await active.locator('figure:visible [data-cell="2"]').click();
            await verifyLetter(2,'X');
            await snap('atlas-letter',demo);
            for(let i=0;i<6;i++){
                await active.locator('[data-slot]').nth(i).click();
                const cells=active.locator('figure:visible text');
                const letters=active.locator('[data-letter].selected');
                assert(await cells.count()>0);
                assert.deepEqual(await cells.allTextContents(),await letters.allTextContents());
                assert.equal(await active.locator('button[aria-pressed=true]').count(),1);
            }
            await demo.locator('[data-length="0"]').click();
            assert.match(await status.textContent(),/Slot 3 uses page 3/);
        }
        await go('/physics/#inspect-the-2d-measurements');
        {
            const crane=one('[data-port-replay]'),at=key=>crane.locator('[data-'+key+']');
            const choose=async stem=>{
                await crane.locator('[data-crane="'+stem+'"]').click();
                await crane.locator('[data-crane="'+stem+'"][aria-pressed="true"]:enabled').waitFor();
                assert.equal(await crane.locator('[data-crane][aria-pressed="true"]').count(),1);
                assert.equal(await at('port-file').getAttribute('href'),'/reports/'+stem+'-motion.json');
            };
            const time=async value=>assert.equal(await at('time').textContent(),value+' s');
            const calls=async order=>assert.equal(await at('summary').textContent(),
                'Delivered · Mint guide · Callbacks '+order+' · Step 9');
            await at('drop').click();
            await choose('port-clone');
            await time('2.36');
            await calls('02 → 01');
            assert.equal(await at('drop').textContent(),'Replay drop');
            assert.equal(await at('unity-pose').getAttribute('opacity'),'1');
            const [scene,copy]=['port','port-clone'].map(key=>JSON.parse(readFileSync('Validation/'+key+'-motion.json')));
            const checkDrop=async (trace,ms=trace.comparison.largestAtMs)=>{
                const row=trace.rows.find(r=>r.t===ms);
                await time((ms/1000).toFixed(2));
                const format=v=>v===0?'0':v<.001?'<0.001':v.toFixed(3);
                assert.equal(await at('gap').textContent(),format(row.errorMm)+' mm');
                assert.equal(await at('angle-gap').textContent(),format(row.angleErrorDegrees)+'°');
            };
            await at('largest-gap').click();
            await checkDrop(copy);
            const ghost=await at('unity-pose').getAttribute('transform');
            await choose('port');
            await checkDrop(scene,copy.comparison.largestAtMs);
            assert.notEqual(await at('unity-pose').getAttribute('transform'),ghost);
            await at('largest-gap').click();
            await checkDrop(scene);
            await choose('port-clone');
            await checkDrop(copy,scene.comparison.largestAtMs);
            await choose('port');
            await crane.locator('[data-at="2360"]').click();
            await calls('01 → 02');
            await at('release').press('ArrowLeft');
            await time('2.34');
            assert.match(await at('summary').textContent(),/^Missed/);
            await choose('port-clone');
            await time('2.34');
            await at('release').press('ArrowRight');
            await calls('02 → 01');
            await snap('port-pair',crane);
        }
        {
            const poses=one('[data-pose-study]');
            await poses.waitFor();
            const panel=JSON.parse(readFileSync('Validation/planar-player.json','utf8'));
            const names=panel.results.map(r=>r.name);
            const select=poses.locator('[data-pose-scene]'),step=poses.locator('[data-pose-step]');
            assert.deepEqual(await select.locator('option').allTextContents(),names);
            assert.equal(await select.inputValue(),String(names.indexOf('CircleCollider2D')));
            assert.equal(await step.inputValue(),'10');
            assert.equal(await poses.locator('[data-pose-a]').textContent(),'8.63 mm');
            assert.equal(await poses.locator('[data-pose-time]').textContent(),'Step 100 · 2.00 s');
            const checkAxis=async()=>{
                const labels=await poses.locator('[data-pose-bars] span').evaluateAll(items=>items
                    .filter(el=>getComputedStyle(el).visibility==='visible')
                    .map(el=>el.getBoundingClientRect().toJSON()));
                assert(labels.length>=6);
                for(const [i,label] of labels.entries()){
                    assert(label.height<16&&label.left>=0&&label.right<=width);
                    if(i)assert(labels[i-1].right<=label.left);
                }
            };
            await checkAxis();
            await snap('physics-player',poses);
            await poses.locator('[data-comparison="1"]').click();
            assert.equal(await poses.locator('[data-pose-a]').textContent(),'0 mm');
            assert.equal(await poses.locator('[data-pose-b]').textContent(),'25.03 mm');
            assert(await poses.locator('[data-pose-b]').evaluate(el=>el.classList.contains('is-over')));
            await step.press('Home');
            assert.equal(await step.inputValue(),'0');
            assert.equal(await step.getAttribute('aria-valuetext'),'Step 1 · 0.02 s');
            await poses.locator('[data-pose-peak]').click();
            assert.equal(await step.inputValue(),'10');
            await poses.locator('[data-dimension="1"]').click();
            assert.equal(await poses.locator('[data-pose-limit]').textContent(),'1°');
            assert.equal(await poses.locator('[data-pose-b]').textContent(),'2.42°');
            await select.selectOption({label:'RelativeJoint2D_AngularOffset'});
            assert.equal(await poses.locator('[data-pose-b]').textContent(),'164.84°');
            await snap('physics-variation',poses);
            await select.selectOption({label:'CompositeCollider2D_Stacked'});
            await poses.locator('[data-comparison="0"]').click();
            await poses.locator('[data-pose-bars]').click();
            assert.equal(await step.inputValue(),'5');
            await checkAxis();
            assert.equal(await poses.locator('[data-pose-bars] .is-current span').textContent(),'50');
        }
        await go('/#how-it-works');
        const summary=one('#how-it-works');
        assert.equal(await summary.locator('.pathways h3').count(),3);
        const run=benchmark.releases[current];
        assert.equal((await summary.locator('a.stage-check').textContent()).trim(),
            'Benchmark · '+run.passed.length+' of '+benchmark.total+' checks ('+run.score+'%)');
        await snap('how-it-works',summary);
        await summary.locator('a.stage-check').click();
        await chosen.waitFor();
        await verifyScore(current);
        await snap('parity',one('[data-parity]'));
        const first=Object.keys(benchmark.priorities[current])[0];
        if(first){
            await one('[data-priorities] a').first().click();
            await one('#check-'+first).waitFor();
            assert.equal(new URL(page.url()).hash,'#check-'+first);
            await page.reload({waitUntil:'load'});
            await one('#check-'+first).waitFor();
            await one('#check-'+first).locator('..').locator('..').locator('summary').click();
        }
        await chosen.selectOption(previous);
        assert.equal(new URL(page.url()).hash,'');
        await verifyScore(previous);
        const record=one('[data-case=grab]');
        await record.locator('..').locator('..').locator('summary').click();
        const links=record.locator('a');
        assert.ok((await links.first().getAttribute('href')).includes(benchmark.releases[previous].source));
        await page.reload({waitUntil:'load'});
        await verifyScore(previous);
        await one('[data-gaps]').click();
        assert.equal(await one('[data-case]:visible').count(),benchmark.total-benchmark.releases[previous].passed.length);
        assert.equal(await one('[data-met=true]:visible').count(),0);
        await chosen.selectOption(current);
        await verifyScore(current);
        assert.equal(await one('[data-case]:visible').count(),benchmark.total-benchmark.releases[current].passed.length);
        await one('[data-theme]').first().click();
        await snap('parity-open',one('[data-parity]'));
        await one('[data-theme]').first().click();
        await one('[data-gaps]').click();
        await one('[data-release-link]').click();
        await one('#v-'+current.replaceAll('.','-')+'[open]').waitFor();
        await one('#v-0-1-0 summary').click();
        await one('#v-0-1-0 a[href^="/benchmark/"]').click();
        await chosen.waitFor();
        await verifyScore('0.1.0');
        await go('/benchmark/?v=unknown');
        await verifyScore(current);
    }
    await go('/local-assets/');
    {
        const shelf=one('[data-shelf]');
        await shelf.waitFor();
        for(const [index,names] of ['Apple, Berry, Cedar','Berry','Apple, Berry','Apple, Berry','Berry, Cedar'].entries()){
            const select=one('[data-merge="'+index+'"]');
            if(index===1){
                await select.focus();
                await page.keyboard.press('Enter');
            }else await select.click();
            assert.equal(await select.getAttribute('aria-pressed'),'true');
            assert.equal(await one('[data-merge][aria-pressed="true"]').count(),1);
            for(const host of [0,1])assert.equal(await one('[data-shelf] [data-host="'+host+'"]').textContent(),names);
            assert.equal((await one('[data-shelf] .shelf-found b').allTextContents()).join(', '),names);
            assert.ok(await shelf.evaluate(el=>el.scrollWidth<=el.clientWidth+1 &&
                Array.from(el.querySelectorAll('button, .shelf-item')).every(k=>k.scrollWidth<=k.clientWidth+1)));
            if(index===1)await snap('local-labels',shelf);
        }
    }

    await one('article a[href="/bindings/unityengine-addressableassets/"]').click();
    await one('article a[href="/local-assets/"]').first().waitFor();
    assert.ok(await one('article a[href*="com.unity.addressables@4.2/"]').count());
    await one('article a[href="/local-assets/"]').first().click();
    await one('article a[href="/api/buildoptions/#addressableKeys"]').click();
    await one('#addressableKeys').first().waitFor();
    await go('/touch/#identify-the-sending-hand');
    await one('article a[href="/api/spatialinput/#TryGetSource"]').click();
    await one('#TryGetSource').first().waitFor();
    await go('/start/');
    await snap('start');
    await one('article .actions a[href="/arcade/"]').click();
    await one('a.btn[href*="/downloads/polyspecs-arcade-"]').waitFor();
    await snap('starter');
    await go('/install/');
    await snap('install');
    {
        await one('footer a[href="/downloads/"]').click();
        const downloads=one('article .dl-list');
        await downloads.waitFor();
        const versionKit=JSON.parse(readFileSync(join(root,'downloads/packages.json'),'utf8'));
        const input=one('[data-verify-files] input'),feedback=one('#dl-result');
        const files=[versionKit.starter.file,versionKit.bundle,...versionKit.packages.map(p=>p.file)];
        assert.deepEqual(await downloads.locator('a[download]').evaluateAll(a=>a.map(t=>t.getAttribute('href'))),
            files.slice(0,2).map(n=>'/downloads/'+n));
        await snap('downloads',downloads);
        const pkg=files[4],binary=readFileSync(join(root,'downloads',pkg));
        await input.setInputFiles({name:'renamed.tgz',mimeType:'application/gzip',buffer:binary});
        await one('#dl-result[data-status="verified"]').waitFor();
        assert.equal(await feedback.textContent(),'Verified · '+pkg);
        await snap('downloads-check',one('[data-verify-files]'));
        binary[0]^=1;
        await input.setInputFiles({name:pkg,mimeType:'application/gzip',buffer:binary});
        await one('#dl-result[data-status="retry"]').waitFor();
        assert.match(await feedback.textContent(),/digest differs/);
        await input.setInputFiles({name:pkg,mimeType:'application/gzip',buffer:Buffer.from([0x01])});
        assert.match(await feedback.textContent(),/size differs/);
        await one('article details summary').first().click();
        await snap('downloads-packages');
        await one('article .dl-choice a[href="/install/"]').click();
        await one('article a[href="/archive/"]').waitFor();
    }
    await one('article a[href="/archive/"]').click();
    await one('.archive-row[open]').waitFor();
    await snap('archive');
    await one('[data-filter]').fill('world-space forms');
    assert.equal(await one('.archive-row:visible').count(),1);
    await one('#v-0-2-0 summary').click();
    const old=one('#v-0-2-0');
    assert.match(await old.locator('a.btn').last().getAttribute('href'),/^https:\/\/raw\.githubusercontent\.com\/sherbondy\/unity-polyspecs\/[a-f0-9]{40}\//);
    assert.equal(await old.locator('[download]').count(),localManual<0?5:2);
    if(localManual>=0){
        assert.match(await old.textContent(),/Packages included in SDK ZIP/);
        assert.equal(await one('.archive-row').first().locator('[download]').count(),5);
    }
    await old.locator('a[href="#v-0-2-0"]').click();
    await page.reload();
    await one('#v-0-2-0[open]').waitFor();
    await snap('oldzip',old);
    await go('/validation/');
    await snap('validation');
    const hands=one('.evidence').filter({hasText:'Hands and XRI'});
    await hands.locator('summary').click();
    await hands.locator('table').waitFor();
    await go('/support/');
    await snap('support');
    await go('/rigs/#compare-hand-update-costs');
    await snap('rigs',one('.rig-study'));
    await go('/api/specshands/');
    const github=await one('a.type-source').getAttribute('href');
    assert.match(github,/\/Runtime\/SpecsHands\.cs#L\d+/);
    await snap('source');
    const query=one('[data-binding-search]');
    await go('/bindings/unityengine-networking/?evidence=1#type-networking-unitywebrequest--method');
    const requestType=one('[data-type="Networking.UnityWebRequest"]'),methodRow=requestType.locator('[data-calls="get_method set_method"]');
    const coverage=one('[data-evidence]');
    assert(await coverage.isChecked());
    const testSet=one('select[data-profile]');
    assert.equal(await testSet.inputValue(),'6.7');
    const measured67=JSON.parse(readFileSync(join(root,'reports/bindings67.json'),'utf8'));
    const [declared,compiled,seen]=measured67.bindingUsage['Networking.UnityWebRequest'].totals;
    const currentCaption='Declared on this type · '+declared+' public · '+compiled+' compiled · '+seen+' observed';
    const totalCaption=requestType.locator('p.method-counts');
    assert.equal(await totalCaption.innerText(),currentCaption);
    assert(seen>0&&seen<=compiled&&compiled<=declared);
    assert(await one('[data-current-tests]').isVisible());
    assert(!await one('[data-earlier-tests]').isVisible());
    assert.equal(await methodRow.locator('.method-counts > span').count(),2);
    await snap('network-usage',requestType);
    await testSet.selectOption('6.2');
    assert.equal(new URL(page.url()).searchParams.get('profile'),'6.2');
    assert(await one('[data-earlier-tests]').isVisible());
    assert(!await one('[data-current-tests]').isVisible());
    assert.match(await totalCaption.innerText(),/85 public · 85 compiled · 85 observed/);
    await page.reload();
    assert.equal(await testSet.inputValue(),'6.2');
    assert.match(await totalCaption.innerText(),/85 public · 85 compiled · 85 observed/);
    assert.equal(await methodRow.locator('.method-counts > span').count(),2);
    assert.match(await methodRow.locator('.method-counts').innerText(),/Write · 1 public · 1 compiled · 1 observed/);
    await coverage.uncheck();
    assert(!await testSet.isVisible());
    assert(!new URL(page.url()).searchParams.has('profile'));
    assert(!await methodRow.locator('.method-counts').isVisible());
    assert(!new URL(page.url()).searchParams.has('evidence'));
    await coverage.check();
    assert.equal(await testSet.inputValue(),'6.2');
    await testSet.selectOption('6.7');
    assert.equal(await totalCaption.innerText(),currentCaption);
    assert.equal(await methodRow.locator('.method-counts > span').count(),2);
    assert(!new URL(page.url()).searchParams.has('profile'));
    assert.equal(new URL(page.url()).hash,'#type-networking-unitywebrequest--method');
    await page.reload();
    assert(await methodRow.locator('.method-counts').isVisible());
    await one('[data-il]').check();
    assert(await methodRow.locator('.method-counts').isVisible());
    await go('/physics-core-2d/');
    const arc=one('[data-arc-map]');
    const scrub=arc.locator('#arc-cursor');
    await arc.getByText('285 / 320').waitFor();
    assert.equal(await arc.locator('[data-arc-mark] circle').count(),4);
    await snap('pinball',arc);
    await arc.getByRole('button',{name:'Second ball'}).click();
    assert.equal(await scrub.inputValue(),'182');
    await scrub.press('ArrowLeft');
    assert.equal(await arc.locator('[data-arc-mark] circle').count(),2);
    await arc.getByRole('button',{name:'Largest gap'}).click();
    assert.equal(await arc.locator('[data-arc-delta]').innerText(),'1.966 µm');
    await arc.getByRole('button',{name:'Slowest frame'}).click();
    assert.match(await arc.locator('[data-arc-ms]').innerText(),/^\d+\.\d\d ms$/);
    await scrub.press('Home');
    assert.equal(await arc.locator('[data-arc-ms]').innerText(),'Start');
    await go('/engine/');
    const explorer=one('[data-engine]');
    assert.equal(await explorer.locator('a[data-module]').count(),66);
    await snap('engine',explorer);
    await explorer.locator('a[data-module="PhysicsCore2D"]').click();
    await explorer.getByText('of 3,449 methods',{exact:false}).waitFor();
    const engineInput=explorer.locator('input[name=q]');
    await engineInput.fill('PhysicsWorld.CreateBody');
    const firstDeclaration=explorer.locator('.ea-method').first();
    assert.match(await firstDeclaration.locator('code').innerText(),/^CreateBody/);
    assert.match(await firstDeclaration.locator('.ea-ref').getAttribute('href'),/PhysicsWorld\.CreateBody\.html$/);
    await explorer.locator('select[name=state]').selectOption('ran');
    await explorer.locator('.ea-replay a').first().waitFor();
    assert.equal(await explorer.locator('.ea-proof .ea-none,.ea-proof .ea-built').count(),0);
    const filterURL=page.url();
    await page.reload();
    await explorer.locator('.ea-method').first().waitFor();
    assert.equal(page.url(),filterURL);
    assert.equal(await engineInput.inputValue(),'PhysicsWorld.CreateBody');
    assert.equal(await explorer.locator('select[name=state]').inputValue(),'ran');
    await snap('engine-overloads',explorer);
    await explorer.locator('.ea-type a').first().click();
    assert.match(await explorer.locator('.ea-scope').innerText(),/PhysicsWorld/);
    assert.equal(await engineInput.inputValue(),'');
    assert.equal(await explorer.locator('select[name=state]').inputValue(),'ran');
    await page.goBack();
    await page.waitForURL(filterURL);
    assert.equal(await engineInput.inputValue(),'PhysicsWorld.CreateBody');
    await explorer.locator('button[type=reset]').click();
    await explorer.locator('.ea-list').waitFor();
    await engineInput.fill('Transform.position');
    assert((await explorer.locator('code').allTextContents()).some(text=>text.startsWith('get_position(')));
    await engineInput.fill('NoEngineType.ByThisName');
    assert.equal(await explorer.locator('.ea-summary').textContent(),'0 methods');
    {
        for(const [search,inputs,type] of [['Vector3.Slerp',10,'UnityEngine'],['math.normalize',9,'Unity.Mathematics']]){
            await go('/engine/?q='+search);
            const block=one('[data-engine] .ea-values').first();
            const toggle=block.locator('summary');
            await toggle.waitFor();
            assert.equal(await toggle.innerText(),'Compare '+inputs+' inputs');
            await toggle.click();
            const table=block.getByRole('table');
            await table.waitFor();
            assert.deepEqual(await table.getByRole('columnheader').allTextContents(),['#','Unity player','Simulator']);
            assert.equal(await block.locator('.ev-inputs button').count(),inputs);
            await block.locator('.ev-inputs button').last().click();
            assert((await block.locator('.ev-status').innerText()).startsWith('Input '+inputs+' · '));
            assert.equal(await block.locator('.ev-info span').textContent(),type);
            const rows=await table.getByRole('row').count();
            assert(rows>=2);
            assert((await block.locator('.ev-call').innerText()).includes(search.split('.')[1]));
            const src=await block.locator('.ev-info a').getAttribute('href');
            assert.match(src,/^\/reports\/values\/(lattice|compass)-[a-f0-9]{16}\.cs\.txt$/);
            assert(readFileSync(join(root,src),'utf8').includes(search.split('.')[1]+'('));
            await block.locator('.ev-inputs button').first().click();
            assert((await block.locator('.ev-status').innerText()).startsWith('Input 1 · '));
            for(const line of await block.locator('.ev-line').all()){
                for(const cell of (await line.getByRole('cell').all()).slice(1)){
                    assert(await cell.evaluate(el=>el.clientHeight<=Math.ceil(parseFloat(getComputedStyle(el).lineHeight))+2),
                        'A recorded number wraps at '+width);
                }
            }
            await snap('numbers-'+inputs,block);
        }
        await go('/numerics/#follow-the-flock');
        const flights=one('[data-flights]');
        await flights.locator('p[role=status]').filter({hasText:'Agent 12 ·'}).waitFor();
        assert.equal(await flights.locator('output').innerText(),'122 / 240');
        assert.equal(await flights.locator('[data-angle]').innerText(),'6.298°');
        await flights.locator('[data-back]').click();
        assert.equal(await flights.locator('[data-gap]').innerText(),'0.31 mm');
        assert.equal(await flights.locator('[data-count]').innerText(),'7 · 7');
        assert.equal(await flights.locator('[data-select] option').count(),48);
        const time=flights.locator('input[type=range]');
        const view=flights.locator('[data-view]');
        await time.press('Home');
        await flights.locator('[data-forward]').click();
        assert.equal(await time.inputValue(),'2');
        await flights.locator('[data-select]').selectOption({label:'48'});
        assert.equal(await flights.locator('[data-select]').inputValue(),'47');
        for(const angle of ['21','01','02']){
            await view.selectOption(angle);
            assert.match(await flights.locator('p[role=status]').innerText(),/^Agent 48 · /);
            assert.match(await flights.locator('[data-gap]').innerText(),/m$/);
            assert.match(await flights.locator('[data-angle]').innerText(),/°$/);
        }
        await time.press('End');
        assert(await flights.locator('[data-forward]').isDisabled());
        assert.equal(await flights.locator('output').innerText(),'240 / 240');
        assert(!(await flights.innerText()).includes('NaN'));
        await flights.locator('[data-split]').click();
        assert.equal(await time.inputValue(),'122');
        assert.equal(await flights.locator('[data-select]').inputValue(),'11');
        await snap('flock',flights);
        await time.press('Home');
        assert(await flights.locator('[data-back]').isDisabled());
    }
    await go('/bindings/');
    await snap('bindings');
    await one('#group-ar summary').click();
    await one('#group-ar a[href="/bindings/unityengine-xr-arfoundation/"]').click();
    await page.waitForURL('**/bindings/unityengine-xr-arfoundation/');
    const anchorManager=one('.bound-type[data-type="XR.ARFoundation.ARAnchorManager"]');
    const anchorAPI=await anchorManager.locator('.type-handle a.type-doc').getAttribute('href');
    assert.match(anchorAPI,/arfoundation@6\.7\/api\/UnityEngine\.XR\.ARFoundation\.ARAnchorManager\.html$/);
    assert.equal(await anchorManager.locator(':scope > a.type-doc').getAttribute('href'),anchorAPI);
    assert.match(await one('.ns-topic').filter({has:anchorManager}).locator(':scope > summary').innerText(),/Anchors/);
    await one('.ns-tip a[href="/tabletop/#place-the-harbor"]').click();
    await page.waitForURL('**/tabletop/#place-the-harbor');
    await go('/bindings/');
    await one('#group-xri summary').click();
    await one('#group-xri a[href="/bindings/unityengine-xr-interaction-toolkit-interactors/"]').click();
    await page.waitForURL('**/bindings/unityengine-xr-interaction-toolkit-interactors/');
    assert.match(await one('[data-namespace-doc]').getAttribute('href'),/toolkit@3\.7\/api\/UnityEngine\.XR\.Interaction\.Toolkit\.Interactors\.html$/);
    await query.fill('poke');
    await query.press('Escape');
    const poke=one('.bound-type[data-type$=".XRPokeInteractor"]');
    const handGroup=one('.ns-topic').filter({has:poke});
    assert.match(await handGroup.locator(':scope > summary').innerText(),/Poke, ray and socket/);
    if(!await handGroup.evaluate(el=>el.open))await handGroup.locator(':scope > summary').click();
    await poke.locator('summary').click();
    assert.equal(await poke.locator('a[href$="_XRPokeInteractor_enableUIInteraction"]').count(),1);
    await one('[data-il]').check();
    await poke.locator('[data-calls="get_enableUIInteraction set_enableUIInteraction"] .il-names').first().waitFor();
    await snap('poke');
    await go('/bindings/unityengine-xr-interaction-toolkit-interactors/#type-xr-interaction-toolkit-interactors-xrinteractiongroup--focusInteractable');
    const focusLink=one('a[href$="_XRInteractionGroup_focusInteractable"]');
    await focusLink.first().waitFor();
    assert.match(await focusLink.first().getAttribute('href'),/toolkit@3\.7\/api\//);
    await go('/bindings/unityengine/#type-terraindata--SetHeights');
    const patchLink=one('#type-terraindata--SetHeights a[href$="TerrainData.SetHeights.html"]');
    await patchLink.waitFor();
    assert(await patchLink.evaluate(el=>el.closest('.ns-topic').open));
    await snap('terrain-link-');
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
    await pick('namespace').selectOption('');
    await pick('member').fill('TMPro.TMP_Text.set_text');
    await pick('replay').selectOption('managed');
    assert.equal(await row.locator('code').innerText(),'TMPro.TMP_Text.set_text');
    assert.match(await row.locator('.usage-proof').innerText(),/C# body 1 \/ 1/);
    await pick('replay').selectOption('none');
    assert.equal(await usage.locator('.usage-item').count(),0);
    await pick('member').fill('GameObject.SetActive');
    await pick('replay').selectOption('bound');
    assert.match(await row.locator('.usage-proof').innerText(),/Binding 1 \/ 1/);
    await pick('replay').selectOption('idle');
    assert.equal(await usage.locator('.usage-item').count(),0);
    await pick('member').fill('');
    const surveyed=Object.values(measured67.survey);
    for(const [state,predicate,proof] of [
        ['idle',r=>!r[2]&&!r[4]&&(r[1]||r[3]),/Binding 0|C# body 0/],
        ['absent',r=>r[0]&&!r[1]&&!r[3],/No build in the recorded set/],
        ['unmatched',r=>!r[0],/No matching public declaration/]
    ]){
        const n=surveyed.filter(predicate).length;
        await pick('replay').selectOption(state);
        assert.equal(await pick('range').innerText(),n===1?'1 matching member':n?
            'Showing 1–'+Math.min(12,n)+' of '+count(n)+' matches':'No matching names. Try a shorter search or clear the filters.');
        if(n)assert.match(await row.locator('.usage-proof').innerText(),proof);
    }
    await pick('replay').selectOption('outside');
    assert.equal(await usage.locator('.usage-item').count(),0);
    const localName='MyProject.CustomRenderer.OnReady';
    await pick('file').setInputFiles({name:'usage.json',mimeType:'application/json',
        buffer:Buffer.from(JSON.stringify({format:1,samples:[{project:'local',files:1,errors:0}],
            members:[[localName,1,1,[0]],['GameObject.SetActive',1,1,[0]]]}))});
    await page.waitForFunction(()=>document.querySelector('[data-file-message]')?.textContent.includes('Local report open'));
    assert.equal(await usage.locator('.usage-item').count(),1);
    assert.equal(await row.locator('code').innerText(),localName);
    assert.equal(await row.locator('.usage-proof').innerText(),'Outside the public survey');
    await pick('default').evaluate(b=>b.click());
    assert.equal(await usage.locator('.usage-item').count(),0);
    await pick('replay').selectOption('any');
    await pick('presence').selectOption('missing');
    await pick('namespace').selectOption('UnityEngine');
    // Select an actual gap from this release's inventory. Promoting a
    // method to a binding should move it to the listed results.
    const gap=members.find(([name])=>{
        const [type,method]=splitCall(name);
        return namespace(type)==='UnityEngine'&&/^[a-zA-Z0-9]+\.[a-zA-Z]+$/.test(name)&&
            !bindings[type]?.split(' ').includes(method)&&reference(type,method);
    });
    assert(gap,'Expected a surveyed unlisted name with a source link');
    await pick('member').fill(gap[0]);
    assert.equal(await row.locator('.usage-links span').innerText(),'Unlisted');
    assert.equal(await row.locator('.usage-links a').getAttribute('href'),reference(...splitCall(gap[0]))[1]);
    await snap('missing');
    await pick('presence').selectOption('listed');
    await pick('member').fill('UnityException');
    const sourceLink=row.locator('.usage-links a').last();
    assert.equal(await sourceLink.innerText(),'Unity source ↗');
    assert.match(await sourceLink.getAttribute('href'),/StackTrace\.cs#L62$/);
    await pick('member').fill('Texture2DArray.Apply');
    assert.equal(await row.locator('.usage-links a').count(),2);
    assert.match(await row.locator('.usage-links a').last().getAttribute('href'),/Texture2DArray\.Apply\.html/);
    await pick('member').fill('Gizmos.DrawLine');
    assert.match(await row.locator('.usage-links a').last().getAttribute('href'),/Gizmos\.DrawLine\.html/);
    await pick('member').fill('UnityEngine.Transform.position');
    const links=usage.locator('.usage-item .usage-links');
    assert.equal(await links.count(),2);
    assert.equal(await links.first().locator('a').first().getAttribute('href'),transform);
    await links.first().locator('a').first().click();
    await one('#type-transform--position').waitFor();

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
    await go('/bindings/unityengine/#type-camera--WorldToViewportPoint');
    const viewport=one('#type-camera--WorldToViewportPoint');
    await viewport.waitFor();
    assert.match(await viewport.locator('a').first().getAttribute('href'),/Camera\.WorldToViewportPoint\.html$/);
    assert.equal(await viewport.evaluate(el=>el.closest('.call-group').querySelector('summary span').textContent),'World, screen and viewport');
    await query.fill('camera physical lens');
    await one('#type-camera--focalLength').waitFor();
    assert.equal(await viewport.isVisible(),false);
    await query.fill('');
    await viewport.waitFor();
    await snap('camera-types');
    await go('/bindings/unityengine-rendering/#type-rendering-commandbuffer--DrawMesh');
    const drawMesh=one('#type-rendering-commandbuffer--DrawMesh');
    await drawMesh.waitFor();
    assert.match(await drawMesh.locator('a').first().getAttribute('href'),/Rendering\.CommandBuffer\.DrawMesh\.html$/);
    assert.equal(await drawMesh.evaluate(el=>el.closest('.call-group').querySelector('summary span').textContent),'Draws and camera matrices');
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
    await go('/terrain/');
    const port=one('[data-breakwater]'),radio=port.locator('[data-result]');
    await port.scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>document.querySelector('[data-breakwater]').dataset.trips==='0');
    assert.deepEqual(errors,[]);
    const buoy=n=>port.getByRole('button',{name:'Bank '+n,exact:true});
    const sail=port.getByRole('button',{name:'Sail',exact:true});
    const heights=port.locator('[data-depth]');
    assert.deepEqual(await heights.allTextContents(),['+0.110','+0.110','−0.101']);
    await snap('bay-home-',port);
    await action(port,'Hint');
    assert.match(await radio.innerText(),/Try 1/);
    await buoy(1).hover();
    assert.equal(await port.locator('[data-key="3"]').getAttribute('data-focus'),'true');
    await page.mouse.down();await page.keyboard.press('Escape');await page.mouse.up();
    assert.equal(await port.getAttribute('data-turns'),'0');
    await action(port,'Poke');
    await buoy(1).click();
    await port.locator('[data-ready=true]').waitFor();
    assert.equal(await port.getAttribute('data-turns'),'1');
    assert.equal(await buoy(1).getAttribute('data-focus'),'true');
    assert.deepEqual(await heights.allTextContents(),Array(3).fill('−0.101'));
    await snap('bay-open-',port);
    await sail.press('Enter');
    assert.match(await radio.innerText(),/under way/);
    await action(port,'Reset');
    await action(port,'Ray');
    assert.equal(await port.getAttribute('data-turns'),'0');
    await buoy(1).press('Space');
    await port.locator('[data-ready=true]').waitFor();
    await sail.click();
    await page.waitForFunction(()=>document.querySelector('[data-breakwater]').dataset.trips==='1');
    if(width===1440){
        await action(port,'Run two-hand test');
        await page.waitForFunction(()=>document.querySelector('[data-result]').textContent.includes('Passed'),null,{timeout:28000});
        assert.match(await radio.innerText(),/three crossings/);
        assert.equal(await port.getAttribute('data-trips'),'0');
    }
    assert.deepEqual(errors,[]);
    await go('/audio/');
    {
        const game=one('[data-echo]');
        await game.scrollIntoViewIfNeeded();
        await one('[data-echo][data-ready]').waitFor();
        const press=k=>game.locator('[data-note="'+k+'"]').click();
        const wait=message=>page.waitForFunction(label=>document.querySelector('[data-prompt]').textContent===label,message);
        // Measure buffers sent to the browser audio device. No microphone,
        // system volume changes or dependence on how Chromium routes audio.
        await page.evaluate(()=>{
            const original=AudioBufferSourceNode.prototype.start;
            const meter=window.echoStats={samples:0,level:0,separation:0};
            AudioBufferSourceNode.prototype.start=function(...args){
                const l=this.buffer.getChannelData(0),r=this.buffer.getChannelData(1);
                meter.samples+=l.length;
                for(let i=0;i<l.length;i++){
                    meter.level=Math.max(meter.level,Math.abs(l[i]),Math.abs(r[i]));
                    meter.separation=Math.max(meter.separation,Math.abs(l[i]-r[i]));
                }
                return original.apply(this,args);
            };
        });
        await press(0);
        await page.waitForFunction(()=>window.echoStats.samples>=3200);
        const meter=await page.evaluate(()=>window.echoStats);
        assert(meter.level>.1&&meter.level<=1&&meter.separation>.01);
        await snap('echo-',game);
        await game.locator('[data-play]').click();
        await wait('Listen');
        if(width===1440){
            await wait('Your turn');
            await press(3);
            await wait('Try again');
            for(let n=3;n<=5;n++){
                await wait('Your turn');
                for(const k of [1,3,2,4,3].slice(0,n))await page.keyboard.press(String(k));
                await wait(n<5?'Good ear!':'All three phrases!');
            }
            assert.equal(await game.locator('[data-score]').textContent(),'COMPLETE');
            await snap('echo-win-',game);
        }
        await game.locator('[data-reset]').click();
        await wait('Try a key or press Play');
        await game.locator('[data-mute]').click();
        const before=await page.evaluate(()=>window.echoStats.samples);
        await press(2);
        await game.locator('[data-note="2"][data-sounding]').waitFor();
        await game.locator('[data-note="2"][data-sounding]').waitFor({state:'detached'});
        assert.equal(await page.evaluate(()=>window.echoStats.samples),before);
    }
    assert.deepEqual(errors,[]);
    const scriptLink=one('a[href="/samples/echo-keys/#game-script"]');
    await scriptLink.click();
    await one('.game-source[open] pre code').waitFor();
    assert.equal(await one('#game-script pre code').textContent(),
        readFileSync('Playground/Packages/com.polyspecs.samples/Runtime/EchoKeys.cs','utf8').trimEnd());
    await one('.game-source summary').click();
    assert.equal(await one('.game-source[open]').count(),0);
    await go('/tabletop/');
    {
        const game=one('[data-tide]'),surface=game.locator('canvas');
        await game.scrollIntoViewIfNeeded();
        const score=n=>one('[data-tide][data-lit="'+n+'"]').waitFor();
        const slot=n=>game.locator('[data-slot="'+n+'"]');
        const bell=n=>game.locator('[data-bell="'+n+'"]');
        await score(0);
        await snap('tabletop-',game);
        const aim=async i=>{
            await surface.scrollIntoViewIfNeeded();
            const b=await bell(i).boundingBox();
            await page.mouse.click(b.x+b.width/2,b.y+b.height/2);
        };
        assert.equal(await slot(1).getAttribute('aria-pressed'),'true');
        await aim(0);
        await score(1);
        await slot(2).click();
        assert.equal(await slot(1).getAttribute('aria-pressed'),'false');
        assert.equal(await slot(2).getAttribute('aria-pressed'),'true');
        await aim(1);
        await score(2);
        await bell(2).press('Enter');
        await score(3);
        await snap('tabletop-lit-',game);
        assert.equal(await game.locator('[data-course]').textContent(),'Harbor lit');
        await game.locator('[data-again]').click();
        await score(0);
        assert.equal(await game.locator('[data-bell]:visible').count(),3);
        assert.deepEqual(errors,[]);
    }
    await go('/lightwell/');
    {
        const game=one('[data-lightwell]');
        await game.scrollIntoViewIfNeeded();
        await game.locator('[data-cell="12"]:enabled').waitFor({state:'visible'});
        const cell=i=>game.locator('[data-cell="'+i+'"]');
        const mode=async kind=>game.locator('[data-mode="'+kind+'"]').click();
        const action=async kind=>game.locator('[data-action="'+kind+'"]').click();
        const wait=async (selector,text)=>page.waitForFunction(([q,t])=>
            document.querySelector('[data-lightwell] '+q)?.textContent===t,[selector,text]);
        const turns=n=>wait('[data-depth]',String(n));
        await wait('[data-powered]','2');
        assert.equal(await game.locator('.well-cell').count(),25);
        assert.equal(await game.locator('.well-cell:enabled').count(),7);
        await snap('lightwell-',game);
        await action('hint');
        await game.locator('[data-cell="12"][data-mark]').waitFor();
        await cell(11).press('ArrowRight');
        assert.equal(await page.evaluate(()=>document.activeElement.dataset.cell),'12');
        await page.keyboard.press('Enter');
        await turns(1);
        await wait('[data-stars]','1 / 3  stars');
        await mode('poke');
        await action('undo');
        await turns(0);
        await cell(12).click();
        await turns(1);
        await action('reset');
        await turns(0);
        await wait('[data-stars]','0 / 3  stars');
        const boards=[[12,16,8],[6,1,12,18,18,16,21],[20,16,16,11,1,17,7,8,9,18,23,23]];
        for(const [level,tiles] of boards.entries()){
            await wait('[data-stage]','PUZZLE  '+(level+1)+' / 3');
            for(const [n,i] of tiles.entries()){
                await mode((n+level)%2?'ray':'poke');
                await cell(i).click();
                await turns(n+1);
            }
            await wait('[data-stars]','3 / 3  stars');
            await wait('[data-powered]',String([11,14,18][level]));
            assert.equal(await game.locator('[data-action="hint"]').textContent(),level===2?'Replay':'Next');
            assert.equal(await game.locator('.well-cell:enabled').count(),0);
            await one('[data-lightwell][data-settled]').waitFor();
            // Read the actual SVG, independently of the game's score. Every
            // displayed wire must join its neighbor on the solved board.
            const ports=await game.locator('.well-cell').evaluateAll(cells=>{
                const rows=Array(25).fill(0);
                for(const c of cells){
                    if(c.hasAttribute('data-blank'))continue;
                    const wire=c.querySelector('[data-wire]'),d=wire.querySelector('path').getAttribute('d');
                    const angle=parseFloat(wire.getAttribute('transform').slice('rotate('.length));
                    const turns=Math.round(angle/90);
                    if(Math.abs(angle-90*turns)>.01)throw Error('Unsettled path');
                    let mask=(d.includes('-4')?1:0)|(d.includes('H104')?2:0)|(d.includes('V104')?4:0);
                    for(let n=(turns%4+4)%4;n>0;n--)mask=((mask<<1)&15)|(mask>>3);
                    rows[Number(c.dataset.cell)]=mask;
                }
                return rows;
            });
            assert.equal(ports.filter(Boolean).length,[11,14,18][level]);
            for(const [i,bits] of ports.entries()){
                for(const [k,delta] of [5,1,-5,-1].entries()){
                    if(!(bits&(1<<k)))continue;
                    const j=i+delta;
                    assert(j>=0&&j<25&&(k%2===0||Math.abs(i%5-j%5)===1));
                    assert(ports[j]&(1<<((k+2)%4)),'Open path at '+i+' toward '+j);
                }
            }
            if(level===2){
                await snap('lightwell-win-',game);
                await action('undo');
                await turns(11);
                assert(await cell(23).isEnabled());
                await cell(23).click();
                await turns(12);
            }
            await action('hint');
            await turns(0);
            if(width<800)break;
        }
        if(width>=800)await wait('[data-stage]','PUZZLE  1 / 3');
        assert.deepEqual(errors,[]);
    }
    await go('/controls/');
    const up=one('[data-updraft]');
    await up.scrollIntoViewIfNeeded();
    assert.deepEqual(errors,[]);
    const wind=up.getByRole('slider',{name:'Wind'}),lift=up.getByRole('slider',{name:'Lift'});
    const fly=up.getByRole('button',{name:'Fly',exact:true});
    const upHint=up.locator('[data-result]');
    const aimUp=async(field,x,y)=>{
        const b=await field.boundingBox();
        return [b.x+x*b.width,b.y+y*b.height];
    };
    const moveUp=async p=>page.mouse.move(...p);
    await snap('updraft-',up);
    await wind.press('End');
    assert.equal(await wind.getAttribute('aria-valuenow'),'5');
    await moveUp(await aimUp(wind,.5,.16));await page.mouse.down();
    await moveUp(await aimUp(wind,.28,.28));
    await page.waitForFunction(()=>document.querySelector('[data-key=Heading]').getAttribute('aria-valuenow')==='1');
    await page.keyboard.press('Escape');await page.mouse.up();
    assert.equal(await wind.getAttribute('aria-valuenow'),'5');
    await wind.press('Home');
    await action(up,'Poke');
    await moveUp(await aimUp(lift,.5,.5));await page.mouse.down();
    await moveUp(await aimUp(lift,.69,.5));await page.mouse.up();
    assert.equal(await lift.getAttribute('aria-valuenow'),'4');
    assert.equal(await fly.getAttribute('aria-disabled'),'false');
    await snap('updraft-ready-',up);
    await fly.click();
    assert.match(await upHint.textContent(),/Flying/);
    await up.locator('[data-detail]',{hasText:'LOD 1'}).waitFor();
    await action(up,'Reset flight');
    assert.equal(await lift.getAttribute('aria-valuenow'),'1');
    assert.equal(await wind.getAttribute('aria-valuenow'),'3');
    if(width===1440){
        await action(up,'Run two-hand test');
        await page.waitForFunction(()=>document.querySelector('[data-result]').textContent.includes('Passed'),null,{timeout:28000});
        assert.match(await upHint.textContent(),/three deliveries/);
    }
    assert.deepEqual(errors,[]);
    await go('/volumes/');
    {
        const lab=one('[data-volume-lab][data-ready="1"]');
        await lab.waitFor();
        const tiles=lab.getByRole('radio'),tap=lab.locator('[data-grade-point]');
        const rgb=()=>lab.locator('.color-comparison output').allTextContents();
        const check=async(label,index)=>{
            const {reference,rows}=JSON.parse(readFileSync('Validation/simulator/'+label+'.json')).comparison;
            const i=await tiles.evaluateAll(els=>els.findIndex(b=>b.getAttribute('aria-checked')==='true'));
            assert(i>=0);
            const loc=((3-Math.floor(i/6))*6+i%6)*3+Number(await tap.inputValue());
            const at=loc*3;
            assert.deepEqual(await rgb(),[reference.rgb[0],reference.rgb[index],rows[index]].map(row=>row.slice(at,at+3).join(' ')));
            const [x,y]=reference.points[loc];
            assert.ok((await lab.locator('[data-readout]').textContent()).startsWith('Pixel ('+x+', '+y+')'));
            return Math.max(...rows[index].slice(at,at+3).map((v,c)=>Math.abs(v-reference.rgb[index][at+c])));
        };
        assert.equal(await tiles.count(),24);
        await check('colorlinear',11);
        await snap('color-zones',lab);
        await tiles.nth(0).click();
        await tiles.nth(0).press('ArrowDown');
        assert.equal(await tiles.nth(6).getAttribute('aria-checked'),'true');
        await tap.selectOption('2');
        await check('colorlinear',11);
        await action(lab,'Unity / Simulator');
        await lab.locator('[data-effect]').selectOption('8');
        await check('colorlinear',8);
        await action(lab,'Error ×40');
        for(const label of ['colorgamma','colorlinear','colorhdr']){
            await lab.locator('[data-profile]').selectOption(label);
            const scores=JSON.parse(readFileSync('Validation/simulator/'+label+'.json')).comparison.scores;
            const i=scores.findIndex(s=>s.peak===Math.max(...scores.map(x=>x.peak)));
            await lab.locator('[data-effect]').selectOption(String(i));
            await lab.locator('[data-peak-point]').click();
            assert.equal(await check(label,i),scores[i].peak);
        }
        await lab.locator('[data-effect]').selectOption('0');
        await check('colorhdr',0);
        assert.equal(await lab.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
        assert.deepEqual(errors,[]);
    }
    await go('/renderer-features/');
    {
        const lab=one('[data-pass-reader]'),feature=lab.locator('[data-pass-feature]');
        const phase=lab.locator('[data-pass-phase]'),buttons=lab.locator('[data-pass-strip] button');
        const selected=lab.locator('[aria-pressed=true]');
        const key=name=>lab.locator('[data-pass-'+name+']');
        await lab.scrollIntoViewIfNeeded();
        await snap('depth-pass',lab);
        for(const [item,label,columns,area] of [[0,'occlusion',9,2],[1,'inversion',8,1]]){
            await feature.selectOption({index:item});
            assert.equal(await buttons.count(),columns);
            assert.equal(await key('link').getAttribute('href'),'/reports/'+label+'.json');
            assert.equal(await phase.locator('option').count(),5);
            const {comparison}=JSON.parse(readFileSync('Validation/simulator/'+label+'.json'));
            const colors=[comparison.reference,comparison.simulator].map(text=>Buffer.from(text,'base64'));
            if(item)await snap('color-pass',lab);
            await buttons.last().click();
            await selected.press('ArrowRight');
            assert.equal(await buttons.first().getAttribute('aria-pressed'),'true');
            await selected.press('End');
            assert.equal(await buttons.last().getAttribute('aria-pressed'),'true');
            await selected.press('Home');
            assert.equal(await buttons.first().getAttribute('aria-pressed'),'true');
            await selected.press('ArrowLeft');
            for(let frame=0;frame<5;frame++){
                await phase.selectOption(String(frame));
                const [unity,lens]=colors.map(buffer=>{
                    const at=((frame+1)*columns-1)*area*16;
                    return '#'+Array.from({length:4},(_,channel)=>
                        Math.round(buffer.readFloatLE(at+channel*4)*255).toString(16).padStart(2,'0')).join('').toUpperCase();
                });
                assert.equal(await key('sample').textContent(),item?'White':'Always');
                assert.equal(await key('unity').textContent(),unity);
                assert.equal(await key('lens').textContent(),lens);
                assert.equal(await selected.count(),1);
            }
            assert(await lab.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
        }
        assert.deepEqual(errors,[]);
    }
    {
        const lab=one('[data-color-grid]'),chips=lab.getByRole('radio');
        const chart=lab.locator('canvas'),sample=lab.locator('[data-swatch]');
        await lab.getByText('Strength 0.82',{exact:true}).waitFor();
        await chart.scrollIntoViewIfNeeded();
        await snap('color-image',lab);
        const reference=JSON.parse(readFileSync('Validation/simulator/urp-palettecombined.json')).colors;
        const raw=JSON.parse(readFileSync('Validation/simulator/urp-paletteinput.json')).colors;
        const checkReadout=async(x,y)=>{
            const expected=[raw.images.unity[1],reference.images.unity[1],reference.images.simulator[1]].map(body=>{
                const rgb=unpackRGB(body),i=(x+y*96)*3;
                return [...rgb.slice(i,i+3)].join(' ');
            });
            assert.deepEqual(await lab.locator('.color-comparison output').allTextContents(),expected);
            const rendered=await chart.evaluate((el,[x,y])=>[...el.getContext('2d').getImageData(x,63-y,1,1).data].slice(0,3).join(' '),[x,y]);
            assert.equal(rendered,expected[2]);
            assert.ok((await sample.textContent()).includes('('+x+', '+y+')'));
        };
        await checkReadout(33,40);
        await chart.press('ArrowLeft');
        await checkReadout(32,40);
        const rect=await chart.boundingBox();
        await chart.click({position:{x:rect.width*.5/96,y:rect.height*63.5/64}});
        await checkReadout(0,0);
        await chart.press('ArrowDown');
        await checkReadout(0,0);
        await action(lab,'Edges');
        assert.ok(await chart.isHidden());
        assert.equal(await chips.count(),24);
        await chips.nth(6).click();
        const border=await chips.nth(6).evaluate(el=>el.style.backgroundColor);
        await action(lab,'Centers');
        assert.notEqual(await chips.nth(6).evaluate(el=>el.style.backgroundColor),border);
        await action(lab,'Image');
        await checkReadout(8,40);
        await lab.locator('[data-grade]').selectOption('classiccombined');
        assert.match(await lab.locator('[data-proof]').getAttribute('href'),/urp-classiccombined\.json/);
        await action(lab,'Centers');
        await chips.first().waitFor();
        assert.equal(await chips.count(),24);
        await lab.scrollIntoViewIfNeeded();
        await snap('filters',lab);
        await chips.first().click();
        await page.keyboard.press('ArrowDown');
        assert.equal(await chips.nth(6).getAttribute('aria-checked'),'true');
        await lab.locator('[data-plane="0"]').click();
        const original=await chips.nth(6).evaluate(el=>el.style.backgroundColor);
        await lab.locator('[data-plane="2"]').click();
        assert.notEqual(await chips.nth(6).evaluate(el=>el.style.backgroundColor),original);
        await lab.locator('[data-grade]').selectOption('palettebypass');
        assert(await lab.locator('[data-areas]').isHidden());
        assert.equal(await lab.locator('[data-setting]').textContent(),'Effect off');
        assert.equal(await chips.nth(6).evaluate(el=>el.style.backgroundColor),original);
        await lab.locator('[data-frame]').selectOption('2');
        assert.notEqual(await chips.nth(6).evaluate(el=>el.style.backgroundColor),original);
        await lab.locator('[data-grade]').selectOption('palettegreen');
        assert.match(await lab.locator('[data-proof]').getAttribute('href'),/urp-palettegreen\.json/);
        await lab.locator('[data-plane="1"]').click();
        assert.equal(await chips.first().evaluate(el=>el.style.backgroundColor),'rgb(0, 30, 0)');
        assert.deepEqual(errors,[]);
    }
    await go('/cameras/');
    const journal=one('[data-field-notes]');
    await journal.scrollIntoViewIfNeeded();
    assert.deepEqual(errors,[]);
    const bird=i=>journal.locator('[data-bird="'+i+'"]');
    const capture=journal.locator('[data-shutter]');
    const pixels=journal.locator('[data-pixels]');
    await bird(0).waitFor();
    assert.equal(await pixels.innerText(),'230,400');
    assert.ok(await capture.isDisabled());
    assert(await journal.locator('[data-live]').evaluate(el=>{
        const data=el.getContext('2d').getImageData(0,0,el.width,el.height).data;
        return new Set(new Uint32Array(data.buffer)).size>18;
    }));
    await snap('viewfinder',journal);
    await bird(2).focus();
    await bird(2).hover();
    await page.mouse.move(2,2);
    assert.equal(await journal.locator('[data-hint]').innerText(),'Focus on Owl');
    await bird(2).press('Enter');
    await journal.getByText('Owl in focus',{exact:true}).waitFor();
    await action(journal,'Show thirds');
    await action(journal,'Pause');
    assert.equal(await journal.locator('[data-size]').innerText(),'1.42');
    assert.ok(await capture.isDisabled());
    await snap('viewfinder-focus',journal);
    await action(journal,'Resume');
    await action(journal,'Hide thirds');
    await capture.click();
    assert.equal(await pixels.innerText(),'267,264');
    assert.equal(await journal.locator('[data-print] canvas:visible').count(),1);
    await bird(0).waitFor();
    await action(journal,'Reset');
    assert.equal(await pixels.innerText(),'230,400');
    if(width===1440){
        await action(journal,'Watch test run');
        await journal.getByText('Passed. Three different portraits stayed frozen until reset.',{exact:true}).waitFor({timeout:25000});
        assert.equal(await pixels.innerText(),'230,400');
    }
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
    // A layout change can send a pointerleave while keyboard focus stays
    // on the lily. Moving the mouse away must keep that route visible.
    await lily(2).focus();
    await lily(2).press('Tab');
    await lily(3).hover();
    await page.mouse.move(2,2);
    assert(await lily(3).evaluate(el=>el===document.activeElement));
    assert.equal(await brook.locator('[data-path]').innerText(),'Partial');
    await lily(1).hover();
    assert.equal(await brook.locator('[data-path]').innerText(),'Complete');
    await page.mouse.move(2,2);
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
    {
        await go('/animation/#choose-a-blend-tree');
        const study=one('[data-blend-study]'),mode=study.locator('select'),badge=study.locator('[data-match]');
        const values=study.locator('[data-bar]:visible output');
        assert.equal(await mode.inputValue(),'1');
        assert.equal(await badge.textContent(),'Unity + Simulator match');
        await study.locator('[data-point="4"]').click();
        assert.deepEqual(await values.allTextContents(),['0%','50%','0%','0%','0%','50%','0%']);
        await snap('animation',study);
        const movement=one('[data-movement]');
        await movement.locator('p[role=status]').filter({hasText:'Simulator airborne'}).waitFor();
        await movement.locator('[data-cue=start]').click();
        assert.equal(await movement.locator('output').textContent(),'52 / 240');
        await movement.locator('[data-cue=takeoff]').click();
        assert.match(await movement.locator('[data-state]').textContent(),/Airborne/);
        const jumpFrame=Number(await movement.locator('input').inputValue());
        await movement.locator('[data-cue=peak]').click();
        const crestFrame=Number(await movement.locator('input').inputValue());
        await movement.locator('[data-cue=land]').click();
        assert.match(await movement.locator('[data-state]').textContent(),/Grounded/);
        assert(crestFrame>jumpFrame&&Number(await movement.locator('input').inputValue())>crestFrame);
        await movement.locator('[data-track]').selectOption('0');
        assert(await movement.locator('[data-plane]').isDisabled());
        assert.equal(await movement.locator('[data-axis]').textContent(),'World X · Z');
        await movement.locator('[data-track]').selectOption('8');
        await movement.locator('[data-plane]').selectOption('01');
        assert.equal(await movement.locator('[data-label]').textContent(),'Right knee gap');
        assert.equal(await movement.locator('[data-axis]').textContent(),'Local X · Y');
        await movement.locator('input').press('Home');
        assert(await movement.locator('[data-prev]').isDisabled());
        await movement.locator('input').press('End');
        assert(await movement.locator('[data-next]').isDisabled());
        await movement.locator('[data-prev]').click();
        assert.equal(await movement.locator('output').textContent(),'239 / 240');
        await movement.locator('[data-cue=peak]').click();
        await snap('jump',movement);
        await mode.selectOption('0');
        assert.deepEqual(await values.allTextContents(),['0%','100%','0%','0%','0%']);
        // Check all 33 measurements with the actual sliders, including the inputs
        // outside the diamond formed by the four simple directional tracks.
        const failed=await study.evaluate(root=>{
            const {steps}=JSON.parse(root.querySelector('[data-weights]').textContent);
            const fields=root.querySelectorAll('input'),select=root.querySelector('select');
            const errors=[];
            for(let mode=0;mode<3;mode++)for(const [x,y] of steps){
                select.value=mode;
                fields[0].value=x;fields[1].value=y;
                fields[1].dispatchEvent(new Event('input'));
                if(!root.querySelector('[data-match].bs-checked'))errors.push([mode,x,y]);
            }
            return errors;
        });
        assert.deepEqual(failed,[]);
        await study.locator('input').first().press('ArrowLeft');
        assert.equal(await badge.textContent(),'Calculated here');
        const chart=study.locator('svg');
        await chart.click();
        assert.equal(await study.locator('input').first().inputValue(),'0.625');
        await study.locator('[data-point="2"]').click();
        assert.equal(await badge.textContent(),'Unity + Simulator match');
        assert.deepEqual(errors,[]);
    }
    await go('/humanoid/');
    const stride=one('[data-stride]');
    assert.deepEqual(errors,[]);
    await stride.scrollIntoViewIfNeeded();
    await one('[data-stride][data-running=false]').waitFor();
    const shells=()=>stride.locator('canvas').evaluate(el=>{
        const {data}=el.getContext('2d').getImageData(0,0,el.width,el.height);
        const shells=[0,0];
        for(let j=0;j<el.height;j++)for(let i=0;i<360;i++){
            const k=(j*el.width+i)*4;
            if(data[k]>173&&data[k+1]>173&&data[k+2]>173)shells[+(j>300)]++;
        }
        return shells;
    });
    assert((await shells()).every(n=>n>500),'Both skinned meshes visible');
    await snap('stride',stride);
    await action(stride,'Bones');
    assert.equal(await stride.locator('[data-bones]').getAttribute('aria-pressed'),'true');
    await stride.locator('[data-runner="0"]').press('Space');
    await one('[data-stride][data-running=true]').waitFor();
    await action(stride,'Pause');
    const raceTime=async()=>Number(await stride.getAttribute('data-time'));
    const held=await raceTime();
    await action(stride,'Step');
    assert(Math.abs(await raceTime()-held-1/60)<.002);
    await action(stride,'Reset');
    assert.equal(await raceTime(),0);
    await action(stride,'Watch test run');
    await one('[data-stride][data-replay=true]').waitFor();
    await action(stride,'Pause');
    await action(stride,'Step');
    await action(stride,'Resume');
    if(width===1440){
        await one('[data-stride][data-won=true]').waitFor({timeout:26000});
        await one('[data-stride][data-replay=false]').waitFor();
        assert((await stride.locator('[data-log]').innerText()).includes('Passed.'));
    }else await action(stride,'Stop test run');
    assert.equal(await raceTime(),0);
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
    {
        await go('/performance/#inspect-a-flight');
        const plot=one('[data-flight]:not([data-recordings] *)'),slider=plot.locator('input');
        const {entries,summary}=JSON.parse(readFileSync('Validation/simulator/intervals.json')).comparison;
        await slider.waitFor();
        const check=async n=>{
            const [wall,cost]=entries[n-1].map(v=>(v/1e6).toFixed(2)+' ms');
            assert.equal(await slider.inputValue(),String(n));
            assert.equal(await plot.locator('[data-index]').textContent(),'Interval '+n);
            assert.equal(await plot.locator('[data-ms]').textContent(),wall);
            assert.equal(await plot.locator('[data-cost]').textContent(),cost);
            assert.equal(await slider.getAttribute('aria-valuetext'),n+' of '+entries.length+', frame '+wall+', bridge '+cost);
        };
        await check(summary.slowest);
        await slider.press('End');
        await check(entries.length);
        await slider.press('ArrowLeft');
        await check(entries.length-1);
        await slider.press('Home');
        await check(1);
        const rect=await slider.boundingBox();
        await slider.click({position:{x:Math.floor(rect.width*.43),y:40}});
        assert(Math.abs(Number(await slider.inputValue())/entries.length-.43)<.02);
        await check(Number(await slider.inputValue()));
        await snap('intervals-',plot);
        await plot.locator('button').click();
        await check(summary.slowest);
        assert(await slider.evaluate(x=>document.activeElement===x));
        assert.equal(await one('a[href="/reports/intervals.json"]').count(),1);
        const gallery=one('[data-recordings]'),run=gallery.locator('[data-run]'),stage=gallery.locator('[data-stage]');
        const inspect=async(report,part)=>{
            const reportData=JSON.parse(readFileSync('Validation/simulator/'+report+'.json')).comparison;
            const window=part?(reportData.sections??reportData)[part]:reportData.summary??reportData.full;
            const chart=gallery.locator('[data-flight]'),range=chart.locator('input');
            assert.equal(await gallery.locator('[data-receipt]').getAttribute('href'),'/reports/'+report+'.json');
            assert.equal(await gallery.locator('[data-summary]').textContent(),
                'Intervals '+(window.skip+1)+'–'+(window.skip+window.count));
            assert.equal(await range.getAttribute('max'),String(window.count));
            await range.press('Home');
            assert.equal(await range.inputValue(),'1');
            await chart.locator('button').click();
            assert.equal(await range.inputValue(),String(window.slowest-window.skip));
            assert.equal(await chart.locator('[data-index]').textContent(),'Interval '+window.slowest);
            if(window.skip)assert((await range.getAttribute('aria-valuetext')).startsWith('Interval '+window.slowest+','));
            assert.equal((await gallery.locator('[data-run-hint]').textContent()).includes('PhysicsExamples2D'),report.startsWith('physics-'));
            assert.equal(await chart.locator('[data-ms]').textContent(),(reportData.entries[window.slowest-1][0]/1e6).toFixed(2)+' ms');
            assert.equal(await chart.locator('[data-cost]').textContent(),(reportData.entries[window.slowest-1][1]/1e6).toFixed(2)+' ms');
            assert(await range.evaluate(el=>el===document.activeElement));
        };
        await inspect('rally-native');
        await stage.selectOption({label:'Drive and park'});
        await inspect('rally-native','driving');
        await run.selectOption({label:'Dusk Rally · Script'});
        assert.equal(await stage.locator('option:checked').textContent(),'Drive and park');
        await inspect('rally-script','driving');
        await run.selectOption({label:'Gem Hunter Match'});
        await inspect('gem-pace');
        await stage.selectOption({label:'Play the first move'});
        await inspect('gem-pace','play');
        await snap('move-',gallery);
        await run.selectOption({label:'Lightwell'});
        await inspect('kit-well');
        await stage.selectOption({label:'Third puzzle'});
        await inspect('kit-well','third');
        await run.selectOption({label:'Tide Bell'});
        await inspect('tide-bell');
        await stage.selectOption({label:'Play both rounds'});
        await inspect('tide-bell','play');
        await stage.selectOption({label:'Imported sample'});
        await inspect('tide-import','play');
        await run.selectOption({label:'AR Foundation'});
        await stage.selectOption({label:'Multiple placements'});
        await inspect('surface-multiple','play');
        await stage.selectOption({label:'Anchor storage with startup'});
        await inspect('surface-cycle');
        await run.selectOption({label:'Keyboard and text'});
        await inspect('composition','play');
        await stage.selectOption({label:'Read 126 keys'});
        await inspect('keylayout','browse');
        await stage.selectOption({label:'Validate three fields'});
        await inspect('badge','play');
        await stage.selectOption({label:'All TMP intervals'});
        await inspect('badge');
        await run.selectOption({label:'Input System menus'});
        await inspect('remapping','play');
        await stage.selectOption({label:'Game with startup'});
        await inspect('remapping');
        await stage.selectOption({label:'Check parameters'});
        await inspect('parameters','play');
        await stage.selectOption({label:'Parameter survey with startup'});
        await inspect('parameters');
        await run.selectOption({label:'Particle trails'});
        await inspect('rebinding-shot','play');
        await stage.selectOption({label:'Impact and cleanup'});
        await inspect('rebinding-shot','impact');
        await stage.selectOption({label:'Ribbon Flight'});
        await inspect('ribbon-flight','play');
        await stage.selectOption({label:'Ribbon Flight with startup'});
        await inspect('ribbon-flight');
        await run.selectOption({label:'Library scenes'});
        await inspect('pace-ccd');
        await stage.selectOption({label:'Mech Spider with startup'});
        await inspect('pace-spider','all');
        await run.selectOption({label:'PhysicsExamples2D'});
        assert.equal(await stage.locator('option').count(),94);
        assert.equal(await gallery.locator('[data-stage-label]').textContent(),'Scene');
        await stage.selectOption({label:'CompositeCollider2D_SupportedColliders'});
        await inspect('physics-02','CompositeCollider2D_SupportedColliders');
        await snap('colliders-',gallery);
        await run.selectOption({index:0});
        await inspect('rally-native');
        assert.equal(await stage.locator('option').count(),8);
        assert.equal(await gallery.locator('[data-stage-label]').textContent(),'Stage');
    }
    {
        await go('/composition/#follow-a-word');
        const demo=one('[data-typing]'),range=demo.locator('input');
        const ref=JSON.parse(readFileSync('Validation/composition.json'));
        const check=async i=>{
            const f=ref.frames[i];
            assert.equal(await range.inputValue(),String(i+1));
            for(const [k,col] of [['draft','composing'],['value','committed'],['total','combined']])
                assert.equal(await demo.locator('[data-'+k+']').textContent(),f[col]||'—');
        };
        await check(3);
        await demo.locator('[data-step]').click();
        await check(4);
        await demo.locator('[data-back]').click();
        await check(3);
        await demo.locator('[data-jump="13"]').click();
        await check(13);
        assert.equal(await demo.locator('[data-current]').textContent(),'Cancel');
        await range.press('Home');
        await check(0);
        assert(await demo.locator('[data-back]').isDisabled());
        for(let i=1;i<ref.frames.length;i++){await range.press('ArrowRight');await check(i)}
        assert(await demo.locator('[data-step]').isDisabled());
        await demo.locator('[data-jump="10"]').click();
        await snap('composition-',demo);
        const search=one('[data-keys]'),filter=search.locator('[data-key-query]'),select=search.locator('select');
        assert.equal(await select.locator('option').count(),126);
        assert.equal(await search.locator('[data-binding]').textContent(),'<Keyboard>/leftShift');
        await filter.fill('missing key');
        assert(await select.isDisabled());
        assert(await search.locator('[data-found]').isHidden());
        await filter.fill('shift');
        assert.equal(await select.locator('option').count(),2);
        await select.selectOption({value:'52'});
        await search.locator('[data-copy]').click();
        assert.equal(await page.evaluate(()=>window.copiedByDocs),'<Keyboard>/rightShift');
        await filter.fill('F12');
        assert.equal(await search.locator('[data-binding]').textContent(),'<Keyboard>/f12');
        await filter.fill('<Keyboard>/mediaPlayPause');
        assert.equal(await search.locator('[data-control]').textContent(),'Key 124 · /Keyboard/mediaPlayPause');
        await snap('keyboard-',search);
        await filter.fill('');
        assert.equal(await select.locator('option').count(),126);
    }
    {
        await go('/text-input/#compare-the-two-text-modes');
        const chart=one('[data-flight]'),slider=chart.locator('input');
        await slider.waitFor();
        const {entries,updates}=JSON.parse(readFileSync('Validation/simulator/scorecard.json')).comparison;
        const verify=async(n,caption)=>{
            assert.equal(await slider.inputValue(),String(n));
            assert.equal(await chart.locator('[data-caption]').textContent(),caption);
            const frame=entries[updates.skip+n-1][0];
            assert.equal(await chart.locator('[data-ms]').textContent(),(frame/1e6).toFixed(2)+' ms');
        };
        await slider.press('Home');
        await verify(1,'Score 0 / 210 · Standard · Label changed');
        await slider.press('ArrowRight');
        await verify(2,'Score 0 / 210 · Standard · Same label');
        await slider.press('End');
        await verify(300,'Score 203 / 210 · Advanced · Same label');
        await chart.locator('button').click();
        assert.equal(await slider.inputValue(),String(updates.slowest-updates.skip));
        await snap('score-card-',chart);
    }
    await go('/forms/');
    const desk=one('[data-ferry-desk]');
    const ctl=field=>desk.locator('[data-desk="'+field+'"]');
    const book=async(name,seats,route)=>{
        await ctl('passenger').fill(name);
        await ctl('passenger').press('Enter');
        assert(await ctl('party').evaluate(node=>node===document.activeElement));
        await ctl('party').fill(String(seats));
        await ctl('party').press('Enter');
        await desk.locator('[data-route="'+route+'"]').click();
        assert(await ctl('board').isEnabled());
        await ctl('board').click();
    };
    assert.deepEqual(errors,[]);
    assert.equal(await desk.getAttribute('data-phase'),'ready');
    assert.equal(await desk.getAttribute('data-score'),'0');
    assert(await ctl('board').isDisabled());
    await snap('desk',desk);
    await book('Mia',2,0);
    assert.equal(await desk.locator('[data-message]').innerText(),'Check the time and stop');
    await desk.locator('[data-route="1"]').press('Enter');
    await ctl('board').click();
    assert.equal(await desk.getAttribute('data-score'),'1');
    await ctl('theme').click();
    assert.equal(await desk.getAttribute('data-theme'),'light');
    await ctl('later').click();
    assert.equal(await desk.locator('[data-window]').innerText(),'6–10 / 24');
    await book('Rio',1,3);
    assert.equal(await desk.getAttribute('data-score'),'2');
    await ctl('later').click();
    await book('Sol',3,3);
    assert.equal(await desk.getAttribute('data-score'),'3');
    assert(await ctl('passenger').isDisabled());
    assert.equal(await desk.locator('[data-message]').innerText(),'All aboard');
    assert(await desk.locator('[data-ticket]').evaluate(el=>getComputedStyle(el).color==='rgb(11, 43, 55)'));
    await snap('desk-won',desk);
    await ctl('board').click();
    assert.equal(await desk.getAttribute('data-score'),'0');
    await ctl('watch').click();
    assert.equal(await desk.getAttribute('data-phase'),'replay');
    if(width===1440){
        await one('[data-ferry-desk][data-phase="passed"]').waitFor({timeout:26000});
        assert.equal(await desk.getAttribute('data-score'),'0');
    }else await ctl('watch').click();
    assert(await ctl('passenger').isEnabled());
    assert.deepEqual(errors,[]);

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
    await go('/trails/');
    {
        const demo=one('[data-trail-study]'),range=demo.locator('input');
        const title=demo.locator('[data-title]'),play=demo.locator('[data-play]');
        const drawn=()=>demo.locator('canvas').evaluate(c=>{
            const {data}=c.getContext('2d').getImageData(0,0,c.width,c.height);
            let pixels=0,light=0;
            for(let i=0;i<data.length;i+=4){
                if(data[i+3])pixels++;
                light+=data[i]+data[i+1]+data[i+2];
            }
            return [pixels,light];
        });
        assert.equal(await range.inputValue(),'4');
        assert.equal(await title.innerText(),'Join the ribbons');
        const color=await drawn();
        assert(color[0]>10000);
        await snap('trails',demo);
        await action(demo,'Mesh');
        assert((await drawn())[0]>color[0]);
        await action(demo,'Next capture');
        assert.equal(await title.innerText(),'Attach to the emitter');
        await snap('trails-mesh',demo);
        await action(demo,'Previous capture');
        await action(demo,'UV');
        assert.notEqual((await drawn())[1],color[1]);
        await range.press('Home');
        assert.equal(await title.innerText(),'Launch');
        await range.press('ArrowRight');
        assert.equal(await demo.locator('[data-at]').innerText(),'Tick 08');
        await range.press('End');
        assert.deepEqual(await drawn(),[0,0]);
        assert(await demo.locator('[data-empty]').isVisible());
        await play.click();
        assert.equal(await play.innerText(),'Pause');
        assert.equal(await range.inputValue(),'0');
        await play.click();
        assert.equal(await play.innerText(),'Play');
        await action(demo,'Color');
        assert((await drawn())[0]>0);
    }
    await go('/video/');
    {
        const demo=one('[data-movie-fit]');
        await demo.waitFor();
        const [clips,sizes]=[demo.locator('[aria-label="Movie"]'),demo.locator('[aria-label="Render target"]')];
        const slider=demo.locator('input');
        const facts=demo.locator('.mv-facts b');
        assert.deepEqual(await facts.allTextContents(),['160 × 90','100%']);
        assert.match(await demo.locator('.mv-facts p').textContent(),/27 px/);
        assert.equal(await slider.inputValue(),'45');
        assert.equal(await demo.locator('.mv-time span').textContent(),'1.50 s');
        await snap('movie-fit',demo);
        await action(demo,'Fit outside');
        assert.deepEqual(await facts.allTextContents(),['160 × 144','62.5%']);
        await slider.press('End');
        assert.equal(await slider.inputValue(),'59');
        await clips.selectOption({index:1});
        assert.equal(await slider.inputValue(),'47');
        await sizes.selectOption({index:1});
        assert.deepEqual(await facts.allTextContents(),['240 × 90','50%']);
        await action(demo,'Fit inside');
        assert.deepEqual(await facts.allTextContents(),['120 × 90','100%']);
        await action(demo,'Fit horizontally');
        assert.deepEqual(await facts.allTextContents(),['240 × 90','50%']);
        await action(demo,'Fit vertically');
        assert.deepEqual(await facts.allTextContents(),['120 × 90','100%']);
        await action(demo,'Stretch');
        assert.deepEqual(await facts.allTextContents(),['240 × 90','100%']);
        await action(demo,'No scaling');
        assert.deepEqual(await facts.allTextContents(),['128 × 90','93.8%']);
        await sizes.selectOption({index:2});
        assert.deepEqual(await facts.allTextContents(),['90 × 96','70.3%']);
        assert.equal(await demo.locator('.mv-modes [aria-pressed=true]').count(),1);
        await snap('movie-tall',demo);
    }
    await go('/input-recording/');
    {
        const demo=one('[data-recording]'),bar=demo.locator('input[type=range]');
        assert.equal(await bar.inputValue(),'3');
        assert.equal(await demo.locator('.ir-down b').innerText(),'A');
        assert.equal(await demo.locator('.ir-now').count(),3);
        await bar.press('ArrowRight');
        assert.equal(await demo.locator('.ar-time b').textContent(),'Hold A');
        assert.deepEqual(await demo.locator('.ir-stats b').allTextContents(),['5','140 B','–']);
        await action(demo,'Unity Play Mode');
        assert.equal(await demo.locator('.ir-source button[aria-pressed=true]').innerText(),'Unity Play Mode');
        for(let i=0;i<7;i++)await bar.press('ArrowRight');
        assert.deepEqual(await demo.locator('.ir-stats b').allTextContents(),['8','220 B','5 / 8']);
        assert.equal(await demo.locator('.ir-down b').innerText(),'A');
        await action(demo,'Lens Studio');
        assert.equal(await demo.locator('.ar-time b').textContent(),'Replay the hold');
        await snap('input-recording',demo);
        await demo.locator('[aria-label="Next update"]').click();
        assert.equal(await demo.locator('.ir-down').count(),0);
        await demo.locator('[aria-label="Previous update"]').click();
        assert.equal(await bar.inputValue(),'11');
        await bar.press('End');
        assert(await demo.locator('[aria-label="Next update"]').isDisabled());
        await bar.press('Home');
        assert(await demo.locator('[aria-label="Previous update"]').isDisabled());
    }
    await go('/input-menus/');
    {
        const demo=one('[data-control-demo]');
        const select=demo.locator('select'),pick=name=>demo.locator('[data-'+name+']');
        const frames=JSON.parse(readFileSync('Validation/remapping.json','utf8')).frames;
        assert.equal(await pick('match').textContent(),'25 / 25 matches');
        assert.equal(await select.inputValue(),'8');
        assert.equal(await select.locator('option').count(),frames.length);
        await action(demo,'Move');
        assert.equal(await pick('key').allTextContents().then(x=>x.join('/')),'I/J/K/L');
        await action(demo,'Reset');
        assert.equal(await pick('fire').innerText(),'LMB');
        assert((await pick('detail').innerText()).includes('117'));
        await action(demo,'Reload');
        await action(demo,'Fire a shot');
        assert.equal(await pick('response').innerText(),'Shot fired');
        assert.equal(await demo.locator('.is-held').innerText(),'F');
        await snap('input-menus',demo);
        await pick('next').click();
        assert.equal(await demo.locator('.is-held').count(),0);
        await pick('prev').click();
        assert.equal(await select.inputValue(),'19');
        await demo.locator('summary').click();
        for(const [i,r] of frames.entries()){
            await select.selectOption(String(i));
            assert.equal(await pick('fire').textContent(),r.fireDisplay);
            assert.deepEqual(await pick('key').allTextContents(),r.moveDisplay.split('/'));
            assert.equal(await pick('owner').innerText(),r.uiEnabled?'UI map':'Gameplay');
            assert.equal(await pick('prev').isDisabled(),i===0);
            assert.equal(await pick('next').isDisabled(),i+1===frames.length);
            assert.equal(await demo.locator('.is-next').count(),r.overlay?1:0);
            const rows=await pick('values').locator('[role=row]').evaluateAll(all=>all.map(row=>Array.from(row.children,s=>s.textContent)));
            assert(rows.length===11&&rows.every(([,x,y])=>x===y));
            assert.equal(rows.find(([key])=>key==='Fire path')[1],r.firePath);
            assert(await demo.evaluate(a=>a.scrollWidth<=a.clientWidth+1));
        }
    }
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
