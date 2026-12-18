// A local Node-API build of the same C++ world used by both NDK targets.
// Restricted to trusted fixtures and the opt-in regression run.
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';

export const driverPath=resolve(process.env.POLYSPECS_PLANAR_DRIVER||'.work/planar-sdk/host/planar_driver.node');
export function nativePlanar(){
    assert(existsSync(driverPath),'Build the host driver with build-planar.py --targets host --node-include <headers>');
    return createRequire(import.meta.url)(driverPath);
}

export function exercisePlanar(makeScene){
    const {openPlanar}=nativePlanar();
    const counts={worlds:0,steps:0,retries:0};
    process.on('exit',()=>{
        console.log('Planar native',JSON.stringify(counts));
    });
    return function create(doc,program,adapter={},module=null){
        if(!doc.world2D)return makeScene(doc,program,adapter,module);
        const config={...doc,world2D:{...doc.world2D,nativeStep:true}};
        return makeScene(config,program,{...adapter,
            openPlanar(){
                const exec=openPlanar();
                counts.worlds++;
                return (a,b)=>{
                    const size=exec(a,b);
                    assert(size>=0,'Native planar solve failed '+size);
                    if(a.byteLength)counts.steps++;else counts.retries++;
                    return size;
                };
            },
            log(line){
                assert(!line.startsWith('Physics2D | script solver:'),line);
                adapter.log?.(line);
            }
        },module);
    };
}
