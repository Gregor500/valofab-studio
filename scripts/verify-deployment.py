"""Verify Pages against the manifest hash retained by the successful build job."""
import argparse
import hashlib
import json
from pathlib import PurePosixPath
import re
import time
import urllib.error
import urllib.parse
import urllib.request


def verify(base, expected_manifest_sha256, revision='', attempts=6, retry_delay=5):
    if not re.fullmatch(r'[0-9a-f]{64}', expected_manifest_sha256):
        raise ValueError('A trusted SHA-256 from the build job is required.')
    if attempts < 1 or retry_delay < 0:
        raise ValueError('Invalid retry policy.')
    base = base.rstrip('/') + '/'

    def read_verified(name, expected_hash, expected_size=None):
        query = urllib.parse.urlencode({'rev': revision or expected_manifest_sha256})
        url = base + urllib.parse.quote(name, safe='/') + '?' + query
        for attempt in range(attempts):
            try:
                request = urllib.request.Request(url, headers={'Cache-Control': 'no-cache'})
                with urllib.request.urlopen(request, timeout=60) as response:
                    data = response.read()
                if expected_size is not None and len(data) != expected_size:
                    raise ValueError('Published byte count differs: ' + name)
                if hashlib.sha256(data).hexdigest() != expected_hash:
                    raise ValueError('Published hash differs: ' + name)
                return data
            except (OSError, urllib.error.URLError, ValueError):
                if attempt + 1 == attempts:
                    raise
                time.sleep(retry_delay)

    manifest = json.loads(read_verified('BUILD_MANIFEST.json', expected_manifest_sha256))
    assets = manifest.get('assets')
    if not isinstance(assets, dict) or not assets:
        raise ValueError('Expected manifest has no assets.')
    for original, expected in assets.items():
        name = original.removeprefix('dist/').replace('src/geometry/vendor/', 'native-kernel/')
        path = PurePosixPath(name)
        if path.is_absolute() or '..' in path.parts or '\\' in name:
            raise ValueError('Unsafe deployment asset path: ' + original)
        read_verified(name, expected['sha256'], expected['bytes'])
        print('Verified', name)
    return len(assets)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url', required=True)
    parser.add_argument('--manifest-sha256', required=True)
    parser.add_argument('--revision', default='')
    parser.add_argument('--attempts', type=int, default=6)
    parser.add_argument('--retry-delay', type=float, default=5)
    args = parser.parse_args()
    verify(args.url, args.manifest_sha256, args.revision, args.attempts, args.retry_delay)
