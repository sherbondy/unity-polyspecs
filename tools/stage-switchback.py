"""Import the original Rigidbody2D behaviours from PhysicsExamples2D."""
from pathlib import Path
from hashlib import sha256

COMMIT = 'd6fec18b943393031e54c0473e4fcfcb1d66373a'
SCRIPTS = Path('OldPhysics2D/Assets/Scripts/SceneSpecific')
SOURCES = {
    'Rigidbody2D_SlideAllBodyTypes.cs': '81d09f8316fb3863a9989df3b9d708751a0bee0f7056eaf8f27c0c0dbcdbf46e',
    'Rigidbody2D_SlideGravitySlip.cs': '0538022446f569b30c1e932a72ee4bb4c1a9700298972bf1af0e1cd2aa2153a6',
    'Rigidbody2D_SlideGravityNoSlip.cs': '4d9cbb82640c96aacb6f1b7a1115f8040a67bd1c87ff9edf440c384329cd17aa',
    'Rigidbody2D_SlideSurfaceAnchor.cs': '5a97a016714db89096b2948944e4642c449b604961e462aee01004206208767a',
    'Rigidbody2D_SlideMoveSlideAngle.cs': '5d245bcc0a6e88cb43455661350d781e7398298ad4d56cf44aeba958f05783da',
    'Rigidbody2D_AddForceXY.cs': '269139ee944cd37c8a30e0f96f4372584eaf52915f9cf9882fb13ad9223daac7',
    'Rigidbody2D_AddRelativeForceXY.cs': '852ab7d40eb8f31bee8c192e15d5b6107338b82933b263e13e8075db761ef700',
    'Rigidbody2D_MovePositionAndRotation.cs': '59d61dc3ca5041c69450d5871c9f0208f5d8681299daad588174dada03656af4',
    'Rigidbody2D_TotalForceTorque.cs': 'd4243e92155de071a6c53fde2916e420494098537077f4c4cd449b330c5f0023',
    'Rigidbody2D_VelocityXY.cs': '9cebda3acf9ee120b9d93a2ddc3820748fcd590b709bf245d585860523e19805',
    'Rigidbody2D_QuadraticDrag.cs': 'db36e9b7e34797d0130d2fad6c101052aedfb87c1f960f0aa81e6bbf2082ea77',
}


def stage(source, lab):
    files = []
    for name, digest in SOURCES.items():
        script = source / SCRIPTS / name
        dest = lab / 'Assets' / name
        if script.resolve() != script or not script.is_file() or dest.resolve() != dest or dest.exists():
            raise ValueError('Use clean project folders and PhysicsExamples2D at ' + COMMIT)
        data = script.read_bytes()
        if sha256(data).hexdigest() != digest:
            raise ValueError('Expected ' + name + ' at ' + COMMIT)
        files.append((dest, data))
    for path, data in files:
        with path.open('xb') as stream:
            stream.write(data)
