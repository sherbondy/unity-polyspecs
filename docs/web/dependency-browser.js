import {sitePath} from './site-path.js';
import {dependencyStatus, searchDependencies} from './dependency-index.js';

const labels = {
    installed: 'Package runs',
    other: 'Other runs only',
    invoked: 'Call only',
    built: 'Compiled only',
    missing: 'No build'
};

function element(tag, value, className) {
    const node = document.createElement(tag);
    if (value) node.textContent = value;
    if (className) node.className = className;
    return node;
}
function link(text, url) {
    const a = element('a', text);
    a.href = url;
    return a;
}

export function dependencyBrowser(root) {
    if (!root) return;
    const find = name => root.querySelector('[' + name + ']');
    const installed = Object.fromEntries(JSON.parse(root.dataset.installed).map(n => [n, true]));
    const docs = JSON.parse(root.dataset.docLinks);
    const form = root.querySelector('form');
    const status = form.querySelector('[role=status]');
    const loading = find('data-load'), results = find('data-results');
    const next = find('data-next'), previous = find('data-prev'), clear = find('data-clear');
    const keys = ['member', 'package', 'evidence'];
    const pageSize = 8;
    let index, page = 0;
    const format = n => n.toLocaleString('en-US');

    function receipt(name, bit) {
        const directory = Object.hasOwn(installed, name) ? 'unity67-library/simulator' : 'simulator';
        const base = 'https://github.com/sherbondy/unity-polyspecs/blob/v' + root.dataset.dependency;
        const path = base + '/Validation/' + directory + '/' + encodeURIComponent(name) + '.json';
        return link(name + (bit == null ? '' : ' · bit ' + bit), path);
    }
    function describe(entry) {
        const [key, ids, build, called, ran] = entry;
        const state = dependencyStatus(entry, installed);
        const row = element('article', null, 'dependency-row');
        const owner = element('span', ids.map(i => index.packages[i]).join(' · '));
        const header = element('div', null, 'dependency-meta');
        header.append(owner, element('strong', labels[state]));
        row.dataset.state = state;
        const [type, member] = key.split('::');
        const signature = element('code');
        signature.append(element('span', type + '::'), member);
        row.append(header, signature);
        const links = element('div', null, 'dependency-refs');
        if (ran) links.append(receipt(...ran));
        else if (build && !called) links.append(receipt(build));
        if (called && state !== 'installed') {
            const attempt = element('span', 'Call ');
            attempt.append(receipt(...called));
            links.append(attempt);
        }
        if (Object.hasOwn(docs, type)) {
            const [typePage, pages] = docs[type];
            const name = member.split(/[(#]/, 1)[0].replace(/^(get|set|add|remove)_/, '');
            const page = Object.hasOwn(pages, name) ? pages[name] : typePage;
            const unity = 'https://docs.unity3d.com/6000.7/Documentation/ScriptReference/' + page + '.html';
            links.append(link(page === typePage ? 'Unity type' : 'Unity reference', unity));
            if (member.includes('(')) {
                const q = new URLSearchParams({q: type + '.' + name});
                links.append(link('Engine inventory', sitePath('/engine/') + '?' + q));
            }
        }
        if (links.childNodes.length) row.append(links);
        return row;
    }
    function display() {
        const fields = form.elements;
        const hits = searchDependencies(index, installed, ...keys.map(k => fields[k].value));
        const count = hits.length;
        const pages = Math.ceil(count / pageSize);
        page = Math.max(0, Math.min(page, pages - 1));
        const start = page * pageSize, end = Math.min(count, start + pageSize);
        const rows = hits.slice(start, end).map(describe);
        if (!rows.length) rows.push(element('p', 'No matching signatures. Try a shorter name or clear the filters.'));
        results.replaceChildren(...rows);
        const range = count ? format(start + 1) + '–' + format(end) + ' of ' + format(count) : '0';
        status.textContent = range + (count === 1 ? ' signature' : ' signatures');
        find('data-range').textContent = 'Page ' + (page + 1) + ' of ' + pages;
        next.parentElement.hidden = pages <= 1;
        previous.disabled = page === 0;
        next.disabled = page + 1 >= pages;
        clear.hidden = !keys.some(k => fields[k].value);
    }
    function save() {
        const url = new URL(location.href);
        for (const key of keys) {
            const text = form.elements[key].value.trim();
            if (text) url.searchParams.set(key, text);
            else url.searchParams.delete(key);
        }
        if (page) url.searchParams.set('depPage', page + 1);
        else url.searchParams.delete('depPage');
        url.hash = 'look-up-a-dependency';
        history.replaceState(history.state, '', url);
    }
    function restore() {
        if (!index) return;
        const params = new URL(location.href).searchParams;
        for (const key of keys) {
            const input = form.elements[key];
            input.value = (params.get(key) || '').slice(0, 240);
            if (input.selectedIndex < 0) input.selectedIndex = 0;
        }
        const value = Number(params.get('depPage'));
        page = Number.isSafeInteger(value) && value > 0 ? value - 1 : 0;
        display();
    }
    function update(p) {
        page = p;
        display();
        save();
    }
    function turn(delta) {
        update(page + delta);
        const first = results.firstElementChild;
        first.tabIndex = -1;
        first.focus({preventScroll: true});
        root.scrollIntoView({block: 'start'});
    }
    form.addEventListener('submit', event => event.preventDefault());
    form.elements.member.addEventListener('input', () => update(0));
    for (const select of form.querySelectorAll('select')) select.addEventListener('change', () => update(0));
    clear.addEventListener('click', () => {
        form.reset();
        update(0);
        form.elements.member.focus();
    });
    next.addEventListener('click', () => turn(1));
    previous.addEventListener('click', () => turn(-1));
    window.addEventListener('popstate', restore);

    async function read() {
        loading.textContent = 'Loading signatures…';
        try {
            const response = await fetch(sitePath('/reports/package-api67.json'));
            if (!response.ok) throw Error('Unavailable');
            const source = await response.json();
            if (source.schema !== 1 || source.entries?.length !== Number(root.dataset.total))
                throw Error('Invalid inventory');
            index = source;
            restore();
            form.hidden = false;
            loading.hidden = true;
        } catch {
            index = null;
            const retry = element('button', 'Retry');
            retry.type = 'button';
            retry.addEventListener('click', read);
            loading.replaceChildren('Could not load the signature index. ', retry);
        }
    }

    if (location.hash === '#look-up-a-dependency' || !('IntersectionObserver' in window)) {
        read();
    } else {
        const watch = new IntersectionObserver(rows => {
            if (!rows.some(row => row.isIntersecting)) return;
            watch.disconnect();
            read();
        }, {rootMargin:'500px'});
        watch.observe(root);
    }
}
