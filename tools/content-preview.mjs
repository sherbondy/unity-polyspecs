// Keep the developer CLI in the distributable Unity package.
import {main} from '../Playground/Packages/com.polyspecs.bridge/Tools~/content.mjs';

if(process.argv.length!==3)throw Error('Pass the exported build directory');
await main([process.argv[2],'--serve']);
