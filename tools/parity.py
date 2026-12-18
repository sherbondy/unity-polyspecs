"""Score fixed PolySpecs v1 acceptance cases and independently count published binding names.

Use --write to refresh a new release. --history reads the pinned release trees without
running archived code. The default check works offline, even in a shallow CI checkout.
"""
from argparse import ArgumentParser
from functools import lru_cache
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import re
import subprocess
import tarfile
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
RESULT = ROOT / 'Validation/parity.json'
PACKAGE = 'Playground/Packages/com.polyspecs.bridge/'
BINDINGS = PACKAGE + 'Runtime~/bindings.json'
SURVEY = ROOT / 'Validation/usage.json'
RELEASES = ROOT / 'docs/releases'
GROUPS = {}
TESTS = {}


def package(row):
    return (row.get('signatureVerified') is True and
            type(row.get('packageBytes')) is int and
            0 < row.get('packageBytes', 0) <= 25_000_000)


def preview(label, *markers):
    def check(row):
        trace = row.get('checkpoints', [])
        return (package(row) and row.get('runner') == 'Lens Studio Simulator' and
                row.get('label') == label and row.get('mode') == 'Standalone' and
                row.get('warningCount') == 0 and row.get('errors') == 0 and row.get('status') != 'failed' and
                re.fullmatch('[a-f0-9]{64}', row.get('packageSha256', '')) and
                re.fullmatch('[a-f0-9]{64}', row.get('scriptSha256', '')) and
                any('ready |' in line for line in trace) and
                any(line.startswith('60 frames |') for line in trace) and
                not any(re.search('FAIL|FAULT|Exception', line) for line in trace) and
                all(any(text in line and line.endswith('PASS') for line in trace)
                    for text in markers))
    return 'simulator/' + label, check


def fabric(rate):
    label = 'cloth-' + rate
    _, clean = preview(label)
    api = rate == 'api'
    names = ['wind', 'vertical capsule', 'two rotating capsules', 'tapered sphere pair', 'gravity',
             'limited travel and mass']
    marker = ('Cloth components | 490 values, 110 frames, 15730 vertices sampled' if api else
              f'Cloth {rate} Hz, 110 frames, 6 visible meshes, 94380 positions and normals sampled')

    def passed(row):
        if not clean(row) or row['packageId'] != 'dev.polyspecs.tests.fabric' or row['nativeBytes'] <= 0:
            return False
        result = row['cloth']
        digest = [result['referenceSha256'], result['readbackSha256'], row['scriptSha256'], row['packageSha256']]
        if (row['checkpoints'].count(marker) != 1 or len(set(digest)) != 4 or
                not all(re.fullmatch('[a-f0-9]{64}', s) and len(set(s)) > 1 for s in digest) or
                result['frames'] != 110 or result['rate'] != rate or row['triangles'] != 240 or
                row['meshCount'] != 1 or row['scripts'] != (7 if api else 6) or row['objects'] != (23 if api else 22)):
            return False
        if api:
            return (result['values'] == 490 and result['positions'] == 15730 and result['disabledFrames'] == 17 and
                    0 <= result['peakValueError'] < 1e-6 and 0 <= result['meanMm'] <= result['peakMm'] < 1)
        return (result['positions'] == result['normals'] == 94380 and
                result['quantizationMm'] == 0.0264299 and [s['name'] for s in result['rows']] == names and
                all(s['pins'] == 13 and s['positions'] == s['normals'] == 15730 and
                    0 <= s['meanMm'] <= s['peakMm'] < 10 - result['quantizationMm'] and
                    0 <= s['meanDegrees'] <= s['peakDegrees'] < 5 and 1 <= s['peakFrame'] <= 110 and
                    0 <= s['peakVertex'] < 143 and (20 if i == 4 else 200) < s['maxMotionMm'] < 1000
                    for i, s in enumerate(result['rows'])))
    return 'simulator/' + label, passed


def cloth_runs(reports):
    # The four clocks have distinct inputs and captures. Every observation
    # must have been made with the same solver build and shared Unity rig.
    rows = [reports[name] for name, _ in TESTS['cloth']]
    shared = rows[0]['sources']
    return (len(shared) >= 12 and all(re.fullmatch('[a-f0-9]{64}', h) for h in shared.values()) and
            all(all(r['sources'].get(k) == h for k, h in shared.items()) for r in rows) and
            len({r['unity'] for r in rows}) == 1 and
            all(len({r[k] for r in rows}) == len(rows) for k in ('scriptSha256', 'packageSha256')) and
            all(len({r['cloth'][k] for r in rows}) == len(rows) for k in ('referenceSha256', 'readbackSha256')))


def case(key, name, *proofs):
    if key in TESTS or not re.fullmatch('[a-z-]+', key):
        raise ValueError('Unexpected or duplicate case ' + key)
    GROUPS[area].append(dict(id=key, name=name, reports=[p for p, _ in proofs]))
    TESTS[key] = proofs


def controllers(data):
    rows = data['behaviours']
    return (package(data['summary']) and data['summary']['frames'] >= 120 and
            len({r['project'] for r in rows}) >= 17 and len(rows) >= 35 and
            all(r['pass'] and r['compiled'] for r in rows))


# Cross-check the offline runs against both the package and script exercised
# in Lens Studio. A second export of the same scene needs a fresh replay.
def workflow(reports, key):
    data = reports['workflows']
    runs = data['demos']
    schedules = [[15], [30], [60], [90], [120], [90, 60, 27, 15, 80]]
    scenarios = ['address', 'lookup'] if key == 'assets' else ['spatial']
    for name in scenarios:
        trace = reports['simulator/' + name]
        run = runs[name]
        package_id = 'room' if name == 'spatial' else name
        if (trace['unity'] != data['unity'] or trace['packageId'] != 'dev.polyspecs.tests.' + package_id
                or any(run[k] != trace[k] for k in ('scriptSha256', 'packageSha256'))
                or not re.fullmatch('[a-f0-9]{64}', run['traceSha256'])
                or [r['hz'] for r in run['replays']] != schedules
                or any(r['passed'] is not True or type(r['frames']) is not int or r['frames'] < 65
                       for r in run['replays'])):
            return False
        if key == 'assets' and not (trace['textures'] == run['textures'] == 1 and
                                    run['version'] == '2.7.6' and run['entries'] == 2 and run['shared'] >= 1):
            return False
    return True


def humanoid(reports):
    data = reports['stride']
    traces = reports['simulator/stride-motion'], reports['simulator/kit-stride']
    sample = reports['simulator/stride-sync']
    if sample['packageId'] != 'dev.polyspecs.stride' or data['unity'] != sample['unity']:
        return False
    if traces[0]['packageId'] != 'dev.polyspecs.tests.stride' or traces[1]['packageId'] != 'dev.polyspecs.consumer':
        return False
    for name, run in [('simulator', traces[0]), ('sample', sample)]:
        if any(run[k] != data[name][k] for k in ('scriptSha256', 'packageSha256')):
            return False
    for key in ('traceSha256', 'referenceSha256', 'sceneSha256', 'methodsSha256'):
        if not re.fullmatch('[a-f0-9]{64}', data[key]):
            return False
    for target, trace in enumerate(traces):
        checks = [m for line in trace['checkpoints'] if (m := re.fullmatch(
            r'Stride Sync \| (\d+) root, hip and foot positions vs Unity, peak ([0-9.eE+-]+) m PASS', line))]
        if trace['unity'] != data['unity'] or len(checks) != 1:
            return False
        count, error = int(checks[0][1]), 1000 * float(checks[0][2])
        if count < 800 or not 0 <= error < 1:
            return False
        if not target and (count != data['simulator']['positions']
                           or abs(error - data['simulator']['errorMm']) > .000001):
            return False
    actors = data['rigs']
    if (data['clips'] != 1 or data['rate'] != 60 or data['bones'] != [0, 10, 17, 18, 5, 6, 19, 20, 1, 4]
            or len(actors) != 2 or actors[1]['humanScale'] - actors[0]['humanScale'] < .1
            or actors[0]['avatar'] == actors[1]['avatar']):
        return False
    for actor in actors:
        if (actor['frames'] != 121 or actor['humanScale'] <= 0
                or abs(actor['travelMm'] - 2 * .8 * actor['humanScale'] * .246 * 1000) >= 1):
            return False
        for key in ('jointMm', 'rootMm', 'deltaMm', 'rootDeg', 'jointDeg', 'deltaDeg', 'velocityMmPerS'):
            if not 0 <= actor['peak'][key] < 1:
                return False
        for key in ('bridgePlantMm', 'unityPlantMm'):
            if len(actor[key]) != 4 or not all(0 <= x < 1 for x in actor[key]):
                return False
    runs = data['replays']
    return ([r['hz'] for r in runs] == [[15], [30], [60], [90], [120], [90, 60, 27, 15, 80]]
            and all(r['frames'] >= 140 and r['positions'] >= 800 and 0 <= r['errorMm'] < 1 for r in runs))


POST_CASES = ('edge', 'curve', 'kernel', 'combined')
POST_PATHS = ('palette', 'classic')


def pixels(data):
    if not isinstance(data, str) or len(data) > 50_000 or not re.fullmatch('[0-9a-f|]+', data):
        raise ValueError('Invalid recording')
    order, *rows = data.split('|')
    if len(order) != 128 or not 1 <= len(rows) <= 64:
        raise ValueError('Invalid row table')
    indices = bytes.fromhex(order)
    if set(indices) != set(range(len(rows))):
        raise ValueError('Missing or unexpected scanline')
    expanded = []
    for encoded in rows:
        if len(encoded) % 8 or not 8 <= len(encoded) <= 96 * 8:
            raise ValueError('Invalid scanline')
        line = bytearray()
        runs = bytes.fromhex(encoded)
        for i in range(0, len(runs), 4):
            count = runs[i]
            if not count or len(line) + 3 * count > 288:
                raise ValueError('Invalid pixel count')
            line.extend(runs[i+1:i+4] * count)
        if len(line) != 288:
            raise ValueError('Incomplete row')
        expanded.append(line)
    return b''.join(expanded[i] for i in indices)


def verify_images(sample, points):
    if sample['frames'] != [14, 48, 84] or sample['points'] != points:
        return False
    images = {}
    for source in ('unity', 'simulator'):
        images[source] = [pixels(frame) for frame in sample['images'][source]]
        if len(images[source]) != 3 or len(sample[source]) != 3:
            return False
        for frame, reads in zip(images[source], sample[source]):
            if any(type(x) is not int for x in reads):
                return False
            if reads != [frame[(96*y+x)*3+c] for x, y in points for c in range(3)]:
                return False
    actual = [max(abs(a-b) for a, b in zip(ref, seen))
              for ref, seen in zip(images['unity'], images['simulator'])]
    return (actual == sample['imagePeak'] and max(actual) <= 2
            and all(type(d) is int for d in sample['imagePeak']))


def post(reports):
    # First 24 points sample flat regions. The rest include corners,
    # one-pixel gutters and coordinates on the boundary of the target.
    offsets = [(1, 8), (14, 8), (8, 1), (8, 14), (1, 1), (14, 14), (0, 8), (8, 15)]
    points = []
    for i in range(48):
        x, y = (8, 8) if i < 24 else offsets[i % 8]
        points.append([16 * (i % 6) + x, 16 * (i % 24 // 6) + y])

    def peak(a, b):
        return max(abs(x - y) for x, y in zip(a, b))

    source = reports['simulator/urp-paletteinput']
    if (source['packageId'] != 'dev.polyspecs.tests.paletteinput'
            or not verify_images(source['colors'], points)
            or len(set(source['colors']['images']['unity'])) != 1):
        return False
    packages, scripts = {source['packageSha256']}, {source['scriptSha256']}
    versions, runs = {source['unity']}, {}
    for path in POST_PATHS:
        for effect in POST_CASES:
            label = path + effect
            run = reports['simulator/urp-' + label]
            samples = run['colors']
            if (run['packageId'] != 'dev.polyspecs.tests.' + label or samples['points'] != points
                    or not verify_images(samples, points) or not run['unity']
                    or 'PS193' not in run['diagnostics'] or 'PS194' in run['diagnostics']
                    or run['packageSha256'] in packages or run['scriptSha256'] in scripts):
                return False
            packages.add(run['packageSha256'])
            scripts.add(run['scriptSha256'])
            versions.add(run['unity'])
            for source in ('unity', 'simulator'):
                rows = samples[source]
                if (len(rows) != 3 or any(len(row) != 144 or
                        not all(type(v) is int and 0 <= v <= 255 for v in row) for row in rows)):
                    return False
                if any(peak(rows[i], rows[j]) <= 5 for i, j in [(0, 1), (0, 2), (1, 2)]):
                    return False
            error = max(peak(a, b) for a, b in zip(samples['unity'], samples['simulator']))
            if error > 2 or type(samples['peak']) is not int or samples['peak'] != error:
                return False
            runs[path, effect] = samples

    for i in range(3):
        for effect in POST_CASES:
            if peak(*(runs[path, effect]['unity'][i] for path in POST_PATHS)) > 2:
                return False
        for path in POST_PATHS:
            for source in ('unity', 'simulator'):
                edge, curve, kernel, both = (runs[path, e][source][i] for e in POST_CASES)
                if peak(edge[:72], curve[:72]) <= 30:
                    return False
                # Filtering should preserve flats and measurably alter the
                # edges, with and without the nonlinear response.
                for plain, spread in ((edge, kernel), (curve, both)):
                    if peak(plain[:72], spread[:72]) > 2 or peak(plain[72:], spread[72:]) <= 24:
                        return False
    return len(versions) == 1


def stride_play(report):
    passed = {x['name'] for x in report['checks'] if x['result'] == 'Passed'}
    return all('PolySpecs.Checks.StrideChecks.' + name in passed for name in ('LaunchWithHands', 'RetargetMotion'))


def asset_tests(data):
    return all('PolySpecs.Measurements.AddressChecks.' + test in data['play']
               for test in ('DynamicKeyAndConversion', 'DependencyLifetime'))


def spatial_tests(data):
    spatial = data['demos']['spatial']
    # Preserve the originally measured interaction result for the signed
    # first run. Current recordings also check the room's visual assets.
    original = spatial['scriptSha256'] == '9fa6c2d50a812be15be0171c85611509d8b097f259f7512e49443edd2140a3a7'
    if original:
        if data['inputs'] != 62:
            return False
    elif data['inputs'] != 68 or spatial['corners'] != 8 or spatial['homeIcon'] != [66, 71]:
        return False
    return ('PolySpecs.Measurements.SpatialRoomChecks.PlaceSelectDragHome' in data['play'] and
            data['room'] == 'e4699563f3b39da61488295f482395e4e5329403' and
            data['scene'] == '0b9676585c495c5203bae44657dc172ab099d437809c6ea5f39cb3d6aff86364' and
            set(data['demos']['spatial']['classes']) == {
                'Select', 'SelectOption', 'Slider', 'AddButton', 'UIManager',
                'InputManager', 'ButtonVisual', 'LoadSceneButton'
            })


def rigid(data):
    for part, bodies in [('rigid', 18), ('hinges', 22)]:
        r = data[part]
        if not (r['bodies'] == bodies and r['steps'] == 120 and
                r['samples'] == bodies * 120 == r['within1mmAnd1deg']):
            return False
    return True


def mechanisms(data):
    def accurate(result):
        r = result['repetitions']
        samples = result['dynamic']['samples']
        return (result['compared'] == result['within1cmAnd1deg'] == 54 and not result['misses']
                and len(r['runs']) == r['count'] >= 5 and samples > 0
                and r['stableScenes'] == r['alwaysWithin1cmAnd1deg'] == r['stableAndAlwaysWithin'] == 54
                and all(run['within1cmAnd1deg'] == 54 and run['dynamic']['samples'] ==
                        run['dynamic']['within1cmAnd1deg'] == samples for run in r['runs']))

    # Both solvers must clear the same captures. Inconsistent Editor runs
    # count as unresolved even if one repetition matches every trajectory.
    return (accurate(data['reference']) and accurate(data['accelerated'])
            and data['reference']['dynamic']['samples'] == data['accelerated']['dynamic']['samples'])


def arcade(rows):
    return (len({r['scene'] for r in rows}) >= 7 and all(package(r) and r['frames'] >= 60 for r in rows))


def board(data):
    rounds = data['rows'] + data['objective']
    return (package(data) and len(rounds) >= 20 and {r['hz'] for r in rounds} >= {15, 30, 60, 90, 120}
            and all(r['replay'] and r['consumed'] > 0 for r in rounds)
            and {r['result'] for r in rounds} == {'won', 'out of moves'})


def harvest(data):
    return (package(data) and data.get('errors', 0) == 0 and
            all(r.get('errors', 0) == 0 and not r.get('exceptions') for r in data['rows']) and
            len({r['hz'] for r in data['rows']}) >= 4 and
            all(any(m['event'] == 'Reload and inventory PASS' for m in r['milestones']) for r in data['rows']))


def regatta(row):
    # Only the approved diagnostic sends hand input. Its byte digest pins
    # the checks for hover, pressed controls, all four fresh boat identities,
    # completion, clock reset and sustained throttle in the second race.
    _, clean = preview('regatta', '4 new boats, throttle PASS')
    if not (clean(row) and row['packageId'] == 'dev.polyspecs.tests.regatta'
            and row['objects'] == 7221 and row['scripts'] == 655 and row['methods'] > 4000
            and row['nativeBytes'] > 0 and any('main_menu ready |' in l and 'PhysX' in l
                                               for l in row['checkpoints'])):
        return False
    data = row['comparison']
    scenes = {
        'Assets/scenes/main_menu.unity':
            '72c0c2893d34347ca7bac710f6e5257f67d6d273406cfa6c9cfd27dbe2da5fd9',
        'Assets/scenes/demo_Island.unity':
            'a53a196d2c5c36a6b71b865c1b6a2745c349d4dff9572ffdfd21fcf080e1a5cd',
        'Assets/scenes/_levels/level_Island.unity':
            'd047be1309307d7698fd5ea155efe90edd8682852249e745fb482368fbb6498e',
        'Assets/scenes/Testing/benchmark_island-static.unity':
            '81400dcf10a7ab24321b3b3874658979c4af439cbef887eb25e1b44ae85ce1ae',
    }
    if not (data['revision'] == 'ce42648c851706a836582c66c1e2a67583223234'
            and data['scriptsInAssets'] == 61 and data['sceneDigests'] == scenes
            and data['sourceDigest'] == '00275715e7ac5194f5a6e1b7dbb65d8c77acd2f3426aac248ecb679ed780f070'
            and data['packages'] == ['com.unity.cinemachine', 'com.unity.splines']
            and data['handControls'] == 'Driving' and data['textureLimit'] == 128
            and data['sources'] == {
                'Editor/RegattaTrials.cs': '596579970921a39a898ce503957ad6eb50b277e8eb9a5a67aac625058f2f11dc',
                'Interop/RegattaTrace.js': '3f9636440f123bc73bb723b3621820a5414b3f76821c828fa1d26ce7272b41ee'}
            and data['observer'] == data['sources']['Interop/RegattaTrace.js']):
        return False
    run = data['run']
    result, elapsed, timing = run['result'], run['elapsed'], run['timing']
    place, seconds = result['place'], result['seconds']
    if not (place in range(1, 5) and 20 < seconds < 3600 and
            run['taps'] == ['Catergory Button', 'Image_square_singleplayer', 'BaseButton_Next',
                            'BaseButton_Race', 'BaseButton_Rematch']):
        return False
    views, gates = run['views'], run['gates']
    if not ([g['index'] for g in gates] == [2, 5, 9, 12] and
            0 < gates[0]['time'] < gates[1]['time'] < gates[2]['time'] < gates[3]['time'] < seconds and
            [v['frame'] for v in views] == [15, 120, 318, 581, 1109, 1512] and
            all(v['width'] == 1024 and v['height'] == 576 and v['camera'] > 0 and
                0 <= v['low'] <= v['mean'] <= v['high'] <= 255 and v['high'] - v['low'] > 15 for v in views)
            and len({v['hash'] for v in views}) == 6):
        return False
    if not (1512 < elapsed['frame'] < 4500 and len(timing) == elapsed['frame'] // 200 and
            all(t['frame'] == (i + 1) * 200 and (timing[i-1]['ms'] if i else 0) < t['ms'] <= elapsed['ms']
                for i, t in enumerate(timing))):
        return False
    events = data['events']
    ticks = {v['frame']: '{frame} {width}x{height} range {low}..{high} mean {mean} hash {hash} camera {camera}'.format(**v)
             for v in views}
    samples = {k: 'view ' + s for k, s in ticks.items()}
    samples.update({t['frame']: 'frame {frame} after {ms}ms'.format(**t) for t in timing})
    if [e for e in events if e.startswith(('frame ', 'view '))] != [samples[k] for k in sorted(samples)]:
        return False
    menu = ['tap ' + k for k in run['taps']]
    final = f'menu, 4 boats, 1 lap in {seconds}s, place {place}, results, 4 new boats, throttle PASS'
    states = [*menu[:4], 'menu to race', 'start four boats on island',
              *['gate {index} at {time}'.format(**g) for g in gates], f'finish {seconds}s place {place}',
              'rematch selected', menu[-1], 'elapsed {ms}ms at frame {frame}'.format(**elapsed), final]
    return (events[-2:] == states[-2:] and
            [e for e in events if not e.startswith(('frame ', 'view '))] == states and
            [l for l in row['checkpoints'] if l.endswith('PASS')] == ['Race | ' + final])


def platformer(row):
    # The versioned observer contains input rays and read-only assertions.
    # Retain the source and package identities independently of the JS verifier.
    marker = 'Ascent | Start, checkpoints, respawn, three switches, Level2 movement PASS'
    _, clean = preview('ascent', marker)
    if not (clean(row) and row['packageId'] == 'dev.polyspecs.tests.ascent' and
            row['objects'] == 33525 and row['scripts'] == 6729 and row['methods'] > 3400 and
            row['nativeBytes'] > 0 and row['meshCount'] >= 573 and row['textures'] >= 605 and
            [v for v in row['checkpoints'] if v.endswith('PASS')] == [marker] and
            any('Start ready |' in line and 'PhysX' in line for line in row['checkpoints'])):
        return False
    data = row['comparison']
    sources = {'Editor/AscentTrials.cs': '8fb5c2c94157b296cd9dfc14f372094e3912703b562814a422b7d64ca284d4ca',
               'Interop/AscentTrace.js': '0ad7db2b3247d9cfdb5833ad48fe0efabf4a8ffa03a19788d39653da9e477c9f'}
    scenes = {
        'Assets/3DGamekit/Scenes/Start.unity':
            'b89d46ff3199c247393f3700b40a57770afde3bcc6d60bc626b27bb851d9ff61',
        'Assets/3DGamekit/Scenes/GamePlay/Level1.unity':
            'adddbbf4417f351bf16d3432173f894e2af739936b1742e74f18a9fa53def600',
        'Assets/3DGamekit/Scenes/GamePlay/Level2.unity':
            'b8824337b47e94b9d6e0bb380e06da8063e887cbab6f144ba179cdbc21c4542a',
    }
    if not (data['revision'] == '74cb9a7c5ecc0be5c13533e33a23f11162c8e599' and
            data['scriptsInAssets'] == 274 and data['sceneDigests'] == scenes and
            data['sourceDigest'] == 'dfb8144d27c0cc89ec42806f2633a47d259d16515e48c2ce7b2da3412c8340e3' and
            data['packages'] == ['com.unity.cinemachine', 'com.unity.splines', 'com.unity.postprocessing'] and
            data['handControls'] == 'Adaptive' and data['textureLimit'] == 128 and
            data['sources'] == sources and data['observer'] == sources['Interop/AscentTrace.js'] and
            data['delivery'] == 'Simulator loopback' and data['entries'] > 2000 and
            data['contentFiles'] == len(data['pages']) > 1 and
            data['contentBytes'] == sum(data['pages']) > 100_000_000 and
            all(type(size) is int and 0 < size <= 2**21 for size in data['pages']) and
            data['sceneBytes'] >= 1024 * 1024 and
            re.fullmatch('[0-9a-f]{64}', data['sceneDigest']) and
            re.fullmatch('[0-9a-f]{64}', data['contentDigest'])):
        return False
    run = data['run']
    start, end = run['level1'], run['level2']
    respawn, travel, views = run['respawn'], run['travel'], run['views']
    points, switches = run['checkpoints'], run['switches']
    frames, ms, timing = run['frames'], run['ms'], run['timing']
    if not (run['menu'] == 34 and start['frame'] == points[0] == 90 and
            len(points) == 5 and len(switches) == 3 and
            90 < run['fall'] < respawn['frame'] < points[1] < points[2] < points[3] < points[4] and
            0 <= respawn['error'] < 3 and respawn['frame'] < run['staff'] <= run['combo'] < end['frame'] and
            points[4] < switches[0] < switches[1] < switches[2] < end['frame'] and end['jumps'] > 0 and
            start['objects'] > 19000 and end['objects'] > 15000 and
            all(start[k] > 0 and end[k] > 0 and start[k] != end[k] for k in ('camera', 'player', 'objects')) and
            end['frame'] + 109 == travel['frame'] and 6 < travel['player'] < 16 and 5 < travel['camera'] < 20 and
            travel['frame'] + 10 == frames < 7200 and len(timing) == frames // 150 and
            all(t['frame'] == (i + 1) * 150 and (timing[i-1]['ms'] if i else 0) < t['ms'] <= ms
                for i, t in enumerate(timing))):
        return False
    if not ([v['shot'] for v in views] == ['menu', 'start', 'climb', 'gate', 'arrival', 'travel'] and
            [v['frame'] for v in views] == [18, 94, 400, switches[0] + 19, end['frame'] + 56, end['frame'] + 106] and
            [v['camera'] for v in views[1:]] == [start['camera']] * 3 + [end['camera']] * 2 and
            views[0]['camera'] != start['camera'] and len({v['hash'] for v in views}) == 6 and
            all(v['width'] == 1024 and v['height'] == 768 and v['camera'] > 0 and
                0 <= v['low'] <= v['mean'] <= v['high'] <= 255 and v['high'] - v['low'] > 15 for v in views)):
        return False
    # Reconstruct the complete ordered log, allowing input retries after a
    # death. No extra events or combinations of two partial runs count.
    events = [(t['frame'], 'frame {frame} after {ms}ms'.format(**t)) for t in timing]
    events += [(v['frame'], ('view {shot} {frame} {width}x{height} range {low}..{high} mean '
                            '{mean} hash {hash} camera {camera}').format(**v)) for v in views]
    actor = '{frame} player {player} camera {camera} objects {objects}'
    events += [(34, 'released Start 34'), (90, 'Level1 ' + actor.format(**start))]
    events += [(f, f'checkpoint {i} at {f}') for i, f in enumerate(points, 1)]
    events += [(f, f'switch {i} at {f}') for i, f in enumerate(switches, 1)]
    events += [(t['frame'], 'retry {frame} from {checkpoint}'.format(**t)) for t in run['retries']]
    events += [(run['fall'], 'fall {fall}'.format(**run)),
               (respawn['frame'], 'respawn {frame} error {error:.3f}'.format(**respawn)),
               (run['staff'], 'staff {staff}'.format(**run)), (run['combo'], 'combo {combo}'.format(**run))]
    if not ({0, 79} <= {t['index'] for t in run['points']} and
            all(respawn['frame'] <= t['frame'] < end['frame'] and 0 <= t['index'] <= 80 and
                (t['index'] < 74 or t['frame'] > switches[2]) for t in run['points']) and
            all(respawn['frame'] < t['frame'] < end['frame'] and
                t['checkpoint'] == sum(p <= t['frame'] for p in points) for t in run['retries'])):
        return False
    events += [(p['frame'], 'point {index} at {frame}'.format(**p)) for p in run['points']]
    events += [(end['frame'], 'Level2 ' + (actor + ' jumps {jumps}').format(**end)),
               (travel['frame'], 'travel {frame} player {player:.3f} camera {camera:.3f}'.format(**travel)),
               (frames, f'elapsed {ms}ms in {frames} frames')]
    return data['events'] == [item for _, item in sorted(events, key=lambda pair: pair[0])]


def session(data):
    return (package(data) and data['specsMounted'] > 0 and 'WSS' in data['connection'] and
            any(r.get('won') and r['filled'] == 3 and r['grabs'] == 3 for r in data['observations']))


def scene(label, prefix):
    def passed(row):
        return package(row) and row['errors'] == row['warningCount'] == 0 and row['label'] == label and \
            row['runner'] == 'Lens Studio Simulator' and row['mode'] == 'Standalone' and \
            any(line.startswith(prefix + ' ready |') for line in row['checkpoints']) and \
            any(line.startswith('60 frames |') for line in row['checkpoints'])
    return 'simulator/' + label, passed


# Five equally weighted goals per group. A row without an acceptance test stays open.
area = 'C# and data'
GROUPS[area] = []
case('controllers', 'Match 35 original controller scripts from 17 projects over 120 frames.',
     ('behaviours', controllers))
case('lifecycle', 'Create, copy and destroy components and assets. Match 211 Unity lifecycle values.',
     preview('spawn', '211 Unity script and asset lifecycle values'), preview('factory', 'repeated script references'))
case('jobs', 'Match indexed, particle and transform jobs, including removed transforms.',
     preview('jobs', 'dependency and particle batches'), preview('transform-jobs', 'invalid transforms and dependencies'))
case('requests', 'Complete, cancel and handle errors in a UnityWebRequest GET inside a Lens.',
     preview('requests', 'GET, completion order, 404 and abort'))
case('assets', 'Load, share and release a local Addressables prefab and its texture dependency.',
     preview('address', '32 checks, prefab, shared texture, callbacks and release'),
     preview('lookup', 'eight checks, dynamic keys, conversion and synchronous waiting'),
     ('workflows', asset_tests))

area = 'Rendering'
GROUPS[area] = []
case('sprites', 'Compare 2D lights, normals, shadows and inside and outside sprite masks.',
     *((name, lambda r: r['channels'] >= 144 and r['maxChannelError'] <= 4)
       for name in ('lighting', 'normals', 'shadows')),
     ('stencil', lambda r: r['samples'] >= 70 and r['mismatches'] == 0))
case('materials', 'Draw Lit maps, cutouts, overrides and line gradients with transparency.',
     preview('lit', 'Lit maps, transparent lighting, cutout and overrides'),
     preview('ribbons', 'Line gradient and premultiplied alpha'))
case('cameras', 'Compare stack order, depth, clearing and camera restore across 30 pixels.',
     preview('stack', '30 pixels, overlay order, disable, depth, clear and restore'))
case('urp', 'Run URP passes in compatibility mode and Render Graph and check animated color output.',
     preview('urp-classic', 'callback and camera values', '15 color samples'),
     preview('urp-survey', 'callback and camera values', '15 color samples'),
     preview('urp-palettedial', '72 color samples'))
case('post', 'Match nonlinear color and neighboring pixel effects against Unity across three frames.',
     preview('urp-paletteinput', '144 color samples, camera and pass targets'),
     preview('harbor', 'animated quadratic color and eight neighbor weights',
             '60 frames on the viewfinder and game screen', 'three distinct captures and reset'),
     *(preview('urp-' + path + effect, '144 color samples, camera and pass targets')
       for path in POST_PATHS for effect in POST_CASES))

area = 'Physics and worlds'
GROUPS[area] = []
case('physics', 'Keep 40 rigid and hinged bodies within 1 mm and 1° for 120 steps.',
     ('native-physics', rigid), preview('rigid', 'CCD and callback checks'), preview('hinges', 'drive and break checks'))
case('box', 'Match all 54 dynamic PhysicsExamples2D scenes within 1 cm and 1° across five captures.',
     ('mechanisms', mechanisms))
case('navigation', 'Compare NavMesh queries, agent braking and a carved detour.',
     preview('nav', '898 queries and route values'), preview('walk', 'brake and arrival'),
     preview('crossing', 'carved detour and open route'))
case('terrain', 'Edit terrain, recook collisions and rebuild walkable surfaces.',
     preview('ridge', 'terrain edits, Recast and PhysX'), preview('granite', '16 mesh recooks'))
case('cloth', 'Reproduce Unity cloth motion around moving capsule colliders within 1 cm for 100 steps.',
     *(fabric(rate) for rate in ('30', '50', '60', '90', 'api')))

area = 'Animation and audio'
GROUPS[area] = []
case('motion', 'Match Animator states through a blend and compare skinned poses and blend shapes.',
     ('animation', lambda r: r['frames'] >= 200 and r['blendFrames'] >= 40 and r['stateMismatches'] == 0
      and r['maxPosition'] <= .001 and r['maxAngleDegrees'] <= 1),
     ('skinning', lambda r: r['comparisons'] >= 8925 and r['maxError'] <= .001),
     preview('morphs', '5292 mesh reads'))
case('timeline', 'Compare Playables callbacks, masked Timeline layers and a playable round.',
     preview('graph', '1781 clock and callback comparisons'), preview('layers', '320 masked values'),
     preview('rail-play', 'five parcels, win and reset'))
case('particles', 'Match particle vertex and collision values and three drag modes.',
     preview('confetti', '1728 vertex coordinates and 432 collision values'), preview('drag', 'three drag modes'))
case('audio', 'Verify playback scheduling and mixer state with four original scripts, with and without payloads.',
     preview('cues', '20 playback checks, four original scripts, two silent tracks'),
     preview('muted', '20 playback checks, four original scripts, metadata only'))
case('humanoid', 'Retarget one Humanoid clip to two rigs and compare root motion and planted feet.',
     ('stride', lambda r: r['clips'] == 1), ('play-mode', stride_play),
     preview('stride-sync'), *(preview(name, 'two Avatars, one clip, cancel, pinch, poke, finish and reset')
                               for name in ('stride-motion', 'kit-stride')))

area = 'Hands and XRI'
GROUPS[area] = []
case('grab', 'Hover, grab, change the material and release in XRI Starter Assets.',
     preview('xr-start-input', 'Hover, grab, material feedback, release'))
case('poses', 'Check 172 joint positions, tracking loss and return in both XR Hands scenes.',
     *(preview(label, '172 joint positions, mesh and line loss + return')
       for label in ('xr-hand-visualizer', 'xr-gestures-poses')))
case('controls', 'Match six XRI controls, socket selection and focus changes.',
     preview('controls', '2714 comparisons'), preview('sockets', '260 comparisons'), preview('focus', '700 comparisons'))
case('movement', 'Climb, turn, jump and teleport with eye and heading alignment.',
     preview('motion', 'climb, move, snap and jump'), preview('travel', 'Teleport eye, heading'))
case('anchors', 'Place objects on a tracked plane and restore an AR Foundation anchor after relaunch on glasses.')

area = 'Input and UI'
GROUPS[area] = []
case('poke', 'Poke, drag and type on the original XRI world UI and keyboard.',
     preview('xr-ui-input', 'uGUI and UI Toolkit poke, drag, dropdown'),
     preview('xr-keys-input', '11 alternating pokes, keyboard editing'))
case('touch', 'Match dual-hand touches, history and action callbacks.',
     preview('touches', '105 action callbacks and 3980 Unity values'), preview('touchlab', '18 contacts'))
case('actions', 'Exercise PlayerInput notifications, rebinding and pinch actions.',
     preview('routes', '4 notification modes and 120 comparisons'), preview('remap', '45 binding checks'),
     preview('actions', '5 presses | 5 releases | right pinch'))
case('forms', 'Edit fields, recycle list rows, animate focus and replay Ferry Desk from the installed SDK.',
     preview('entry', '10 events, two typed fields'), preview('manifest', '64 pixel steps'),
     preview('metro', '36 animation values'), preview('kit-desk', 'five edits, day and night, three passes and restart'))
case('ime', 'Compose, edit and commit multilingual text in both uGUI and UI Toolkit on glasses.')

area = 'Complete project workflows'
GROUPS[area] = []
case('gem', 'Spend a move in Gem Hunter Match and replay 20 win or loss outcomes offline.',
     preview('gem-swipe', '85 cells, ray swipe, move spent'), ('board', board))
case('farm', 'Harvest two items in Happy Harvest and reload inventory offline at four rates.',
     preview('harvest-walk', 'Harvested 2 items through dual-hand input'), ('farm', harvest))
case('spatial', 'Run an original PICO Spatial Samples scene from placement to interaction and reset.',
     preview('spatial', 'level placement, two hands, select, drag, six shapes and Home reset'),
     ('workflows', spatial_tests))
case('platformer', 'Complete a 3D Game Kit checkpoint, respawn and level transition with input adaptations only.',
     ('simulator/ascent', platformer))
case('race', 'Start, finish and restart a Boat Attack race with input adaptations only.',
     ('simulator/regatta', regatta))

area = 'Delivery and glasses'
GROUPS[area] = []
case('arcade', 'Verify the signed Arcade set fits and launch Orbit Foundry for 60 frames.',
     ('arcade', arcade), scene('orbit-foundry', 'Orbit Foundry'))
case('live', 'Edit materials live and complete and restart Glasswing in Play to Lens.',
     ('live-material', lambda r: package(r) and r['changedFrames'] >= 16 and r['unnecessaryRestarts'] == 0),
     ('live-wing', lambda r: package(r) and r['acknowledged'] >= 28 and r['errors'] == 0 and r['score'] == 5
      and r['unexpectedSnapshots'] == 0 and r['restarted']))
case('wss', 'Win Orbit Foundry from physical SPECS via encrypted WebSocket preview.',
     ('play-to-device-local', session))
case('wifi', 'Finish a round and reconnect to the Editor directly over local Wi-Fi on glasses.')
case('sustained', 'Sustain 30 fps at the 95th percentile for 10 minutes each in a 2D and 3D game on SPECS.')


# Editorial guidance, independent of the score. Prefer one broad engine need,
# one full project and one hardware or input need. Backfill from any group if
# fewer than three groups have open checks.
PRIORITIES = [
    {'controllers': 'Controller scripts', 'lifecycle': 'Object lifecycle', 'motion': 'Animator and skinning',
     'physics': 'Rigid bodies', 'sprites': '2D lighting', 'materials': 'Lit materials',
     'cameras': 'Camera stacks', 'urp': 'URP passes', 'assets': 'Addressables',
     'humanoid': 'Humanoid motion', 'post': 'Post-processing', 'audio': 'Audio timing',
     'box': '2D physics', 'navigation': 'Navigation', 'timeline': 'Timeline', 'particles': 'Particles',
     'jobs': 'Jobs', 'requests': 'HTTPS reads', 'terrain': 'Terrain edits', 'cloth': 'Cloth'},
    {'arcade': 'Arcade builds', 'farm': 'Happy Harvest', 'gem': 'Gem Hunter Match',
     'platformer': '3D Game Kit', 'spatial': 'PICO spatial scene', 'race': 'Boat Attack'},
    {'poses': 'Hand tracking', 'grab': 'XRI grab', 'poke': 'Poke and keyboard',
     'touch': 'Two-hand touch', 'actions': 'Input actions', 'live': 'Live editing',
     'wss': 'Remote play', 'controls': 'XRI controls', 'forms': 'UI Toolkit forms',
     'movement': 'Locomotion', 'sustained': 'On-device frame times', 'wifi': 'Local Wi-Fi',
     'anchors': 'Persistent anchors', 'ime': 'Text composition'},
]


def priorities(passed):
    remaining = [[(k, label) for k, label in group.items() if k not in passed] for group in PRIORITIES]
    choices = [group[0] for group in remaining if group]
    choices += [item for group in remaining for item in group[1:]]
    return dict(choices[:3])


def evaluate(reports):
    passed = []
    for key, requirements in TESTS.items():
        if not requirements:
            continue
        try:
            if key in ('assets', 'spatial') and not workflow(reports, key):
                continue
            if key == 'cloth' and not cloth_runs(reports):
                continue
            if key == 'post' and not post(reports):
                continue
            if key == 'humanoid' and not humanoid(reports):
                continue
            if all(check(reports[file]) for file, check in requirements):
                passed.append(key)
        except (KeyError, IndexError, TypeError, AttributeError, ValueError, OverflowError):
            # Missing cases and earlier schemas without sufficient proof are open.
            continue
    return passed


def write_table(cases):
    return json.dumps(cases, indent=2, ensure_ascii=False) + '\n'


def metric(rows, raw):
    known = {t + '.' + n for t, names in json.loads(raw).items() for n in names.split()}
    selected = [r for r in rows if r[0] in known]
    return dict(names=len(selected), sites=sum(r[2] for r in selected),
                bindings=sha256(raw).hexdigest())


def paths():
    return {name for checks in TESTS.values() for name, _ in checks}


def archive(version, expected):
    # Check the actual download without extracting or executing any archived files.
    f = RELEASES / ('polyspecs-' + version + '.zip')
    if f.is_symlink() or sha256(f.read_bytes()).hexdigest() != expected:
        raise ValueError('Unexpected SDK download for ' + version)
    with ZipFile(f) as z:
        with tarfile.open(fileobj=BytesIO(z.read('com.polyspecs.bridge-' + version + '.tgz'))) as tar:
            entry = tar.getmember('package/Runtime~/bindings.json')
            if not entry.isfile() or entry.size > 5_000_000:
                raise ValueError('Unexpected bindings')
            return tar.extractfile(entry).read()


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT)


@lru_cache(maxsize=768)
def read_blob(digest):
    return json.loads(git('cat-file', 'blob', digest))


def snapshot(commit, version, archived):
    if json.loads(git('show', commit + ':' + PACKAGE + 'package.json'))['version'] != version:
        raise ValueError('Release version mismatch for ' + version)
    if git('show', commit + ':' + BINDINGS) != archived:
        raise ValueError('Archive differs from source for ' + version)
    blobs = {}
    for entry in git('ls-tree', '-r', '-z', commit, '--', 'Validation').split(b'\0'):
        if not entry:
            continue
        meta, path = entry.decode().split('\t', 1)
        mode, kind, obj = meta.split(' ')
        if kind == 'blob' and mode == '100644':
            blobs[path] = obj
    return {name: read_blob(blobs[f]) for name in paths()
            if (f := 'Validation/' + name + '.json') in blobs}


def current():
    reports = {}
    for name in paths():
        p = ROOT / 'Validation' / (name + '.json')
        if p.is_file() and not p.is_symlink():
            reports[name] = json.loads(p.read_bytes())
    return reports


def calculate(historical=False):
    digest = sha256(SURVEY.read_bytes()).hexdigest()
    if digest != 'eb5d5d0e208877f578d4af8c838c4a15de4c632ac4d43851577901cd649b68e2':
        raise ValueError('Retain the v1 survey when introducing a new corpus')
    survey = json.loads(SURVEY.read_bytes())
    samples, rows = survey['samples'], survey['members']
    scope = dict(survey=digest, sources=len(samples), scripts=sum(s['files'] for s in samples),
                 diagnostics=sum(s['errors'] for s in samples), names=len(rows), sites=sum(r[2] for r in rows))
    version = json.loads((ROOT / PACKAGE / 'package.json').read_bytes())['version']
    releases = json.loads((RELEASES / 'versions.json').read_bytes())
    archives = json.loads((RELEASES / 'archives.json').read_bytes())
    if list(releases)[-1] != version or set(releases) != set(archives) | {version}:
        raise ValueError('Set the current release and archive checksums first')
    saved = json.loads(RESULT.read_bytes()) if RESULT.is_file() else {}
    existing = saved.get('releases', {})
    if len(TESTS) != 40 or len(GROUPS) != 8 or any(len(group) != 5 for group in GROUPS.values()):
        raise ValueError('Changing the denominator needs a separate benchmark version')
    if sorted(k for g in PRIORITIES for k in g) != sorted(TESTS):
        raise ValueError('Each priority must name exactly one check')
    # Adding evidence to an open goal is expected. Changing a goal, its
    # order, or the comparison corpus requires a separately versioned series.
    def criteria(groups):
        return [(area, [(c['id'], c['name']) for c in cases]) for area, cases in groups.items()]

    if saved and (criteria(saved['groups']) != criteria(GROUPS) or saved['scope'] != scope):
        raise ValueError('Keep v1 criteria and inputs fixed')
    results = {}
    for v, meta in releases.items():
        if v == version:
            raw = (ROOT / BINDINGS).read_bytes()
            passed = evaluate(current())
            source = None
        else:
            source = meta.get('source', '')
            if not re.fullmatch('[0-9a-f]{40}', source):
                raise ValueError('Pin the source commit for ' + v)
            raw = archive(v, archives[v])
            if historical:
                passed = evaluate(snapshot(source, v, raw))
            else:
                if existing.get(v, {}).get('source') != source:
                    raise ValueError('Refresh older release evidence with --history --write')
                passed = existing[v]['passed']
        if passed != [key for key in TESTS if key in passed and TESTS[key]]:
            raise ValueError('Unexpected benchmark results for ' + v)
        row = dict(score=100 * len(passed) / len(TESTS), passed=passed, **metric(rows, raw))
        if source:
            row['source'] = source
            if v in existing and {**existing[v], 'source': source} != row:
                raise ValueError('Archived parity results changed for ' + v)
        results[v] = row
    focus = {v: priorities(r['passed']) for v, r in results.items()}
    return dict(benchmark='v1', version=version, total=len(TESTS), scope=scope, groups=GROUPS,
                releases=results, priorities=focus)


def summary(data, version):
    item, scope = data['releases'][version], data['scope']
    focus = ', '.join(data['priorities'][version].values())
    return (f"{version}   {item['score']:5.1f}%   {len(item['passed']):2}/{data['total']} cases   "
            f"{item['names']}/{scope['names']} names   {item['sites']}/{scope['sites']} uses"
            + ('   Priorities · ' + focus if focus else ''))


def main():
    arg = ArgumentParser(description=__doc__)
    arg.add_argument('--write', action='store_true', help='Save measured results to Validation/parity.json')
    arg.add_argument('--history', action='store_true', help='Recompute historical cases from a full Git clone')
    view = arg.add_mutually_exclusive_group()
    view.add_argument('--all', action='store_true', help='Print each SDK release')
    view.add_argument('--release', help='Show one SDK, for example 0.26.0')
    arg.add_argument('--open', action='store_true', help='List open cases for the selected or latest SDK')
    args = arg.parse_args()
    data = calculate(args.history)
    encoded = write_table(data)
    if args.write:
        RESULT.write_text(encoded, encoding='utf-8')
    elif not RESULT.is_file() or RESULT.read_text(encoding='utf-8') != encoded:
        raise SystemExit('Benchmark needs review. Run python3 -B tools/parity.py --write and inspect the delta.')
    version = args.release or data['version']
    if version not in data['releases']:
        arg.error('No recorded results for ' + version)
    for v in data['releases'] if args.all else [version]:
        print(summary(data, v))
    if args.open:
        for group, cases in data['groups'].items():
            for c in cases:
                if c['id'] not in data['releases'][version]['passed']:
                    print(f"{group} / {c['id']}  {c['name']}")


if __name__ == '__main__':
    main()
