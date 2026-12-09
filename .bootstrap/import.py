import hashlib
import io
import json
from pathlib import Path, PurePosixPath
import zipfile

archive = b''.join(Path('.bootstrap/source.zip.part-' + part).read_bytes() for part in ['01', '02'])
assert hashlib.sha256(archive).hexdigest() == 'fc73c73cb3364fcbe98952421884398196a791708f9f0464eb75486fd61ddf8a', 'Source archive digest mismatch'
with zipfile.ZipFile(io.BytesIO(archive)) as release:
    assert release.testzip() is None, 'Source archive CRC mismatch'
    names = release.namelist()
    assert len(names) == len(set(names)), 'Duplicate archive entry'
    for name in names:
        path = PurePosixPath(name)
        assert path.parts[0] == 'valofab-studio' and '..' not in path.parts and not path.is_absolute(), 'Invalid source path'
        target = Path(*path.parts[1:])
        assert target.parts and '.git' not in target.parts and '.github' not in target.parts, 'Unexpected repository metadata'
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(release.read(name))

for line in Path('SHA256SUMS.txt').read_text().splitlines():
    if not line or line.startswith('#'):
        continue
    digest, name = line.split('  ', 1)
    assert hashlib.sha256(Path(name).read_bytes()).hexdigest() == digest, 'Member digest mismatch: ' + name

count = json.loads(Path('LINE_COUNT.json').read_text())
total = 0
for record in count['files']:
    content = Path(record['file']).read_bytes()
    lines = content.count(b'\n') + (0 if content.endswith(b'\n') else 1)
    assert lines == record['lines'] and len(content) == record['bytes'], 'Counted source mismatch'
    total += lines
assert total == 29690 and total <= 30000, 'Production line ceiling changed'
print('Verified complete source archive, every member hash, and 29,690 production lines.')
