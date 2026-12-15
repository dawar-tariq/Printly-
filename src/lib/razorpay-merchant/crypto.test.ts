import {expect,it} from 'vitest';
import {createHmac} from 'node:crypto';
import {sealCredentials,openCredentials,validWebhook} from './crypto';
const credentials={keyId:'rzp_test_example',keySecret:'fictional-test-secret',webhookSecret:'fictional-webhook-secret'},master='ab'.repeat(32);
it('encrypts and authenticates credentials with random nonces',()=>{const a=sealCredentials(credentials,'shop:one',master),b=sealCredentials(credentials,'shop:one',master);expect(a).not.toBe(b);expect(a).not.toContain(credentials.keySecret);expect(openCredentials(a,'shop:one',master)).toEqual(credentials)});
it('cannot decrypt another shop or wrong encryption key',()=>{const a=sealCredentials(credentials,'shop:one',master);expect(()=>openCredentials(a,'shop:two',master)).toThrow();expect(()=>openCredentials(a,'shop:one','cd'.repeat(32))).toThrow()});
it('rejects live keys and invalid master keys',()=>{expect(()=>sealCredentials({...credentials,keyId:'rzp_live_example'},'platform',master)).toThrow();expect(()=>sealCredentials(credentials,'platform','bad')).toThrow()});
it('validates raw webhook bytes and rejects tampering',()=>{const body=Buffer.from('{"event":"payment.captured"}'),sig=createHmac('sha256',credentials.webhookSecret).update(body).digest('hex');expect(validWebhook(body,sig,credentials.webhookSecret)).toBe(true);expect(validWebhook(Buffer.from('{}'),sig,credentials.webhookSecret)).toBe(false);expect(validWebhook(body,'bad',credentials.webhookSecret)).toBe(false)});
