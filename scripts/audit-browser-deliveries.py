"""Independently read two fresh packages downloaded by tests/browser-exports.mjs."""
import hashlib
import io
import json
from pathlib import Path, PurePosixPath
import re
import zipfile
import ezdxf


def require(condition, message):
    if not condition:
        raise ValueError(message)


def fingerprint(data):
    return {'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}


def inspect_dxf(data, name):
    document = ezdxf.read(io.StringIO(data.decode('utf-8-sig')))
    audit = document.audit()
    require(not audit.errors and not audit.fixes, f'{name}: CAD errors={audit.errors}, repairs={audit.fixes}')
    return {'name': name, 'entities': len(document.modelspace()), 'errors': 0, 'repairs': 0}


def inspect_archive(path, direct_path):
    with zipfile.ZipFile(path) as archive:
        require(archive.testzip() is None, path.name + ': CRC verification failed')
        names = archive.namelist()
        require(len(names) == len(set(names)), path.name + ': duplicate ZIP names')
        require(len(names) == len({name.casefold() for name in names}), path.name + ': case-colliding ZIP names')
        for name in names:
            member_path = PurePosixPath(name)
            require(not member_path.is_absolute() and '..' not in member_path.parts and '\\' not in name,
                    path.name + ': unsafe member name ' + name)
        manifest = json.loads(archive.read('manifest.json'))
        require(manifest.get('format') == 'valofab-delivery-v1' and manifest.get('scope') == 'production',
                path.name + ': unexpected delivery format or scope')
        files = manifest.get('files')
        require(isinstance(files, list) and files, path.name + ': missing manifest inventory')
        manifest_names = [member['name'] for member in files]
        require(len(manifest_names) == len(set(manifest_names)), path.name + ': duplicate manifest names')
        require(set(names) == set(manifest_names) | {'manifest.json'} and 'manifest.json' not in manifest_names,
                path.name + ': manifest and archive inventories differ')
        for member in files:
            require(type(member.get('bytes')) is int and member['bytes'] >= 0,
                    path.name + ': invalid member size')
            require(isinstance(member.get('sha256'), str) and re.fullmatch(r'[0-9a-f]{64}', member['sha256']),
                    path.name + ': invalid member digest')
            require(fingerprint(archive.read(member['name'])) == {'bytes': member['bytes'], 'sha256': member['sha256']},
                    path.name + ': manifest mismatch for ' + member['name'])
        drawings = [inspect_dxf(archive.read(name), name) for name in names if name.lower().endswith('.dxf')]
        glass = [name for name in names if name.endswith('_glass.dxf')]
        require(len(glass) == 1, path.name + ': expected one Glass drawing')
        direct = direct_path.read_bytes()
        require(direct == archive.read(glass[0]), path.name + ': direct Glass and ZIP member differ')
        direct_audit = inspect_dxf(direct, direct_path.name)
        return {
            'name': path.name,
            'sha256': hashlib.sha256(path.read_bytes()).hexdigest(),
            'crc': 'passed',
            'manifestMembers': len(files),
            'inventory': names,
            'drawings': drawings,
            'directMatch': direct_audit,
        }


def audit(root):
    directory = root / 'tests' / 'results' / 'browser'
    target = root / 'validation' / 'final-independent-cad.json'
    report = {
        'status': 'running',
        'reader': 'ezdxf ' + ezdxf.__version__,
        'scope': 'ordinary-box and offline-nurbs from tests/browser-exports.mjs; older work-area artifacts excluded',
        'packages': [], 'dxfParses': 0, 'manifestMembers': 0, 'directMatches': 0,
    }
    try:
        suite_path = root / 'tests' / 'results' / 'browser-exports.json'
        suite = json.loads(suite_path.read_text())
        checks = suite.get('results')
        require(isinstance(checks, list) and len(checks) == 10 and suite.get('passed') == 10
                and all(check.get('passed') is True for check in checks), 'Browser export suite did not complete successfully.')
        manifest_path = root / 'dist' / 'BUILD_MANIFEST.json'
        manifest = json.loads(manifest_path.read_text())
        report['buildManifestSha256'] = hashlib.sha256(manifest_path.read_bytes()).hexdigest()
        report['buildArtifacts'] = {}
        for stem, runtime in [('ordinary-box', 'index.html'), ('offline-nurbs', 'Valofab_Studio.html')]:
            built = root / 'dist' / runtime
            built_bytes = built.read_bytes()
            require(fingerprint(built_bytes) == manifest['assets']['dist/' + runtime], 'Built runtime differs from its manifest: ' + runtime)
            report['buildArtifacts'][runtime] = fingerprint(built_bytes)
            path = directory / (stem + '.zip')
            direct_path = directory / (stem + '-glass.dxf')
            for artifact in [path, direct_path]:
                require(artifact.stat().st_mtime_ns >= built.stat().st_mtime_ns,
                        artifact.name + ': stale download predates the current build; rerun browser exports.')
                require(suite_path.stat().st_mtime_ns >= artifact.stat().st_mtime_ns,
                        artifact.name + ': browser export suite report predates this download.')
            entry = inspect_archive(path, direct_path)
            report['packages'].append(entry)
            report['dxfParses'] += len(entry['drawings']) + 1
            report['manifestMembers'] += entry['manifestMembers']
            report['directMatches'] += 1
        report['status'] = 'passed'
    except Exception as error:
        report['status'] = 'failed'
        report['error'] = str(error)
        raise
    finally:
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps(report, indent=2) + '\n')
    print(json.dumps(report, indent=2))
    return report


if __name__ == '__main__':
    audit(Path(__file__).resolve().parents[1])
