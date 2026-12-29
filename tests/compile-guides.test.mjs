import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {readFileSync, readdirSync} from 'node:fs';

const script = 'tools/compile-guides.py';

test('Each C# example in the public manual has a distinct source file',()=>{
    const expected = readdirSync('Manual').filter(f=>f.endsWith('.md')).sort().flatMap(file=>{
        const text = readFileSync('Manual/'+file,'utf8');
        return [...text.matchAll(/^`{3}csharp\s*$/gm)].map((_,i)=>file.slice(0,-3)+'-'+(i+1)+'.cs');
    });
    const output = execFileSync('python3',['-B',script,'--list'],{encoding:'utf8'}).trim().split('\n');
    assert.ok(expected.length>100);
    assert.deepEqual(output,expected);
    assert.equal(new Set(output).size,output.length);
});

test('The guide check maps diagnostics to the document and refuses partial or unhosted fragments',()=>{
    execFileSync('python3',['-B','-c',String.raw`
import runpy, tempfile
from pathlib import Path
api = runpy.run_path('tools/compile-guides.py')
with tempfile.TemporaryDirectory() as work:
    root = Path(work)
    doc = root/'Empty.md'
    ticks = chr(96)*3
    def example(code, closed=True):
        doc.write_text('# Guide\n\n'+ticks+'csharp\n'+code+'\n'+(ticks if closed else ''))
        return list(api['examples'](root))
    name, src = example('public sealed class Foo {}')[0]
    assert name == 'Empty-1.cs' and '#line 4 "Manual/Empty.md"' in src and 'public sealed class Foo {}' in src
    for code,closed,reason in [('var x = 1;',True,'enclosing declaration'),('class Foo {}',False,'Unmatched')]:
        try:
            example(code,closed)
        except ValueError as error:
            assert reason in str(error)
        else:
            raise AssertionError('example skipped or changed')
    doc = doc.rename(root/'Physics.md')
    name, src = example('void Jump() { Debug.Log(Time.time); }')[0]
    assert 'using Unity.Collections;' in src and '#line 4 "Manual/Physics.md"' in src
    assert 'void Jump() { Debug.Log(Time.time); }' in src
`]);
});

test('Guide compilation requires the original generated Input System type',()=>{
    const result = spawnSync('python3',['-B',script],{encoding:'utf8'});
    assert.equal(result.status,1);
    assert.match(result.stderr,/Use --rally/);
    assert.doesNotMatch(result.stderr,/Traceback/);
});
