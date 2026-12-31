"""Bundle the checked static documentation and current Unity downloads for GitHub."""
from argparse import ArgumentParser
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess
import tempfile
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile, ZipInfo

from release_urls import earlier_zip

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'docs/dist'
FOLDER = 'PolySpecsManual'
_names = json.loads((ROOT / 'docs/examples.json').read_bytes())
if (not isinstance(_names, list) or not all(isinstance(n, str) and re.fullmatch(r'[A-Z][A-Za-z0-9]*', n)
                                           for n in _names) or len(set(_names)) != len(_names)):
    raise ValueError('Expected unique C# example names')
TEXT_FILES = {f'examples/{n}.cs.txt': ROOT / 'Validation/Runtime' / f'{n}.cs' for n in _names}
TEXT_FILES['reports/sensor-timing.ndjson.txt'] = ROOT / 'Validation/Fixtures/sensor-timing.ndjson'
for _source, _name in json.loads((ROOT / 'docs/comparison-files.json').read_bytes()):
    if (not re.fullmatch(r'(?:tools/[a-z]+-measures\.mjs|Validation/Players/[A-Z][A-Za-z0-9]+/Interop/[A-Z][A-Za-z0-9]+\.js|(?:Validation/(?:Runtime|PlayMode|Interop|Fixtures)/(?:Clients/)?|Validation/(?:Packages|Players/[A-Z][A-Za-z0-9]+)/Runtime/|tests/)[a-zA-Z0-9.-]+\.(?:txt|cs|patch|mjs|js))', _source)
            or not re.fullmatch(r'(?:reports|examples)/(?:clients/)?[a-zA-Z0-9.-]+\.txt', _name)
            or _name in TEXT_FILES or (ROOT / _source).resolve() != ROOT / _source):
        raise ValueError('Invalid comparison source ' + _source)
    TEXT_FILES[_name] = ROOT / _source


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(body):
    return sha256(body).hexdigest()


def local_name(file):
    name = file.relative_to(DIST).as_posix()
    require(not file.is_symlink() and file.resolve() == file and
            re.fullmatch(r'[\w./+-]+', name) and
            not any(part.startswith('.') for part in file.relative_to(DIST).parts),
            'Unexpected build path ' + name)
    return name


def earlier_download(row, key, versions):
    """Use immutable Git archives, or the published release for the preceding SDK."""
    version, item = row['version'], row[key]
    name = 'polyspecs-' + ('arcade-' if key == 'arcade' else '') + version + '.zip'
    require(item['file'] == name, 'Unexpected artifact name')
    data = (ROOT / 'docs/releases' / name).read_bytes()
    require(len(data) == item['bytes'] and digest(data) == item['sha256'], 'Archive mismatch ' + name)
    return earlier_zip(version, name, versions[version])


def numeric_digests():
    """Regenerate the two numerical probes from their signed reference pairs."""
    source = """
    import {createHash} from 'node:crypto';
    import {numericFiles} from './docs/numeric-files.mjs';
    const assets = {};
    numericFiles((name,data) => {
        if(Object.hasOwn(assets,name)) throw Error('Duplicate measurement file');
        assets[name] = createHash('sha256').update(data).digest('hex');
    });
    console.log(JSON.stringify(assets));
    """
    assets = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', source], cwd=ROOT))
    require(assets and all(re.fullmatch(r'reports/values/(?:compass|lattice)-[a-f0-9]{16}(?:\.cs\.txt|-\d+\.bin)', k)
                           for k in assets), 'Unexpected numerical comparison files')
    return assets


def contents(values):
    for file in DIST.rglob('*'):
        name = local_name(file)
        if file.is_dir():
            continue
        require(file.is_file(), 'Unexpected file ' + name)
        if name == 'downloads/index.html' or not name.startswith('downloads/'):
            require(file.suffix in {'.css', '.html', '.jpg', '.js', '.json', '.png', '.svg', '.woff2'} or
                    name in TEXT_FILES or name in values or
                    (re.fullmatch(r'reports/cloth/sheet-[0-5]\.bin', name) and file.stat().st_size == 110 * 143 * 18),
                    'Unknown manual file ' + name)
            yield name, file.read_bytes()


def prepare():
    values = numeric_digests()
    files = dict(contents(values))
    for name, expected in values.items():
        require(name in files and digest(files[name]) == expected, 'Missing or outdated comparison ' + name)
    for name, source in TEXT_FILES.items():
        require(files.get(name) == source.read_bytes(), 'Missing or outdated text file ' + name)
    downloads = DIST / 'downloads'
    kit = json.loads((downloads / 'packages.json').read_bytes())
    version = kit['version']
    require(version == json.loads(files['reports/parity.json'])['version'] ==
            json.loads(files['reports/library-results67.json'])['version'] ==
            json.loads((ROOT / 'Playground/Packages/com.polyspecs.bridge/package.json').read_bytes())['version'],
            'Rebuild the manual for the current SDK')
    history = json.loads((downloads / 'history.json').read_bytes())
    versions = json.loads((ROOT / 'docs/releases/versions.json').read_bytes())
    require(version == history[0]['version'] and set(versions) == {r['version'] for r in history} and
            all(re.fullmatch(r'\d+\.\d+\.\d+', r['version']) for r in history), 'Unexpected release index')
    current = [history[0]['sdk'], history[0]['arcade'], *kit['packages']]
    require(len(current) == 5 and len({r['file'] for r in current}) == 5 and
            current[0]['file'] == kit['bundle'] and current[1]['file'] == kit['starter']['file'],
            'Missing a Unity download')
    for item in current:
        name = item['file']
        require(Path(name).name == name and name.endswith((f'-{version}.tgz', f'-{version}.zip')),
                'Unexpected package ' + name)
        data = (downloads / name).read_bytes()
        require(len(data) == item['bytes'] and digest(data) == item['sha256'], 'Incorrect download ' + name)
        files['downloads/' + name] = data
    for key in ['packages.json', 'SHA256SUMS.txt']:
        files['downloads/' + key] = (downloads / key).read_bytes()
    sums = files['downloads/SHA256SUMS.txt'].decode().splitlines()
    for item in current:
        require(item['sha256'] + '  ' + item['file'] in sums, 'Missing download digest')
    for name in ('polyspecs-usage.zip', 'harbor-grade.zip'):
        body = (downloads / name).read_bytes()
        require(digest(body) + '  ' + name in sums, 'Missing digest ' + name)
        files['downloads/' + name] = body
    archive = files['archive/index.html'].decode()
    for row in history[1:]:
        for key in ('sdk', 'arcade'):
            if key not in row:
                continue
            old = row[key]['url']
            new = earlier_download(row, key, versions)
            require(archive.count('href="' + old + '"') == 1, 'Missing archive entry ' + old)
            archive = archive.replace('href="' + old + '"', 'href="' + new + '"')
            row[key]['url'] = new
        # Earlier SDK ZIPs contain their three original tarballs.
        anchor = '#v-' + row['version'].replace('.', '-')
        target = r'(?:/downloads/|https://github\.com/sherbondy/unity-polyspecs/releases/download/v' + re.escape(row['version']) + '/)'
        pattern = r'Unity packages (?:<a download href="' + target + r'[^"/]+\.tgz">[\w-]+</a>(?: · )?){3}(?=<a href="' + re.escape(anchor) + '")'
        archive, count = re.subn(pattern, 'Packages included in SDK ZIP. ', archive)
        require(count == 1, 'Expected one historical package group for ' + row['version'])
    files['archive/index.html'] = archive.encode()
    files['downloads/history.json'] = (json.dumps(history, ensure_ascii=False, indent=2) + '\n').encode()
    for path, body in files.items():
        if path.endswith(('.html', '.js', '.json')):
            for url in re.findall(rb'(?<=["\x27])/((?:downloads|examples)/[\w.+/-]+)', body):
                require(url.decode() in files, 'Missing ' + url.decode() + ' in ' + path)
    files['README.txt'] = f"""PolySpecs {version} manual

Open a terminal in the folder that contains PolySpecsManual and run

python3 -m http.server 8000 --bind 127.0.0.1 --directory PolySpecsManual

Visit http://127.0.0.1:8000/ in your browser. Press Ctrl+C when finished.

Search, samples, reports and the bundled SDK work offline. The Unity Editor,
Lens Studio, external references and older downloads are separate.
""".encode()
    return version, files


def write_manual(output, files):
    with ZipFile(output, 'w') as z:
        for name, body in sorted(files.items()):
            entry = ZipInfo(FOLDER + '/' + name, (2020, 1, 1, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            compressed = name.endswith(('.woff2', '.jpg', '.png', '.tgz', '.zip'))
            z.writestr(entry, body, ZIP_STORED if compressed else ZIP_DEFLATED, compresslevel=8)
    with ZipFile(output) as z:
        require(len(z.namelist()) == len(files) and all(
            z.read(FOLDER + '/' + name) == body for name, body in files.items()), 'Manual verification failed')


if __name__ == '__main__':
    args = ArgumentParser(description=__doc__)
    args.add_argument('--browser', action='store_true', help='Check the extracted manual in Chromium.')
    args.add_argument('--save', action='store_true', help='Save a release ZIP in Builds/Manual.')
    options = args.parse_args()
    version, files = prepare()
    work = ROOT / '.work'
    require(work.resolve() == work, 'Expected local scratch storage')
    work.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=work, prefix='manual-') as temp:
        output = Path(temp) / f'polyspecs-manual-{version}.zip'
        write_manual(output, files)
        print(output.name, len(files), 'files,', output.stat().st_size, 'bytes, SHA-256', digest(output.read_bytes()))
        if options.browser:
            with ZipFile(output) as z:
                z.extractall(temp)
            subprocess.run(['node', 'tools/test-docs.mjs', '--manual', str(Path(temp) / FOLDER)],
                           cwd=ROOT, check=True)
        if options.save:
            target = ROOT / 'Builds/Manual'
            require(target.resolve() == target, 'Unexpected output folder')
            target.mkdir(parents=True, exist_ok=True)
            output.replace(target / output.name)
