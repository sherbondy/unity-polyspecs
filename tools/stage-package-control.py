"""Copy only the verified runtime inputs for one installed-package control."""
from hashlib import sha256
import json
from pathlib import Path
import re
import runpy
import struct

IMPORTS = runpy.run_path(str(Path(__file__).with_name('library-imports.py')))
PIN = json.loads((IMPORTS['BASE'] / 'imports.json').read_bytes())['primary']['packages']
ROOTS = {label: row[1] for label, row in IMPORTS['STORE'].items()}
ROOTS['TextMesh Pro'] = 'TextMesh Pro'
TMP = ('TextMesh Pro',)
CONTROLS = {
    **dict.fromkeys(('Ribbon', 'Podium', 'Keynote', 'Watermark', 'Magazine', 'Scenery', 'Lexicon', 'Orchard'), TMP),
    **dict.fromkeys(('Footbridge', 'Zenith'), ('Final IK',)),
    **dict.fromkeys(('Gyrostat', 'Ballast', 'Sundial'), ('DOTween',)),
    'Typecase': (*TMP, 'Damage Numbers Pro'),
    'Revive': (*TMP, 'Damage Numbers Pro'),
    'Fanfare': (*TMP, 'Damage Numbers Pro', 'DOTween'),
    **dict.fromkeys(('Flint', 'Peridot',), ('Final IK',)),
    **dict.fromkeys(('Amber', 'Cobalt',), (*TMP, 'Damage Numbers Pro')),
    **dict.fromkeys(('Citrine', 'Graphite', 'Heliodor', 'Jade', 'Lazuli', 'Obsidian', 'Palmtop', 'Spinel', 'Topaz',), TMP),
    **dict.fromkeys(('Beryl',), ('DOTween',)),
}
FACES = ['DamageNumbersPro/Fonts/DNP' + name + '.ttf' for name in ('Bloody', 'Fire', 'Pixel', 'Saw', 'Smeary')]
FACES.append('TextMesh Pro/Fonts/LiberationSans.ttf')


def collection(fonts):
    # The sfnt table offsets in a TTC are measured from the collection origin.
    table = bytearray(struct.pack('>4sII', b'ttcf', 65536, len(FACES))) + bytearray(4 * len(FACES))
    for i, name in enumerate(FACES):
        source = bytearray(fonts[name])
        at = len(table)
        struct.pack_into('>I', table, 12 + 4*i, at)
        for j in range(struct.unpack_from('>H', source, 4)[0]):
            index = 12 + 16*j + 8
            start, length = struct.unpack_from('>II', source, index)
            if start + length > len(source) or at % 4:
                raise ValueError('Invalid font table')
            struct.pack_into('>I', source, index, at + start)
        table.extend(source)
    return bytes(table)


def write(target, data):
    target.parent.mkdir(parents=True, exist_ok=True)
    with target.open('xb') as f:
        f.write(data)


def verified(assets, package):
    # Bind the original GUID to each file digest before selecting any sources.
    # A missing or modified purchase cannot silently fall back to a test stub.
    root = assets / ROOTS[package]
    if root.resolve() != root:
        raise ValueError('Unexpected linked dependency')
    files = IMPORTS['contents'](root)
    hashes, payload = [], {}
    for key, path in files.items():
        meta = files.get(key + '.meta')
        if path.suffix == '.meta' or not meta:
            continue
        note = meta.read_bytes()
        guid, = re.findall(r'^guid:\s*([a-f0-9]{32})\s*$', note.decode('utf-8-sig'), re.M)
        body = path.read_bytes()
        hashes.append((guid, sha256(body).hexdigest()))
        parts = Path(key).parts
        if 'Editor' in parts:
            continue
        # The TMP settings, atlas, font and shader references are one import.
        if (parts[0] in ('Resources', 'Fonts', 'Shaders') if package == 'TextMesh Pro'
                else path.suffix in ('.cs', '.asmdef', '.dll', '.ttf')):
            target = path.relative_to(assets).as_posix()
            payload[target] = body
            payload[target + '.meta'] = note
    if IMPORTS['digest'](hashes) != PIN[package]['installedSha256']:
        raise ValueError('Check the local version and complete import of ' + package)
    return payload


def stage(source, lab):
    assets = source / 'Assets'
    requires = CONTROLS[lab.name]
    data = {}
    for name in requires:
        data.update(verified(assets, name))
    if lab.name == 'Typecase':
        write(lab / 'Assets/Typecase/Collection.ttc', collection(data))
    for key, value in data.items():
        if key.startswith('DamageNumbersPro/') and (lab.name == 'Typecase' or key.endswith(('.ttf', '.ttf.meta'))):
            continue
        write(lab / 'Assets' / key, value)
    if 'DOTween' in requires:
        for ext, digest in (
            ('', '4c925766e98f9bd23bd232dd25e589a5504782a56d0202c497ed9559ae59221e'),
            ('.meta', 'aa1a754dd59fcb911fea3968f081af2e9fb18bc910eff6b1b6ff2c1fcbedcd34'),
        ):
            path = assets / ('Resources/DOTweenSettings.asset' + ext)
            if path.resolve() != path or sha256(path.read_bytes()).hexdigest() != digest:
                raise ValueError('Use the original DOTween settings from the installed control')
            write(lab / path.relative_to(source), path.read_bytes())
