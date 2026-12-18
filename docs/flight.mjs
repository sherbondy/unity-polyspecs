import {flight} from '../tools/flight.mjs';
import {intervalView} from './web/interval-view.js';

export function flightView(run=flight(),score=false){
    return intervalView(run,score);
}
