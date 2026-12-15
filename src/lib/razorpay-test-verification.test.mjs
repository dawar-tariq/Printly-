import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { matchesCapturedTestPayment, verifyRazorpayCheckoutSignature } from './razorpay-test-verification.mjs';

describe('test checkout verification', () => {
  const order='order_ABC123', payment='pay_XYZ789', secret='fake-test-secret';
  const signature=createHmac('sha256',secret).update(`${order}|${payment}`).digest('hex');
  it('binds the trusted order and payment to the signature',()=>{
    assert.equal(verifyRazorpayCheckoutSignature(order,payment,signature,secret),true);
    assert.equal(verifyRazorpayCheckoutSignature('order_OTHER',payment,signature,secret),false);
    assert.equal(verifyRazorpayCheckoutSignature(order,payment,'zz'.repeat(32),secret),false);
    assert.equal(verifyRazorpayCheckoutSignature(order,payment,signature,''),false);
  });
  it('requires a captured INR payment for the exact server-expected order, payment, and amount',()=>{
    const expected={orderId:order,paymentId:payment,amountPaise:50000};
    const valid={id:payment,order_id:order,status:'captured',captured:true,amount_refunded:0,currency:'INR',amount:50000};
    assert.equal(matchesCapturedTestPayment(valid,expected),true);
    for (const change of [{amount_refunded:1},{amount_refunded:undefined},{status:'authorized'},{captured:false},{amount:1},{order_id:'order_OTHER'},{id:'pay_OTHER'},{currency:'USD'}]) assert.equal(matchesCapturedTestPayment({...valid,...change},expected),false);
    assert.equal(matchesCapturedTestPayment(valid,{...expected,amountPaise:0}),false);
  });
});
