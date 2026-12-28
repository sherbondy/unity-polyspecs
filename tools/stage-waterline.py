"""Use Boat Attack's water camera and sky components in a clean Unity 6.7 project.
The package and scene assets remain on the developer's machine.
"""
from hashlib import sha256
from pathlib import Path

COMMIT = 'ce42648c851706a836582c66c1e2a67583223234'
SOURCE = Path('Packages/com.verasl.water-system/Scripts/Rendering/PlanarReflections.cs')
DIGEST = '345a007b9a5af4855270a27d69613534b2c05f0129691261ce38a4c8ad644e1f'


FILES = {
    SOURCE: DIGEST,
    Path('Assets/Scripts/Environment/CloudManager.cs'): '83cc23f443458617becb6f7aeeaba391ada4300867361276d8e6c7a5d128dc6c',
    Path('Assets/Scripts/Environment/CloudRenderer.cs'): '8fec7513f4c622945998ac9e0c56c5d4a3bf5a1627d5fc158332807a0da6aa1a',
    Path('Assets/Scripts/Utility/SkyboxSystem.cs'): '54bc7703653af4837161776425d506922f2a8f9d1afa3dd7207528526c4beab3',
}


def stage(source, lab):
    original = {}
    for file, digest in FILES.items():
        component = source / file
        if component.resolve() != component or not component.is_file():
            raise ValueError('Supply a local checkout of Unity-Technologies/BoatAttack at ' + COMMIT)
        payload = component.read_bytes()
        if sha256(payload).hexdigest() != digest:
            raise ValueError('Use the original ' + file.name + ' from ' + COMMIT)
        original[file.name] = payload
    for name, payload in original.items():
        with (lab / 'Assets' / name).open('xb') as stream:
            stream.write(payload)
