"""Tie the Unity Play Mode runs and Lens Simulator receipts to the same web clients.

Use --record with the private NUnit directory after running the corresponding
clients in SampleLab. Public receipts contain aggregate counts and digests only.
The default check is offline and never makes HTTP requests.
"""
from argparse import ArgumentParser
from hashlib import sha256
from pathlib import Path
from xml.etree import ElementTree
import json
import re

ROOT = Path(__file__).resolve().parents[1]
BRIDGE = ROOT / 'Playground/Packages/com.polyspecs.bridge'
OUT = ROOT / 'Validation/http-evidence.json'
CASES = [
    ('transfer', 'Transfer', 'transfer', 'TransferChecks.Construction', 250, None),
    ('requests', 'Request', 'web', 'WebChecks.WebReadInPlayMode', 22, None),
    ('localfiles', 'LocalRequest', 'localfiles', 'LocalRequestChecks.OfflineContent', 12, 5),
    ('http-direct', 'Http', 'http', 'HttpChecks.BasicGameTraffic', 202, 21),
    ('http-adapter', 'Http', 'http', 'HttpChecks.ExtendedGameTraffic', 662, 65),
    ('protocol', 'Protocol', 'protocol', 'ProtocolChecks.TrailingFields', 58, 5),
]


def check(ok, reason):
    if not ok:
        raise ValueError(reason)


def digest(paths):
    h = sha256()
    for file in paths:
        h.update(file.relative_to(ROOT).as_posix().encode()+b'\0')
        h.update(sha256(file.read_bytes()).digest())
    return h.hexdigest()


def playmode(directory, name, test, checks, transfers, sources):
    path = directory / (name+'.xml')
    root = ElementTree.parse(path).getroot()
    check(root.tag=='test-run' and root.get('result')=='Passed', 'Check '+path.name)
    check(root.find(".//property[@name='platform'][@value='PlayMode']") is not None, 'Expected Play Mode')
    check(all(path.stat().st_mtime_ns >= src.stat().st_mtime_ns for src in sources), 'Stale Unity test '+test)
    all_tests=list(root.iter('test-case'))
    prefix='PolySpecs.Measurements.'
    required=sorted(prefix+t for _,_,key,t,_,_ in CASES if key==name)
    check(sorted(t.get('fullname') for t in all_tests)==required, 'Unexpected NUnit selection')
    item=next(t for t in all_tests if t.get('fullname')==prefix+test)
    check(item.get('result')=='Passed', test)
    if name=='protocol':
        check(f'Protocol checks {checks}, measurements 655' in item.findtext('output',''), 'Incomplete trailer reference')
    if name=='http':
        message=f'HTTP reference {transfers} transfers {checks} checks'
        check(message in item.findtext('output',''), 'Unity did not execute the full transfer matrix')
    return sha256(path.read_bytes()).hexdigest()


def verify(directory=None):
    saved={} if directory else json.loads(OUT.read_text())
    runtime=['byteText','webAssets','lensRead','requests','webForms','webValues','webHandlers','persistent','storage','utf8']
    common=[BRIDGE/'Runtime~'/(name+'.js') for name in runtime]
    common += [BRIDGE/'Editor/WebCompiler.cs', BRIDGE/'Editor/StorageCompiler.cs',
               BRIDGE/'Tools~/http-adapter.mjs', ROOT/'tools/http-lab.mjs']
    result={'sourceSha256':digest(common),'runs':{}}
    for key, source, xml, test, checks, transfers in CASES:
        folder=ROOT/'Validation'
        play=[folder/'Runtime'/(source+'Trial.cs'),folder/'PlayMode'/(test.partition('.')[0]+'.cs')]
        if key=='localfiles':
            fixture=folder/'Fixtures/archive-note.txt'
            check(fixture.read_bytes()=='ø שלום 🌱\n'.encode(),'Expected the 17-byte UTF-8 fixture')
            play.append(fixture)
        lens=[folder/'Editor'/(source+'Trials.cs'),folder/'Interop'/(source+'Trace.js')]
        # The older, separate API inventory retains its own 6.2 receipt set.
        label=key if key=='protocol' else 'transport-'+key
        proof_path=folder/'simulator'/(label+'.json')
        proof=json.loads(proof_path.read_text())
        check(proof['label']==label and proof['packageId']=='dev.polyspecs.tests.'+key.replace('-',''),key)
        check(proof['unity']=='6000.7.1f1','Expected the Unity 6.7 LTS target')
        check(proof['runner']=='Lens Studio Simulator' and proof['mode']=='Standalone',key)
        check(proof['signatureVerified'] is True and proof['errors']==0 and 0<proof['packageBytes']<=25_000_000,key)
        check(proof['methods']>0 and proof['scripts']>0 and proof['nativeBytes']>0, key)
        if key=='protocol':
            marker=rf'Protocol \| {checks} checks, 655 measurements PASS'
            check({'PS319','PS484','PS485'}.issubset(proof['diagnostics']), 'Missing protocol diagnostics')
            check(proof['comparison']['count']==655 and proof['comparison']['checks']==checks and
                  proof['comparison']['simulator']==proof['comparison']['reference'], 'Unexpected trailer data')
        elif key=='transfer':
            marker=rf'Transfer contracts \| {checks} checks, requests, handlers, native data, encoding and multipart PASS'
        elif key=='requests':
            marker=r'HTTPS \| 22 checks, [1-9]\d{2,} bytes, GET, completion order, 404 and abort PASS'
        elif key=='localfiles':
            marker=r'Local files \| 5 transfers, 12 checks, no InternetModule PASS'
        else:
            mode=key.split('-')[1]
            marker=rf'HTTP {mode} \| {transfers} transfers, {transfers} callbacks, {checks} checks, .+ PASS'
            check('PS319' in proof['diagnostics'],'Loopback must require cleartext opt-in')
        check(any(re.fullmatch(marker, v) for v in proof['checkpoints']),key+' transfer checkpoint')
        if directory:
            check(all(proof_path.stat().st_mtime_ns>=f.stat().st_mtime_ns for f in [*play,*lens,*common]),
                  'Refresh the Simulator test for '+key)
            xml_hash=playmode(directory,xml,test,checks,transfers,play)
        else:
            xml_hash=saved['runs'][key]['nunitSha256']
        for sha in [xml_hash,proof['scriptSha256'],proof['packageSha256']]:
            check(re.fullmatch('[a-f0-9]{64}',sha),key+' hash')
        row={'unity':proof['unity'],'test':test,'checks':checks,'nunitSha256':xml_hash,
             'clientSha256':digest(play+lens),'simulatorSha256':sha256(proof_path.read_bytes()).hexdigest(),
             'packageSha256':proof['packageSha256'],'packageBytes':proof['packageBytes']}
        if transfers:
            row['transfers']=transfers
        result['runs'][key]=row
    check(len({s['unity'] for s in result['runs'].values()})==1, 'Expected a common Unity version')
    check(result['runs']['http-direct']['nunitSha256']==result['runs']['http-adapter']['nunitSha256'],
          'Run the two loopback suites together')
    if directory:
        OUT.write_text(json.dumps(result,indent=2)+'\n')
    else:
        check(saved==result,'HTTP evidence no longer matches the implementation and client reports')
    return result


if __name__=='__main__':
    parser=ArgumentParser(description=__doc__)
    parser.add_argument('--record',type=Path,metavar='NUNIT_DIRECTORY')
    runs=verify(parser.parse_args().record)['runs']
    for key, row in runs.items():
        print(key,row['checks'],'Unity and Lens checks,',row['packageBytes'],'bytes')
