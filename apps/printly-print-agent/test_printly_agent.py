import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import printly_agent as agent

SHOP = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
JOB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'


class AgentTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        (self.root / 'inbox').mkdir()
        self.exe = self.root / 'SumatraPDF.exe'
        self.exe.touch()
        self.config = {'mode': 'local-qa', 'shop_id': SHOP, 'printer': 'Shop printer', 'enabled': True, 'sumatra_path': str(self.exe), 'capabilities': {'paper_size': ['A4'], 'color': ['bw'], 'sides': ['single', 'duplex']}}
        self.pdf = b'%PDF-1.7\nsynthetic fixture only'
        self.job = {'version': 1, 'id': JOB, 'shop_id': SHOP, 'file': JOB + '.pdf', 'sha256': hashlib.sha256(self.pdf).hexdigest(), 'copies': 2, 'paper_size': 'A4', 'color': 'bw', 'sides': 'duplex'}
        self.manifest = self.root / 'inbox' / (JOB + '.json')
        self.save()

    def save(self):
        self.manifest.write_text(json.dumps(self.job))
        (self.root / 'inbox' / (JOB + '.pdf')).write_bytes(self.pdf)

    def run_job(self, runner, execute=True):
        with patch.object(agent.sys, 'platform', 'win32'):
            return agent.run_job(self.root, self.manifest, self.config, execute, runner)

    def test_dry_run_never_submits_or_claims(self):
        self.assertEqual(self.run_job(lambda *a, **k: self.fail(), False), 'validated_only')
        self.assertFalse(list((self.root / 'state').glob('*.json')))

    def test_success_is_not_replayed_and_uses_frozen_pdf(self):
        calls = []
        def runner(argv, **kwargs):
            calls.append(argv)
            self.assertFalse(kwargs['shell'])
            self.assertEqual(Path(argv[-1]).read_bytes(), self.pdf)
            self.assertEqual(json.loads((self.root / 'state' / (JOB + '.json')).read_text())['state'], 'needs_review')
            return subprocess.CompletedProcess(argv, 0)
        self.assertEqual(self.run_job(runner), 'submitted')
        self.assertEqual(self.run_job(runner), 'already_recorded')
        self.assertEqual(len(calls), 1)
        self.assertIn('paper=A4,monochrome,duplexlong,2x,noscale', calls[0])
        self.assertFalse(list((self.root / 'state').glob('*.pdf')))

    def test_uncertain_outcome_never_retries(self):
        def timeout(*args, **kwargs):
            raise subprocess.TimeoutExpired('synthetic', 120)
        self.assertEqual(self.run_job(timeout), 'needs_review')
        self.assertEqual(self.run_job(lambda *a, **k: self.fail()), 'already_recorded')

    def test_spooler_error_is_review_not_success(self):
        self.assertEqual(self.run_job(lambda *a, **k: subprocess.CompletedProcess([], 1)), 'needs_review')

    def test_disabled_blocks_execution(self):
        self.config['enabled'] = False
        with self.assertRaises(ValueError):
            self.run_job(lambda *a, **k: self.fail())

    def test_mismatch_path_hash_options_and_copies_rejected(self):
        for key, value in [('shop_id', JOB), ('file', '../private.pdf'), ('sha256', '0'*64), ('color', 'color'), ('copies', True), ('copies', 101), ('version', True)]:
            with self.subTest(key=key):
                old = self.job[key]
                self.job[key] = value
                self.save()
                with self.assertRaises(ValueError):
                    self.run_job(lambda *a, **k: self.fail())
                self.job[key] = old
        self.save()

    def test_symlink_pdf_rejected(self):
        source = self.root / 'inbox' / (JOB + '.pdf')
        source.unlink()
        target = self.root / 'other.pdf'
        target.write_bytes(self.pdf)
        source.symlink_to(target)
        with self.assertRaises(ValueError):
            self.run_job(lambda *a, **k: self.fail())

    def test_duplicate_json_rejected(self):
        self.manifest.write_text('{"id": 1, "id": 2}')
        with self.assertRaises(ValueError):
            agent.load_json(self.manifest)

    def test_existing_crash_journal_blocks_resubmit(self):
        (self.root / 'state').mkdir()
        (self.root / 'state' / (JOB + '.json')).write_text('')
        self.assertEqual(self.run_job(lambda *a, **k: self.fail()), 'already_recorded')


if __name__ == '__main__':
    unittest.main()
