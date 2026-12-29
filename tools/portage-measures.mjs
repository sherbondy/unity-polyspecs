import {pairedValues} from './paired-values.mjs';

export const {capture:capturePortage,verify:verifyPortage,checkLayout}=pairedValues({
    title:'Portage',stages:[
        ['Build two piers',8],
        ['Map both launches',105],
        ['Enable ferry crossing',94],
        ['Queue both agents',45],
        ['Arrive at a route',90],
        ['Change the path costs',132],
        ['Reset one route',88],
        ['Disable the ferry',134],
        ['Reopen and retarget',88],
        ['Warp back',45],
        ['Idle agent settings',132],
        ['Overlapping requests',220],
        ['Valid paths with new filters',88],
        ['Clear stopped paths',176],
        ['Install on same pier',133],
        ['Repath after new costs',88],
        ['Toggle an unused link',88],
        ['Restore link',88],
        ['Release surface',46]
    ],
    checks:19,methods:12,calls:97,
    sources:['Players/Portage/Runtime/PortageTrial.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.00015
});
