import {readFileSync} from 'node:fs';
import {indexComparisons} from './probe-layouts.mjs';

const read=file=>JSON.parse(readFileSync(new URL('../Validation/Players/'+file,import.meta.url)));
export const comparisons=indexComparisons(read('comparisons.json'),read('probes.json'));
