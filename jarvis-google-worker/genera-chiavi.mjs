// node genera-chiavi.mjs  -> stampa i segreti da impostare
const b = (x) => Buffer.from(x).toString('base64url');
const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
console.log('HUB_TOKEN', b(crypto.getRandomValues(new Uint8Array(32))));
console.log('ENC_KEY', b(crypto.getRandomValues(new Uint8Array(32))));
console.log('VAPID_PUBLIC_KEY', b(await crypto.subtle.exportKey('raw', k.publicKey)));
console.log('VAPID_PRIVATE_KEY', (await crypto.subtle.exportKey('jwk', k.privateKey)).d);
