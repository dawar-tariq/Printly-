"""Create a local QA manifest for an operator-supplied, synthetic PDF only."""
import argparse
import hashlib
import json
from pathlib import Path
import uuid
from printly_agent import MAX_PDF_BYTES, load_json, validate_config


def main():
    parser = argparse.ArgumentParser(description='Prepare a synthetic local print test (does not print)')
    parser.add_argument('--root', type=Path, required=True)
    parser.add_argument('--config', type=Path, required=True)
    parser.add_argument('--pdf', type=Path, required=True, help='Synthetic PDF without personal data')
    args = parser.parse_args()
    config = validate_config(load_json(args.config))
    if not 5 <= args.pdf.stat().st_size <= MAX_PDF_BYTES:
        raise ValueError('Invalid PDF size')
    with args.pdf.open('rb') as stream:
        data = stream.read(MAX_PDF_BYTES + 1)
    if len(data) > MAX_PDF_BYTES or not data.startswith(b'%PDF-'):
        raise ValueError('Expected a PDF')
    job_id = str(uuid.uuid4())
    inbox = args.root / 'inbox'
    inbox.mkdir(parents=True, exist_ok=True)
    with (inbox / f'{job_id}.pdf').open('xb') as stream:
        stream.write(data)
    # Choose the first configured capabilities; inspect before enabling execution.
    job = {'version': 1, 'id': job_id, 'shop_id': config['shop_id'], 'file': f'{job_id}.pdf', 'sha256': hashlib.sha256(data).hexdigest(), 'copies': 1, 'paper_size': config['capabilities']['paper_size'][0], 'color': config['capabilities']['color'][0], 'sides': config['capabilities']['sides'][0]}
    with (inbox / f'{job_id}.json').open('x', encoding='utf-8') as stream:
        json.dump(job, stream, indent=2)
    print(f'Prepared {job_id}; nothing was printed.')


if __name__ == '__main__':
    main()
