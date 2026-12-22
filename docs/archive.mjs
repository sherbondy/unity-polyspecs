import {esc,resultsFilter,icon} from './design.mjs';
import {slug,bytes,copyText} from './render.mjs';

const fileLink=(file,label)=>`<a download class="btn" href="${file.url}">${label} · ${bytes(file.bytes)}</a>`;
const fingerprint=(file,label)=>`<div class="zip-sum"><span>${label}</span><code>${file.sha256}</code>${copyText(label+' SHA-256',file.sha256)}</div>`;
export const anchor=version=>'v-'+slug(version);
export function archive(page,index,kit,parity,releases){
    const title='Release archive',intro='Choose a version to download the Unity SDK or open its matching Arcade project. Use all three packages from the same release.';
    const entries=releases.map(({version,sdk,arcade,title:name,packages},i)=>{
        index(version+' · '+name,'Downloads','/archive/#'+anchor(version));
        const {score,passed}=parity.releases[version];
        const focus=Object.values(parity.priorities[version]).map(esc);
        const project=arcade?fileLink(arcade,'Arcade'):'';
        const parts=kit.packages.map((p,n)=>{
            const url=packages?.[n].url??`/downloads/${p.name}-${version}.tgz`;
            return `<a download href="${esc(url)}">${p.name.split('.').pop()}</a>`;
        });
        return `<details class="archive-row" id="${anchor(version)}" data-item="${version} ${esc(name)}" data-release="${version}"${i?'':' open'}>
            <summary><strong>${version}</strong><span>${esc(name)}</span>${!i?'<small>Latest</small>':''}${icon('arrow')}</summary>
            <div class="archive-body"><div class="actions">${fileLink(sdk,'SDK')}${project}</div>
            <p class="upm-links"><a href="/benchmark/?v=${version}">Parity v1 · ${score}%</a> · ${passed.length} of ${parity.total} checks met${focus.length?'<br>Priorities · '+focus.join(' · '):''}</p>
            <p class="upm-links">Unity packages ${parts.join(' · ')}<a href="#${anchor(version)}">Link to this version</a></p>
            ${fingerprint(sdk,'SDK')}${arcade?fingerprint(arcade,'Arcade'):''}
            </div></details>`;
    });
    const body=`<h1>${title}</h1><p>${intro}</p>
        <p>New here? <a href="/arcade/">Open the starter</a> or <a href="/install/">install the packages</a> in an existing project.</p>
        ${resultsFilter('Find a version or feature')}
        <div class="archives">${entries.join('')}</div>
        <h2>Verify a download</h2>
        <p>Compare the SHA-256 above or in the <a href="/downloads/SHA256SUMS.txt">checksum list</a> with the result of <code>shasum -a 256</code> on the downloaded file.</p>
        <p>Download the current SDK and Arcade ZIPs here. Earlier versions come from <a href="https://github.com/sherbondy/unity-polyspecs/releases">GitHub Releases</a> or <a href="https://github.com/sherbondy/unity-polyspecs/tree/main/docs/releases">pinned revisions</a>. Each SDK ZIP contains all three packages. Select a package name for an individual tarball.</p>`;
    page('/archive/',title,intro,'Downloads',body);
}
