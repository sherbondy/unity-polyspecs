// The project pin selects the default editor. Independent reference
// galleries retain the versions that actually produced their data.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

const release=/^\d+\.\d+\.\d+[a-z]\d+$/;
export function editorOf(project=fileURLToPath(new URL('../Playground/',import.meta.url))){
    const source=readFileSync(resolve(project,'ProjectSettings/ProjectVersion.txt'),'utf8');
    const version=source.match(/^m_EditorVersion: (\S+)\r?$/m)?.[1];
    const revision=source.match(/^m_EditorVersionWithRevision: (\S+) \(([0-9a-f]{12})\)\r?$/m);
    assert(version&&release.test(version)&&revision?.[1]===version,'Missing or inconsistent Unity version in ProjectVersion.txt');
    return version;
}

// Unity 6 ships URP and HDRP on 17.x, matching its Editor minor version.
// Preserve the recorded package patch. Require the same package in each
// project used for a combined result.
export function matchingPipeline(unity,versions){
    const match=release.test(unity)&&/^6000\.(\d+)\./.exec(unity);
    assert(match&&versions.length,'Expected Unity 6 and a recorded pipeline version');
    for(const pipeline of versions){
        assert(typeof pipeline==='string'&&/^17\.\d+\.\d+$/.test(pipeline)&&pipeline.split('.')[1]===match[1],
            'Wrong render pipeline for Unity '+unity);
        assert.equal(pipeline,versions[0],'Mixed render pipeline versions');
    }
    return versions[0];
}

export function matchingEditor(records,expected){
    assert(records.length>0,'Missing Unity results');
    const version=expected??records[0]?.unity;
    assert(typeof version==='string'&&release.test(version),'Missing Unity build version');
    for(const row of records){
        assert.equal(row?.unity,version,'Mixed Unity versions in '+(row?.scene||row?.mode||'evidence'));
    }
    return version;
}
