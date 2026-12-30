// A library can mention an overload that is exercised by a different test.
// Keep execution, call-site attempts and build-only references distinct.
export function dependencyStatus(entry, installed) {
    const [, , program, called, ran] = entry;
    if (ran) return Object.hasOwn(installed, ran[0]) ? 'installed' : 'other';
    if (called) return 'invoked';
    return program ? 'built' : 'missing';
}

export function dependencyStats(entries, installed) {
    let built = 0, calls = 0, original = 0, total = 0;
    for (const entry of entries) {
        if (entry[2]) ++built;
        if (entry[3]) ++calls;
        if (entry[4]) ++total;
        if (dependencyStatus(entry, installed) === 'installed') ++original;
    }
    return {required: entries.length, built, calls, original, total, unseen: entries.length - total};
}

function normalize(value) {
    return value.toLowerCase().replace(/(?:get_|set_|add_|remove_)/g, '')
        .replace(/::|\+/g, '.').replace(/[\s@]/g, '');
}

export function searchDependencies(index, installed, phrase, name, state) {
    const terms = phrase.trim().split(/\s+/).map(normalize).filter(Boolean);
    const id = name ? index.packages.indexOf(name) : -1;
    return index.entries.filter(entry => {
        if (name && !entry[1].includes(id)) return false;
        if (state === 'unseen' ? entry[4] : state && state !== dependencyStatus(entry, installed)) return false;
        if (!terms.length) return true;
        const key = normalize(entry[0]);
        return terms.every(t => key.includes(t));
    });
}
