"""Read a Unity Play Mode result or an independent Metal player measurement."""
import argparse
import hashlib
import json
from pathlib import Path
import re
from xml.etree import ElementTree


def check(condition, message):
    if not condition:
        raise ValueError(message)


def play_result(path, label):
    name, test, checks = {
        'scenecopies': ('SceneCopies', 'SceneCopies37.Loads', 25),
        'handpad': ('HandPad', 'HandPad38.Neutral', 12),
        'wake': ('Wake', 'Wake38.Sequence', 14),
        'gate': ('Gate', 'Gate38.Crosses', 99),
        'capacity': ('Capacity', 'Capacity38.Loads', 42),
    }[label]
    root = ElementTree.parse(path).getroot()
    cases = root.findall('.//test-case')
    check(len(cases) == 1 and cases[0].get('fullname') == test and
          cases[0].get('result') == 'Passed' and root.get('result') == 'Passed',
          f'Run {test} alone in Play Mode')
    lines = re.findall(r'^MEASURE: ([^\r\n]+)', cases[0].findtext('output') or '', re.M)
    summary = name + (' neutral' if label == 'handpad' else ' PASS')
    check(lines == [f'{summary} {checks}'], 'Missing or inconsistent Play Mode measurement')
    return dict(test=cases[0].get('fullname'), summary=summary, checks=checks)


def metal_result(folder, unity):
    log = folder / 'device.log'
    dll = folder / 'Check.app/Contents/Resources/Data/Managed/Assembly-CSharp.dll'
    check(dll.stat().st_mtime_ns <= log.stat().st_mtime_ns, 'Rerun the current player')
    text = log.read_text()
    samples = re.findall(r'^ResidentCopy Player \| (\S+) \| (\w+) \| (\d+) \| (\d+) \| (\d+)'
                         r' \| ResidentCopy PASS$', text, re.M)
    check(len(samples) == 1 and 'Exception' not in text, 'Missing, duplicated or failed player measurement')
    version, api, checks, tex, cube = samples[0]
    check(version == unity and api == 'Metal' and (checks, tex, cube) == ('40', '7', '3'),
          'Check the Unity version, player backend and measured values')
    return dict(unity=version, api=api, checks=int(checks), textureCPU=int(tex),
                cubeCPU=int(cube), assembly=hashlib.sha256(dll.read_bytes()).hexdigest())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('build', type=Path, help='Lens build folder with report.json')
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument('--play', type=Path, help='Unity Play Mode NUnit XML')
    source.add_argument('--player', type=Path, help='ResidentPlayer folder with Check.app and device.log')
    args = parser.parse_args()
    path = args.build / 'report.json'
    report = json.loads(path.read_bytes())
    label = 'scenecopies' if args.play else 'residentcopy'
    if args.play:
        for key in ('capacity', 'gate', 'handpad', 'wake'):
            if report.get('packageId') == 'dev.polyspecs.tests.' + key:
                label = key
    check(report.get('accepted') and report.get('signatureVerified') and
          report.get('packageId') == 'dev.polyspecs.tests.' + label, 'Wrong or unsigned build')
    if args.play:
        check(path.stat().st_mtime_ns <= args.play.stat().st_mtime_ns, 'Rerun Play Mode after building')
        name, record = 'reference.json', play_result(args.play, label)
    else:
        name, record = 'player.json', metal_result(args.player, report['unity'])
    target = args.build / name
    if target.exists():
        check(json.loads(target.read_bytes()) == record, 'Measurement changed. Use a fresh export')
    else:
        with target.open('x') as f:
            json.dump(record, f)
            f.write('\n')
    print(name, record)


if __name__ == '__main__':
    main()
