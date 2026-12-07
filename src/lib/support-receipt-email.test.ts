import { describe, expect, it } from 'vitest';
import { renderSupportReceipt } from './support-receipt-email';

describe('support receipt email', () => {
  const id = 'c6ca5e67-0a1b-40ad-80ea-a91ac16c349a';
  it('shows a non-secret request reference and a fixed support link in HTML and text', () => {
    const email = renderSupportReceipt(id);
    for (const body of [email.html, email.text]) {
      expect(body).toContain(id.toUpperCase());
      expect(body).toContain('https://printly0.vercel.app/support');
      expect(body).toContain('request ID alone does not grant access');
    }
    expect(email.subject).not.toContain('Preview');
    expect(email.html).not.toMatch(/secret=|token=/);
  });
  it('marks previews as fictional and rejects untrusted markup or URLs as IDs', () => {
    expect(renderSupportReceipt(id, true).html).toContain('PREVIEW ONLY');
    expect(renderSupportReceipt(id, true).subject).toContain('[Preview]');
    expect(() => renderSupportReceipt('<script>alert(1)</script>')).toThrow();
  });
});
