"""Import seven original data, worker and mesh scripts from Procedural Landmass Generation E21."""
from pathlib import Path
from hashlib import sha256

COMMIT = 'e350384ce8b59286b522c9546dcd4a34475e4aec'
SCRIPTS = Path('Proc Gen E21/Assets/Scripts')
SOURCES = {
    'Data/HeightMapSettings.cs': 'd8407fbafa56c331228e4f31d205718040e1c37455ef28f813de120366bdb249',
    'Data/MeshSettings.cs': '80e85c3d05c359325ad672075bbb4b89f5810142a1a0c87aba197c92dd060a1d',
    'Data/UpdatableData.cs': 'bbff060386e7bd70b54ebc12a24994b6ad458399a81346f14cde0d5df3034c95',
    'HeightMapGenerator.cs': '389ede23af6852d47ae40b88bcb30fa5e485f2567f4791606ead6f45dd277de5',
    'MeshGenerator.cs': '22b72fdef23a621d34c4a9021c7c469649a876fb495ae3e68ff04b8c7cc15825',
    'Noise.cs': 'ef30396decedc65f92817e30436a3a3feaffa3df843de0673038b649938fbbed',
    'ThreadedDataRequester.cs': 'ab748f4dc9b9503f11df9cc36cc0e0c7db8f4ac619359bd0b19f80d1cb7c54c4',
}


def stage(source, lab):
    files = []
    for name, digest in SOURCES.items():
        script = source / SCRIPTS / name
        dest = lab / 'Assets' / Path(name).name
        if script.resolve() != script or not script.is_file() or dest.resolve() != dest or dest.exists():
            raise ValueError('Use clean project folders and Procedural Landmass Generation at ' + COMMIT)
        data = script.read_bytes()
        if sha256(data).hexdigest() != digest:
            raise ValueError('Expected ' + name + ' at ' + COMMIT)
        files.append((dest, data))
    for path, data in files:
        with path.open('xb') as stream:
            stream.write(data)
