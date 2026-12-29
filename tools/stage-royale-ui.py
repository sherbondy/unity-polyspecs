"""Materialize the pinned Unity Royale menu for both Unity 6.7 and the Lens exporter.

Unity 6.6 removed the old UxmlFactory API. Reproduce the same project upgrade
for both runtimes, without changing any input file or editing game logic.
"""
import hashlib
from pathlib import Path
import re


# UI Toolkit now ships in the Editor. Replace the former package script
# references with their built-in Unity 6.7 serialization IDs.
SCRIPTS = {
    'f21c074d86024caca2a0034ce4f53f73': 19102,
    '782f629a2df6243629ea8fe2873666a4': 19101,
    '83edbd52c03fc4d319804b472b97f952': 19103,
    '9a8fdda5b4c5f6544bbac8a17c59089c': 19001,
    '39b57e6027b777d419a52a4b7aebe947': 19002,
    'b9227ee934001d646b6873072461c7ac': 19003,
    '59db50dea4e43b042ba63605012274c8': 19004,
}


def convert(path, body):
    """Upgrade the pinned control declarations and UI component references."""
    name = Path(path).stem
    raw = body.decode('utf-8')
    text = raw.replace('\r\n', '\n')
    if path.endswith('.cs'):
        decl = f'public class {name} : VisualElement'
        text = text.replace(decl, f'[UxmlElement]\n    public partial class {name} : VisualElement')
        text = re.sub(r'(?m)^        public new class UxmlFactory : [^\n]+\n', '', text)
        if 'UxmlTraits' in text:
            # Preserve the initialization callback, default field and UXML key.
            text = re.sub(
                r'(?s)\n        public new class UxmlTraits : VisualElement\.UxmlTraits\n.*?\n        }\n',
                '        [UxmlAttribute("start-scene")]\n'
                '        public string startScene { get => m_SceneName; set => Init(value); }\n',
                text)
    else:
        for guid, number in SCRIPTS.items():
            text = text.replace(
                f'm_Script: {{fileID: 11500000, guid: {guid}, type: 3}}',
                f'm_Script: {{fileID: {number}, guid: 0000000000000000e000000000000000, type: 0}}')
        if path.endswith('.unity'):
            # Remove only the obsolete standalone input module. UI Toolkit
            # sends events through the built-in player dispatcher.
            component = re.compile(
                r'^--- !u!114 &(\d+)\nMonoBehaviour:\n(?:(?!^---).)*?^  m_Script: '
                r'{fileID: 11500000, guid: afe6c4600f907e64ca01409d01326a60, type: 3}'
                r'.*?^  m_RepeatDelay: 0.5(?:\n|$)', re.S | re.M)
            match, = component.finditer(text)
            if 'm_HorizontalAxis: Horizontal' not in match[0] or len(match[0]) > 680:
                raise ValueError('Check the input module in ' + path)
            ref = '  - component: {fileID: ' + match[1] + '}\n'
            if text.count(ref) != 1 or text.count('fileID: ' + match[1] + '}') != 1:
                raise ValueError('The input module has other references in ' + path)
            text = component.sub('', text).replace(ref, '')
    return (text.replace('\n', '\r\n') if '\r\n' in raw else text).encode('utf-8')


def materialize(folder, pin):
    """Return original asset bytes and upgraded copies. Check both sets of hashes."""
    folder = Path(folder).resolve()
    for path, digest in pin['files'].items():
        file = folder / path
        if not path.startswith('Assets/') or folder not in file.parents or file != file.resolve():
            raise ValueError('Unexpected asset path ' + path)
        if not file.is_file() or file.stat().st_size > 32 * 1024 * 1024:
            raise ValueError('Expected a local Unity Royale asset ' + path)
        body = file.read_bytes()
        if hashlib.sha256(body).hexdigest() != digest:
            raise ValueError('Expected the original project asset ' + path)
        if path in pin['unity67']:
            body = convert(path, body)
            if hashlib.sha256(body).hexdigest() != pin['unity67'][path]:
                raise ValueError('Check the Unity 6.7 migration of ' + path)
        yield path, body


def stage(source, lab):
    import json
    base = Path(__file__).resolve().parents[1] / 'Validation'
    pin = json.loads((base / 'royale-ui.json').read_bytes())
    if json.loads((base / 'projects.lock.json').read_bytes())[pin['project']] != pin['revision']:
        raise ValueError('Unity Royale revision changed')
    for name, data in materialize(source, pin):
        dst = lab / name
        dst.parent.mkdir(parents=True, exist_ok=True)
        with dst.open('xb') as f:
            f.write(data)
