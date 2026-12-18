import {readFileSync} from 'node:fs';
import {frameSummary} from '../Playground/Packages/com.polyspecs.bridge/Tools~/frame-times.mjs';
import {flightView} from './flight.mjs';

export function scoreView(){
    const run=JSON.parse(readFileSync('Validation/simulator/scorecard.json','utf8'));
    const {clock,entries,updates}=run.comparison;
    // Keep the original frame numbers in the raw report. Show the 300
    // update intervals as one window, starting at the first label change.
    if(run.errors||run.warningCount||!run.signatureVerified||updates.skip!==63||updates.count!==300)
        throw Error('Incomplete Score Card run');
    const series=entries.slice(updates.skip,updates.skip+updates.count);
    const summary=frameSummary({source:run.runner,entries:series,clock});
    if(summary.elapsedNs!==updates.elapsedNs||summary.slowest!==updates.slowest-updates.skip)
        throw Error('Inconsistent Score Card timing');
    return flightView({entries:series,summary},true);
}
