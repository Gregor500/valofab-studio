"""Package the complete offline application and its recovery page reproducibly."""
import hashlib
import json
from pathlib import Path, PurePosixPath
import zipfile


def require(condition, message):
    if not condition:
        raise ValueError(message)


def fingerprint(data):
    return {'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}


def package(root):
    dist = root / 'dist'
    version = json.loads((root / 'package.json').read_text())['version']
    manifest_path = dist / 'BUILD_MANIFEST.json'
    manifest = json.loads(manifest_path.read_text())
    require(manifest['version'] == version, 'Build and package versions differ; rebuild first.')
    require(manifest['lockfileSha256'] == hashlib.sha256((root / 'package-lock.json').read_bytes()).hexdigest(),
            'Dependency lockfile changed after the build; rebuild first.')
    for name in ['dist/index.html', 'dist/Valofab_Studio.html', 'dist/recovery.html']:
        require(name in manifest['assets'], 'Required built asset is absent from the manifest: ' + name)
    for name, expected in manifest['assets'].items():
        relative = name.removeprefix('dist/').replace('src/geometry/vendor/', 'native-kernel/')
        path = PurePosixPath(relative)
        require(not path.is_absolute() and '..' not in path.parts and '\\' not in relative,
                'Unsafe build asset path: ' + name)
        require(fingerprint((dist / relative).read_bytes()) == expected, 'Built asset changed: ' + name)
    members = {
        'index.html': (dist / 'Valofab_Studio.html').read_bytes(),
        'recovery.html': (dist / 'recovery.html').read_bytes(),
        'THIRD_PARTY_NOTICES.txt': (dist / 'THIRD_PARTY_NOTICES.txt').read_bytes(),
    }
    for name in ['README.md', 'VALIDATION.md', 'CRITICAL_FIXES.md', 'COMPROMISE_STATUS.csv', 'LINE_COUNT.json']:
        members[name] = (root / name).read_bytes()
        (dist / name).write_bytes(members[name])
    receipt = {
        'version': version,
        'entry': 'index.html',
        'offline': True,
        'files': {name: fingerprint(data) for name, data in members.items()},
    }
    members['READY_MANIFEST.json'] = (json.dumps(receipt, indent=2) + '\n').encode()
    output = dist / f'Valofab_Studio_{version}_Ready.zip'
    temporary = output.with_suffix('.zip.tmp')
    try:
        with zipfile.ZipFile(temporary, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
            for name, data in members.items():
                info = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
                info.compress_type = zipfile.ZIP_DEFLATED
                info.external_attr = 0o100644 << 16
                archive.writestr(info, data, compresslevel=9)
        with zipfile.ZipFile(temporary) as archive:
            require(archive.testzip() is None, 'Ready archive CRC verification failed.')
            require(archive.namelist() == list(members), 'Ready archive member inventory changed.')
            require(all(archive.read(name) == data for name, data in members.items()),
                    'Ready archive member bytes changed.')
            saved = json.loads(archive.read('READY_MANIFEST.json'))
            require(saved == receipt, 'Ready archive receipt changed.')
        temporary.replace(output)
    finally:
        temporary.unlink(missing_ok=True)
    # Bind every published file, including native glue, notices and release reports.
    # The manifest cannot contain its own hash; the workflow retains that separately.
    manifest['assets'] = {
        'dist/' + file.relative_to(dist).as_posix(): fingerprint(file.read_bytes())
        for file in sorted(dist.rglob('*'))
        if file.is_file() and file != manifest_path and not any(part.startswith('.') for part in file.relative_to(dist).parts)
    }
    manifest_temporary = manifest_path.with_suffix('.json.tmp')
    manifest_temporary.write_text(json.dumps(manifest, indent=2) + '\n')
    manifest_temporary.replace(manifest_path)
    print(f'Packaged {output.name}: {output.stat().st_size:,} bytes; all {len(members)} members verified.')


if __name__ == '__main__':
    package(Path(__file__).resolve().parents[1])
