import base64
import hashlib
import tempfile
from pathlib import Path
import unittest
from unittest.mock import patch
import cloud_worker


class CloudWorkerTest(unittest.TestCase):
    def test_lost_ack_does_not_submit_again(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            shop = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
            jobid = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
            pdf = b'%PDF-1.7\nsynthetic'
            config = {'mode': 'local-qa', 'shop_id': shop, 'enabled': True, 'printer': 'QA', 'capabilities': {'paper_size': ['A4'], 'color': ['bw'], 'sides': ['single']}}
            fail_ack = [True]
            claims = []
            def call(body, token):
                claims.append(body['claim_id'])
                if body['action'] == 'finish':
                    if fail_ack[0]:
                        fail_ack[0] = False
                        raise OSError('Lost acknowledgment')
                    return {'job': {'id': jobid, 'state': body['outcome']}}
                return {'job': {'version': 1, 'id': jobid, 'shop_id': shop, 'claim_id': body['claim_id'], 'state': 'claimed', 'file': jobid+'.pdf', 'sha256': hashlib.sha256(pdf).hexdigest(), 'copies': 1, 'paper_size': 'A4', 'color': 'bw', 'sides': 'single'}, 'pdf_base64': base64.b64encode(pdf).decode()}
            def dispatch(root, manifest, config, execute):
                state = root / 'state'
                state.mkdir(exist_ok=True)
                journal = state / (jobid+'.json')
                if journal.exists():
                    return 'already_recorded'
                journal.write_text('{"state":"submitted"}')
                return 'submitted'
            with patch.object(cloud_worker, 'run_job', side_effect=dispatch):
                with self.assertRaises(OSError):
                    cloud_worker.cycle(root, config, 'token', call)
                self.assertTrue((root/'cloud-claim.json').exists())
                self.assertEqual(cloud_worker.cycle(root, config, 'token', call), 'submitted')
            self.assertEqual(len(set(claims)), 1)
            self.assertFalse((root/'cloud-claim.json').exists())

    def test_disabled_does_not_contact_server(self):
        config = {'mode': 'local-qa', 'shop_id': 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'enabled': False, 'printer': 'QA', 'capabilities': {'paper_size': ['A4'], 'color': ['bw'], 'sides': ['single']}}
        with tempfile.TemporaryDirectory() as temp:
            with self.assertRaises(ValueError):
                cloud_worker.cycle(Path(temp), config, 'token', lambda *a: self.fail())


if __name__ == '__main__':
    unittest.main()
