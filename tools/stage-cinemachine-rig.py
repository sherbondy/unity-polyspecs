"""Stage the installed Cinemachine 6.7 Brain Update Modes scene and its dependencies."""
import json
import re
from hashlib import sha256
from html import unescape
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit


def check_ui(files, prefix):
    # Unity keeps the version that created the URL as a hint and resolves by GUID.
    # Validate the reference against the pinned file and its own .meta before staging.
    for path, body in files.items():
        if not path.endswith(('.uxml', '.uss', '.tss')):
            continue
        for uri in re.findall(r"""project://database/Assets/Samples/Cinemachine/[^\s"'()]+""", body.decode('utf-8-sig')):
            target = urlsplit(unescape(uri))
            relative = unquote(target.path).split('/', 5)
            ids = parse_qs(target.query, keep_blank_values=True).get('guid', [])
            meta = files.get(prefix + relative[-1] + '.meta', b'')
            guid = re.search(rb'^guid: ([a-f0-9]{32})\r?$', meta, re.M)
            if len(relative) != 6 or not guid or ids != [guid[1].decode('ascii')]:
                raise ValueError('Missing or mismatched Cinemachine UI dependency in ' + path)


def materialize(package, pin, catalog):
    package = package.resolve(strict=True)
    manifest = package / 'package.json'
    if manifest.resolve() != manifest or not manifest.is_file() or manifest.stat().st_size > 65536:
        raise ValueError('Check the local Cinemachine package manifest')
    metadata = json.loads(manifest.read_bytes())
    if (metadata['name'], metadata['version']) != ('com.unity.cinemachine', pin['version']):
        raise ValueError('Use the pinned Cinemachine package')
    prefix = 'Assets/Samples/Cinemachine/' + pin['version'] + '/'
    files = {}
    for name in sorted(pin['metadata']):
        path = prefix + name
        if Path(name).is_absolute() or '..' in Path(name).parts or path not in catalog['files']:
            raise ValueError('Unknown Cinemachine asset')
        file = package / 'Samples~' / name
        for suffix, digest in [('', catalog['files'][path]), ('.meta', pin['metadata'][name])]:
            src = Path(str(file) + suffix)
            if src.resolve() != src or not src.is_file() or src.stat().st_size > 32*1024*1024:
                raise ValueError('Expected a local sample file')
            body = src.read_bytes()
            if sha256(body).hexdigest() != digest:
                raise ValueError('Changed Cinemachine sample file ' + name + suffix)
            files[path + suffix] = body
    check_ui(files, prefix)
    yield from files.items()


def stage(source, lab):
    root = Path(__file__).resolve().parents[1] / 'Validation'
    pin = json.loads((root / 'brain-mode.json').read_bytes())
    catalog = json.loads((root / 'camera-projects.json').read_bytes())
    for name, body in materialize(source, pin, catalog):
        dst = lab / name
        dst.parent.mkdir(parents=True, exist_ok=True)
        with dst.open('xb') as asset:
            asset.write(body)
