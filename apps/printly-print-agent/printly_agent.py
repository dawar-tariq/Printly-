"""Printly Windows agent candidate: local QA inbox, no cloud credentials.

Python 3.11+, SumatraPDF installed separately from its official publisher.
Never automatically resubmit a job after a crash or an uncertain spooler result.
"""
from __future__ import annotations
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time
import uuid

MAX_PDF_BYTES = 50 * 1024 * 1024
PAPERS = {'A4', 'A3', 'A5', 'Legal'}


def uuid_text(value):
    if not isinstance(value, str) or str(uuid.UUID(value)) != value:
        raise ValueError('Expected canonical UUID')
    return value


def load_json(path):
    if path.stat().st_size > 64 * 1024:
        raise ValueError('JSON file too large')
    def unique_pairs(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValueError('Duplicate JSON field')
            result[key] = value
        return result
    value = json.loads(path.read_text(encoding='utf-8'), object_pairs_hook=unique_pairs)
    if not isinstance(value, dict):
        raise ValueError('Expected JSON object')
    return value


def validate_config(config):
    uuid_text(config.get('shop_id'))
    if config.get('mode') != 'local-qa':
        raise ValueError('Only local-qa mode is supported')
    printer = config.get('printer')
    if not isinstance(printer, str) or not printer.strip() or len(printer) > 200 or any(ord(c) < 32 for c in printer) or printer.startswith('-'):
        raise ValueError('Invalid printer name')
    capabilities = config.get('capabilities', {})
    for key, allowed in [('paper_size', PAPERS), ('color', {'bw', 'color'}), ('sides', {'single', 'duplex'})]:
        values = capabilities.get(key)
        if not isinstance(values, list) or not values or any(v not in allowed for v in values):
            raise ValueError('Explicit printer capabilities required')
    if type(config.get('enabled')) is not bool:
        raise ValueError('Explicit enabled flag required')
    return config


def validate_job(job, config):
    if set(job) != {'version', 'id', 'shop_id', 'file', 'sha256', 'copies', 'paper_size', 'color', 'sides'}:
        raise ValueError('Unexpected or missing job fields')
    if type(job['version']) is not int or job['version'] != 1:
        raise ValueError('Unsupported job version')
    uuid_text(job['id'])
    if job['shop_id'] != config['shop_id']:
        raise ValueError('Wrong shop')
    if job['file'] != job['id'] + '.pdf':
        raise ValueError('File must be a job-ID PDF, not an arbitrary path')
    if not isinstance(job['sha256'], str) or not re.fullmatch('[0-9a-f]{64}', job['sha256']):
        raise ValueError('Invalid file hash')
    if type(job['copies']) is not int or not 1 <= job['copies'] <= 100:
        raise ValueError('Invalid copies')
    for key in ('paper_size', 'color', 'sides'):
        if job[key] not in config['capabilities'][key]:
            raise ValueError('Requested option not supported by configured printer')
    return job


def print_command(executable, printer, job, pdf):
    # Argument vector only: never pass filenames/printer names through a shell.
    settings = ','.join([
        f"paper={job['paper_size']}", 'monochrome' if job['color'] == 'bw' else 'color',
        'simplex' if job['sides'] == 'single' else 'duplexlong', f"{job['copies']}x", 'noscale',
    ])
    return [str(executable), '-silent', '-print-to', printer, '-print-settings', settings, str(pdf)]


def atomic_json(path, value):
    temporary = path.with_suffix('.tmp')
    with temporary.open('w', encoding='utf-8') as stream:
        json.dump(value, stream, sort_keys=True)
        stream.flush()
        os.fsync(stream.fileno())
    os.replace(temporary, path)


def run_job(root, manifest, config, execute=False, runner=subprocess.run):
    """Local inbox is operator-controlled. Dry-run never creates a dispatch claim."""
    validate_config(config)
    job = validate_job(load_json(manifest), config)
    if manifest.name != job['id'] + '.json' or manifest.is_symlink():
        raise ValueError('Unexpected manifest path')
    inbox = (root / 'inbox').resolve()
    source = inbox / job['file']
    if source.is_symlink() or source.resolve().parent != inbox:
        raise ValueError('Unsafe PDF path')
    if not 5 <= source.stat().st_size <= MAX_PDF_BYTES:
        raise ValueError('Invalid PDF size')
    with source.open('rb') as stream:
        data = stream.read(MAX_PDF_BYTES + 1)
    if len(data) > MAX_PDF_BYTES or not data.startswith(b'%PDF-') or hashlib.sha256(data).hexdigest() != job['sha256']:
        raise ValueError('PDF verification failed')
    state_dir = root / 'state'
    state_dir.mkdir(parents=True, exist_ok=True)
    journal = state_dir / (job['id'] + '.json')
    if journal.exists():
        # Never retry even if the process died before it could update the journal.
        return 'already_recorded'
    if not execute:
        return 'validated_only'
    if not config['enabled']:
        raise ValueError('Automatic printing is disabled')
    executable = Path(config.get('sumatra_path', ''))
    if sys.platform != 'win32' or not executable.is_absolute() or executable.name.lower() != 'sumatrapdf.exe' or not executable.is_file():
        raise ValueError('Windows and an explicit installed SumatraPDF executable required')
    # O_EXCL establishes a durable, per-job claim across processes BEFORE any
    # spooler action. A failure after this point needs operator inspection.
    try:
        stream = journal.open('x', encoding='utf-8')
    except FileExistsError:
        return 'already_recorded'
    with stream:
        json.dump({'id': job['id'], 'state': 'needs_review', 'reason': 'dispatch_outcome_unknown'}, stream)
        stream.flush()
        os.fsync(stream.fileno())
    # Private frozen copy avoids printing a different file if the inbox changes.
    frozen = state_dir / (job['id'] + '.pdf')
    try:
        with frozen.open('xb') as stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
        result = runner(print_command(executable, config['printer'], job, frozen), shell=False, timeout=120, check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if result.returncode != 0:
            raise RuntimeError('Spooler submission failed')
        atomic_json(journal, {'id': job['id'], 'state': 'submitted', 'reason': 'spooler_submission_only_not_physical_completion'})
        return 'submitted'
    except Exception:
        # Deliberately retain the claim. Do not leak customer filenames or errors.
        return 'needs_review'
    finally:
        try:
            frozen.unlink(missing_ok=True)
        except OSError:
            pass


def main():
    parser = argparse.ArgumentParser(description='Printly local QA Windows print agent (dry-run by default)')
    parser.add_argument('--root', type=Path, required=True, help='Private operator-owned inbox/state directory')
    parser.add_argument('--config', type=Path, required=True)
    parser.add_argument('--execute', action='store_true', help='Actually submit to the configured Windows printer')
    parser.add_argument('--watch', action='store_true', help='Poll local inbox every five seconds')
    args = parser.parse_args()
    root = args.root.resolve()
    (root / 'inbox').mkdir(parents=True, exist_ok=True)
    while True:
        config = validate_config(load_json(args.config))
        for manifest in sorted((root / 'inbox').glob('*.json')):
            try:
                result = run_job(root, manifest, config, args.execute)
            except (OSError, ValueError, KeyError, TypeError):
                result = 'rejected'
            print(f'{manifest.stem}: {result}', flush=True)
        if not args.watch:
            break
        time.sleep(5)


if __name__ == '__main__':
    main()
