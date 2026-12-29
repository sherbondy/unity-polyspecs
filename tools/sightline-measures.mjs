import {pairedValues} from './paired-values.mjs';

export const {capture:captureSightline,verify:verifySightline,checkLayout}=pairedValues({
    title:'Sightline',stages:[
        ['authored graphic and two dynamic casters',17],
        ['render priority tiebreaker',17],
        ['lower render priority',17],
        ['override differs from base',17],
        ['mask camera',17],
        ['reject UI target',17],
        ['disable remaining caster',17],
        ['restore canvas with changed order',17],
        ['restore physics and custom',17],
        ['explicit data filter suppresses custom',17],
        ['reparent and read root',17],
        ['detach and change parent order',17],
        ['destroy custom component',17],
        ['destroy derived physics component',17],
        ['recreate camera caster',17],
        ['disable camera caster',17],
        ['re-enable and restore custom',17],
        ['custom wins sort order',17],
        ['clone with nondefault mask',17],
        ['verify cloned settings',17],
        ['clear cloned mask',17]
    ],
    checks:147,methods:20,calls:70,
    sources:['Players/Sightline/Runtime/SightlineTrial.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.0001
});
