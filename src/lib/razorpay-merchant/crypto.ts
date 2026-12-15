import {createCipheriv, createDecipheriv, randomBytes, createHmac, timingSafeEqual} from 'node:crypto';
export type TestCredentials={keyId:string;keySecret:string;webhookSecret:string};
function key(value:string){if(!/^[a-f0-9]{64}$/i.test(value))throw Error('Credential encryption is not configured');return Buffer.from(value,'hex')}
export function sealCredentials(credentials:TestCredentials,scope:string,master:string){
 if(!/^rzp_test_[A-Za-z0-9]+$/.test(credentials.keyId)||credentials.keySecret.length<8||credentials.keySecret.length>256||credentials.webhookSecret.length<16||credentials.webhookSecret.length>256)throw Error('Use test keys and a webhook secret of at least 16 characters');
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key(master),iv);cipher.setAAD(Buffer.from(scope));
 const data=Buffer.concat([cipher.update(JSON.stringify(credentials),'utf8'),cipher.final()]);
 return ['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),data.toString('base64url')].join('.');
}
export function openCredentials(value:string,scope:string,master:string):TestCredentials{
 const [version,iv,tag,data,...extra]=value.split('.');if(version!=='v1'||!iv||!tag||!data||extra.length)throw Error('Invalid credentials');
 const decipher=createDecipheriv('aes-256-gcm',key(master),Buffer.from(iv,'base64url'));decipher.setAAD(Buffer.from(scope));decipher.setAuthTag(Buffer.from(tag,'base64url'));
 return JSON.parse(Buffer.concat([decipher.update(Buffer.from(data,'base64url')),decipher.final()]).toString('utf8'));
}
/** Verify the exact raw request bytes, never parsed/re-serialized JSON. Signature is not fulfilment proof. */
export function validWebhook(body:Uint8Array,signature:string,secret:string){
 if(!secret||!signature||!/^[a-f0-9]{64}$/i.test(signature))return false;
 return timingSafeEqual(createHmac('sha256',secret).update(body).digest(),Buffer.from(signature,'hex'));
}
