'use strict';
// Parse a classic Lens script without running any extension or scene code.
// Do not echo source lines. One line can contain an entire serialized scene.
const {readFileSync}=require('node:fs');
const {Script}=require('node:vm');
try {
    const source=readFileSync('Bridge.js','utf8');
    if(!source.trim())throw new Error('Empty script');
    new Script(source,{filename:'Bridge.js'});
    process.stdout.write('ok');
} catch(error) {
    if(error instanceof SyntaxError){
        const location=/^Bridge\.js:(\d+)$/m.exec(error.stack||'');
        const line=location?' line '+location[1]:'';
        const reason=error.message.replace(/[\r\n].*/s,'').replace(/(['"\x60])(?:\\.|(?!\1).)*\1/g,'…').slice(0,120);
        process.stdout.write('Syntax error'+line+'. '+reason);
    }else process.stdout.write('Cannot read the generated Bridge.js file.');
    process.exitCode=1;
}
