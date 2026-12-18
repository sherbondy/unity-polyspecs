import test from 'node:test';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {editorOf,matchingEditor,matchingPipeline} from '../tools/unity-version.mjs';

const read=name=>JSON.parse(readFileSync(new URL('../Validation/'+name+'.json',import.meta.url)));
const target=editorOf();

test('URP and HDRP comparisons preserve the pipeline version used by each matched project',()=>{
    const archived=read('Packages/environments'),samples=read('sample-audits');
    assert.equal(matchingPipeline(archived.unity,[archived.version]),archived.version);
    assert.equal(matchingPipeline(samples.unity,[samples.urp]),samples.urp);
    assert.equal(matchingPipeline('6000.7.1f1',['17.7.0','17.7.0']),'17.7.0');
    for(const versions of [[],[null],['17.2.0'],['17.7.x'],['17.7.0','17.7.1']])
        assert.throws(()=>matchingPipeline('6000.7.1f1',versions));
});
test('Local usage analysis detects nonstandard Editor locations and rejects mismatched assemblies',()=>{
    execFileSync('python3',['-B','-c',String.raw`
from pathlib import Path
from tempfile import TemporaryDirectory
import sys, plistlib
sys.path.insert(0,"tools")
from usage import editor_version, MATCH
with TemporaryDirectory() as tmp:
    base=Path(tmp)
    primary=MATCH[1]
    contents=base/"custom path/Unity.app/Contents"
    contents.mkdir(parents=True)
    assemblies=base/"sample/Library/ScriptAssemblies"
    assemblies.mkdir(parents=True)
    settings=base/"sample/ProjectSettings/ProjectVersion.txt"
    settings.parent.mkdir()
    def rejected():
        try:
            editor_version(contents, assemblies)
        except ValueError:
            return
        raise AssertionError("Expected mismatch")
    rejected()
    settings.write_text("m_EditorVersion: "+primary+"\n")
    assert editor_version(contents, assemblies)==primary
    info=contents/"Info.plist"
    info.write_bytes(plistlib.dumps(dict(CFBundleVersion=primary)))
    assert editor_version(contents, assemblies)==primary
    settings.write_text("m_EditorVersion: 6000.1.1f1\n")
    rejected()
    settings.unlink()
    assert editor_version(contents, assemblies)==primary
    info.write_bytes(plistlib.dumps(dict(CFBundleVersion="custom")))
    rejected()
`]);
});

test('A missing or mixed Unity version cannot establish an Editor comparison',()=>{
    assert.throws(()=>matchingEditor([]));
    assert.throws(()=>matchingEditor([{}]));
    assert.throws(()=>matchingEditor([{unity:'latest'}]));
    const secondary='6000.0.1f1';
    assert.equal(matchingEditor([{unity:secondary},{unity:secondary}]),secondary);
    assert.throws(()=>matchingEditor([{unity:secondary},{unity:target}]));
    assert.throws(()=>matchingEditor([{unity:secondary}],target));
    assert.throws(()=>matchingEditor([{unity:target},{}]));
});

test('The current SDK test suites and Arcade exports use the pinned Unity Editor',()=>{
    for(const mode of ['edit','play']){
        const suite=read(mode+'-mode');
        matchingEditor([suite],target);
        assert.equal(suite.mode,(mode==='edit'?'Edit':'Play')+' Mode');
        assert.ok(suite.checks.length>0);
        assert.equal(suite.checks.length,new Set(suite.checks.map(t=>t.name)).size);
        for(const check of suite.checks){
            assert.ok(check.name.startsWith('PolySpecs.Checks.'));
            assert.equal(check.result,'Passed',check.name);
        }
    }
    const arcade=read('arcade'),kit=read('starter'),comparison=read('arcade-exports');
    const receipt=read('simulator/kit-starter');
    matchingEditor([kit,comparison,receipt,...arcade],target);
    assert.equal(kit.packageSha256,receipt.packageSha256);
    assert.equal(kit.sha256,comparison.starter);
    assert.equal(comparison.rows.length,arcade.length);
    assert.deepEqual(new Set(kit.scenes.map(t=>t.scene)),new Set(arcade.map(t=>t.scene)));
    for(const sample of arcade){
        const actual=read('simulator/'+sample.slug);
        const pair=comparison.rows.find(t=>t.slug===sample.slug);
        matchingEditor([actual],target);
        assert.equal(actual.scriptSha256,sample.scriptSha256);
        assert.equal(actual.packageSha256,sample.sha256);
        assert.equal(pair.sourceSpk,sample.sha256);
        assert.equal(pair.scriptSha256,sample.scriptSha256);
    }
});

test('Recording Unity results rejects stale files, mixed sessions and incomplete suites',()=>{
    execFileSync('python3',['-B','-c',String.raw`
from pathlib import Path
from tempfile import TemporaryDirectory
from runpy import run_path
import json
import unittest

tools = run_path("tools/record-tests.py")
check = unittest.TestCase()
record = tools["verified"]
save = tools["publish"]
with TemporaryDirectory() as temp:
    root = Path(temp)
    settings = root / "Playground/ProjectSettings/ProjectVersion.txt"
    settings.parent.mkdir(parents=True)
    version = "6000.1.1f1"
    revision = "ac34fe785ec0"
    settings.write_text(f"m_EditorVersion: {version}\nm_EditorVersionWithRevision: {version} ({revision})\n")
    xml = root / "TestResults.xml"
    log = root / "Editor.log"
    result = root / "Validation/edit-mode.json"
    result.parent.mkdir()
    log.write_text(f"Initialize engine version: {version} ({revision})\nSaving results to: {xml}\n"
                   "[Pipeline] [TestResultCollector] Run finished: 1 total, 1 passed, 0 failed\n")
    xml.write_text("""<test-run result="Passed" passed="1" total="1" testcasecount="1"
          start-time="2025-10-15 08:00:00Z" end-time="2025-10-15 08:00:01Z">
        <test-suite type="Assembly" name="PolySpecs.Checks.Editor.dll">
        <properties><property name="platform" value="EditMode"/><property name="_PID" value="102"/></properties>
        <test-case result="Passed" fullname="PolySpecs.Checks.Editor.Options.Input(&quot;Left&quot;,2)"/>
        </test-suite></test-run>""")
    report = record(xml, log, "edit", 1000, 102)
    check.assertEqual(report["unity"], version)
    check.assertRaises(ValueError, record, xml, log, "edit", 1000, 103)
    check.assertRaises(ValueError, record, xml, log, "play", 1000, 102)
    check.assertRaises(ValueError, record, xml, log, "edit", 1800000000)
    result.write_text(json.dumps({"checks": [{"name":"PolySpecs.Checks.Editor.Gate.Other"}]}))
    check.assertRaises(ValueError, save, report, "edit", root)
    check.assertRaises(ValueError, save, dict(report, revision="000000000000"), "edit", root)
    result.write_text(json.dumps({"checks": []}))
    save(report, "edit", root)
    check.assertEqual(json.loads(result.read_text())["checks"], report["checks"])
    check.assertNotIn(temp, result.read_text())
    log.write_text(log.read_text().replace("1 passed", "0 passed"))
    check.assertRaises(ValueError, record, xml, log, "edit", 1000, 102)
`]);
});
