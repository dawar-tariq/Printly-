import { createHmac, timingSafeEqual } from 'node:crypto';

// Checkout signatures bind the server-stored order ID to the payment ID.
// A valid signature alone is not proof of capture: the caller must separately
// fetch the payment from Razorpay and check captured status, order, amount and currency.
export function verifyRazorpayCheckoutSignature(orderId, paymentId, signature, secret) {
  if (typeof secret !== 'string' || !secret || typeof orderId !== 'string' || !/^order_[A-Za-z0-9]+$/.test(orderId) ||
      typeof paymentId !== 'string' || !/^pay_[A-Za-z0-9]+$/.test(paymentId) || typeof signature !== 'string' || !/^[a-fA-F0-9]{64}$/.test(signature)) return false;
  const expected = createHmac('sha256', secret).update(`${orderId}|${paymentId}`, 'utf8').digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}

export function matchesCapturedTestPayment(payment, expected) {
  return !!payment && !!expected && payment.id === expected.paymentId && payment.order_id === expected.orderId &&
    payment.status === 'captured' && payment.captured === true && payment.amount_refunded === 0 && payment.currency === 'INR' &&
    Number.isSafeInteger(expected.amountPaise) && expected.amountPaise > 0 && payment.amount === expected.amountPaise;
}
