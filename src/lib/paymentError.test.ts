import { describe, expect, it } from 'vitest';
import { paymentErrorMessage } from './paymentError';

const gatewayError = (body: unknown, status = 422) => ({
  message: 'Edge Function returned a non-2xx status code',
  context: new Response(JSON.stringify(body), { status }),
});

describe('paymentErrorMessage', () => {
  it('explains the actual Masterfy maximum instead of hiding it behind an Edge Function error', async () => {
    const message = await paymentErrorMessage(gatewayError({ error: 'Amount exceeds the maximum allowed', details: { ticketMax: 25000 } }));
    expect(message).toContain('250,00');
    expect(message).toContain('aumentar esse limite');
    expect(message).not.toContain('Edge Function');
  });
  it('uses the gateway code when the maximum is omitted', async () => {
    expect(await paymentErrorMessage(gatewayError({ code: 'payment.businessLogic.ticketMax' }))).toContain('ultrapassa o limite');
  });
  it('explains minimum and rate limits', async () => {
    expect(await paymentErrorMessage(gatewayError({ details: { ticketMin: 500 } }))).toContain('5,00');
    expect(await paymentErrorMessage(gatewayError({}, 429))).toContain('Aguarde');
  });
  it('handles network errors and non-JSON server failures', async () => {
    expect(await paymentErrorMessage({ message: 'Failed to fetch' })).toContain('conexão');
    expect(await paymentErrorMessage({ message: 'Error', context: new Response('Bad Gateway', { status: 502 }) })).toContain('indisponível');
  });
  it('preserves useful validation messages', async () => {
    expect(await paymentErrorMessage(gatewayError({ error: 'Nome e CPF são obrigatórios' }, 400))).toBe('Nome e CPF são obrigatórios');
  });
});