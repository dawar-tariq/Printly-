"""QA cloud bridge. Tokens come from the environment, never command arguments.
Uses only the fixed isolated test website. No Razorpay secret belongs on devices.
"""
import argparse
import base64
import json
import os
from pathlib import Path
import time
import urllib.request
import uuid
from printly_agent import atomic_json, load_json, run_job, validate_config, MAX_PDF_BYTES

URL = 'https://printly-native-test.vercel.app/api/print-agent'


def request(body, token):
    req = urllib.request.Request(URL, data=json.dumps(body).encode(), headers={'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json'}, method='POST')
    # Refuse redirects so the device bearer credential cannot leave this host.
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *args, **kwargs):
            return None
    with urllib.request.build_opener(NoRedirect()).open(req, timeout=60) as response:
        raw = response.read(30 * 1024 * 1024)
        if response.read(1):
            raise ValueError('Response too large')
        value = json.loads(raw)
        # jsonOk returns the payload directly in this repository.
        return value


def cycle(root, config, token, call=request):
    validate_config(config)
    if not config['enabled']:
        raise ValueError('Printing disabled')
    pending = root / 'cloud-claim.json'
    root.mkdir(parents=True, exist_ok=True)
    if not pending.exists():
        atomic_json(pending, {'claim_id': str(uuid.uuid4())})
    claim = load_json(pending)['claim_id']
    response = call({'action': 'claim', 'claim_id': claim}, token)
    job = response.get('job')
    if job is None:
        # Preserve claim UUID so a lost successful response can be recovered.
        return 'waiting'
    if job['state'] != 'claimed':
        pending.unlink()
        return 'acknowledged'
    if job.get('claim_id') != claim:
        raise ValueError('Claim mismatch')
    job = dict(job)
    job.pop('claim_id'); job.pop('state')
    if job['shop_id'] != config['shop_id']:
        raise ValueError('Wrong shop')
    # Validate identifiers before using either one as a local path.
    from printly_agent import validate_job
    validate_job(job, config)
    pdf = base64.b64decode(response['pdf_base64'], validate=True)
    if len(pdf) > MAX_PDF_BYTES:
        raise ValueError('PDF too large')
    inbox = root / 'inbox'
    inbox.mkdir(exist_ok=True)
    target = inbox / job['file']
    if not target.exists():
        with target.open('xb') as stream:
            stream.write(pdf)
    manifest = inbox / (job['id'] + '.json')
    if not manifest.exists():
        atomic_json(manifest, job)
    result = run_job(root, manifest, config, execute=True)
    if result == 'already_recorded':
        journal = load_json(root / 'state' / (job['id'] + '.json'))
        result = 'submitted' if journal.get('state') == 'submitted' else 'needs_review'
    if result not in ('submitted', 'needs_review'):
        raise ValueError('Uncertain job outcome')
    reply = call({'action': 'finish', 'claim_id': claim, 'outcome': result}, token)
    if not reply.get('job') or reply['job']['state'] != result:
        raise ValueError('Acknowledgment pending')
    pending.unlink()
    target.unlink(missing_ok=True)
    manifest.unlink(missing_ok=True)
    return result


def main():
    parser = argparse.ArgumentParser(description='Printly isolated QA cloud print worker')
    parser.add_argument('--root', type=Path, required=True)
    parser.add_argument('--config', type=Path, required=True)
    args = parser.parse_args()
    token = os.environ.get('PRINTLY_DEVICE_TOKEN', '')
    if len(token) != 64 or any(c not in 'abcdef0123456789' for c in token):
        raise ValueError('Set PRINTLY_DEVICE_TOKEN to the registered QA device token')
    while True:
        try:
            print(cycle(args.root.resolve(), load_json(args.config), token), flush=True)
        except Exception:
            # Do not print exception messages: they may contain credentials.
            print('Paused job: connection or validation needs attention. No automatic reprint.', flush=True)
        time.sleep(10)


if __name__ == '__main__':
    main()
