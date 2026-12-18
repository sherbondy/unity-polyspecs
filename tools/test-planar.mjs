// Reuse the ordinary tests including signed C# scripts. A negative driver
// result, an unexpected solver switch or a failed assertion fails this run.
import {spawnSync} from 'node:child_process';
import {strict as assert} from 'node:assert';
import {nativePlanar} from './planar-host.mjs';

assert.equal(typeof nativePlanar().openPlanar,'function');
const cases=[
    'box-boundaries','capsules2d','composites','compound-order','compound-curves','contours',
    'edge-radii','effectors','impact','joints','physics-sync','procedural',
    'rally','scene-physics','spawn','substeps'
];
const {status,signal,error}=spawnSync(process.execPath,[
    '--test','--test-concurrency=2',...cases.map(file=>'tests/'+file+'.test.mjs')
],{
    env:{...process.env,POLYSPECS_TEST_PLANAR:'1'},stdio:'inherit'
});
if(error)throw error;
if(signal)throw Error('Native replay interrupted by '+signal);
process.exitCode=status??1;
