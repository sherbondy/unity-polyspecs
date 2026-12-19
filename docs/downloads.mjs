import {esc,icon} from './design.mjs';
import {bytes,table,code} from './render.mjs';

export function downloadsPage(page,kit){
    const {version,starter,packages}=kit;
    const rows=[
        [starter.file,starter.bytes,starter.sha256,'PolySpecs Arcade'],
        [kit.bundle,kit.bytes,kit.sha256,'Unity SDK'],
        ...packages.map(p=>[p.file,p.bytes,p.sha256,p.name])
    ];
    const release='https://github.com/sherbondy/unity-polyspecs/releases/download/v'+version+'/';
    const link=(i,label)=>`<a class="btn${i?'':' primary'}" download href="/downloads/${rows[i][0]}">${icon('box')}${label}</a>`;
    const choice=(i,description,label)=>`<div class="dl-choice"><div><strong>${rows[i][3]}</strong>
        <span>ZIP · ${bytes(rows[i][1])}</span><p>${description}</p></div>${link(i,label)}</div>`;
    const singles=table(['Package','File'],packages.map(p=>[
        `<code>${esc(p.name)}</code>`,
        `<a download href="/downloads/${p.file}" aria-label="Download ${esc(p.name)}">TGZ · ${bytes(p.bytes)}</a>`
    ]));
    const intro=`PolySpecs ${version} for Unity 6.7 LTS`;
    const body=`<h1>Downloads</h1>
        <p>${intro} · <a href="/releases/">Release notes</a></p>
        <section aria-label="Unity downloads" class="dl-list">
          ${choice(0,`Try ${starter.scenes.length} playable scenes in a complete Unity project. <a href="/arcade/">Open the starter</a>`,'Get Arcade')}
          ${choice(1,'Add the bridge, XR and samples to an existing game. <a href="/install/">Install the SDK</a>','Get the SDK')}
        </section>
        <details><summary>Individual Unity packages</summary>
          <p>Use the same version for all three packages. Install the bridge first.</p>${singles}
        </details>
        <h2>Verify a file</h2>
        <p>Compare an Arcade, SDK or package file with this release. Your browser checks it locally and keeps the file on your computer.</p>
        <div class="dl-check" hidden data-verify-files="${esc(JSON.stringify(rows))}">
          <label><input type="file" accept=".tgz,.zip" aria-describedby="dl-result"><span class="btn">Choose a file</span></label>
          <output id="dl-result" role="status" aria-live="polite">Or drop one ZIP or TGZ here.</output>
        </div>
        <details><summary>Check a SHA-256 digest manually</summary>
          <p>In the download folder, run the command for your system. Compare the result with the entry for your file in the <a href="/downloads/SHA256SUMS.txt">checksum list</a>.</p>
          <p>macOS</p>${code('shasum -a 256 '+kit.bundle,'bash')}
          <p>Windows PowerShell</p>${code('Get-FileHash -Path '+kit.bundle+' -Algorithm SHA256','powershell')}
          <p>Linux</p>${code('sha256sum '+kit.bundle,'bash')}
        </details>
        <h2>Offline manual</h2>
        <p><a href="${release}polyspecs-manual-${version}.zip">Download the manual for ${version}</a> with this release’s Unity files, interactive examples and test reports. Extract the ZIP and follow the instructions in the included README.</p>
        <p>For a project pinned to another version, use the <a href="/archive/">release archive</a>.</p>`;
    page('/downloads/','Downloads',intro,'Explore',body);
}
