import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

const pad = (s: string, min: number, fill: string) => (s.length >= min ? s : (s + fill).slice(0, Math.max(min, s.length + fill.length)));

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  try {
    const apiKey = Deno.env.get('MASTERFY_API_KEY');
    if (!apiKey) return json({ error: 'Payment gateway not configured' }, 500);

    const body = await req.json();
    if (body.paymentMethod !== 'pix') return json({ error: 'Only PIX is supported' }, 400);
    const amount = Math.round(Number(body.amount));
    if (!Number.isFinite(amount) || amount < 100) return json({ error: 'Invalid amount' }, 400);

    const c = body.customer || {};
    const taxId = String(c.document || '').replace(/\D/g, '');
    if (!c.name || !taxId) return json({ error: 'Nome e CPF são obrigatórios' }, 400);
    let phone = String(c.phone || '').replace(/\D/g, '');
    if (phone && !phone.startsWith('55')) phone = '55' + phone;

    const s = body.shipping;
    const fee = s ? Math.max(0, Math.round(Number(s.fee) || 0)) : 0;
    const itemsTarget = Math.max(1, amount - fee);

    // Real products from the cart
    const rawItems: Array<any> = Array.isArray(body.items) ? body.items : [];
    let items = rawItems
      .filter((i) => i && Number(i.quantity) > 0)
      .map((i) => ({
        quantity: Math.round(Number(i.quantity)),
        name: pad(String(i.title || 'Produto').slice(0, 256), 3, ' - Produto'),
        price: Math.round(Number(i.unitPrice) || 0),
        type: s ? 'PHYSICAL' : 'DIGITAL',
      }));
    const sum = items.reduce((t, i) => t + i.price * i.quantity, 0);
    if (!items.length || sum !== itemsTarget) {
      // Prices changed by discounts/vouchers: keep product names, match the charged total
      const names = items.length ? items.map((i) => `${i.quantity}x ${i.name}`).join(', ') : 'Pedido Shopee Oficial';
      items = [{ quantity: 1, name: pad(names.slice(0, 256), 3, ' - Pedido'), price: itemsTarget, type: s ? 'PHYSICAL' : 'DIGITAL' }];
    }

    const projectId = Deno.env.get('SUPABASE_URL') || '';
    const payload: Record<string, unknown> = {
      amount,
      currency: 'BRL',
      method: 'PIX',
      description: 'Pedido Shopee Oficial',
      externalRef: `lov_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      notificationUrl: `${projectId}/functions/v1/check-payment-status`,
      payer: {
        name: String(c.name).slice(0, 120),
        taxId,
        ...(c.email ? { email: c.email } : {}),
        ...(phone ? { phone: `+${phone}` } : {}),
      },
      items,
    };
    const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim();
    if (ip) payload.ip = ip.slice(0, 45);
    if (s) {
      payload.delivery = {
        fee,
        address: {
          country: 'BR',
          state: s.state, city: s.city, district: s.neighborhood,
          street: s.street, number: String(s.number || 'S/N'),
          ...(s.complement ? { complement: s.complement } : {}),
          zipCode: String(s.zipcode || '').replace(/\D/g, '').replace(/^(\d{5})(\d{3})$/, '$1-$2'),
        },
      };
    }

    const res = await fetch('https://api.masterfypagamentos.com/v1/payment', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const text = await res.text();
    console.log('Masterfy create:', res.status, text.slice(0, 1500));
    let data: any = {};
    try { data = JSON.parse(text); } catch { /* ignore */ }
    if (!res.ok || !data?.data?.copypaste) {
      return json({ error: data.message || `Payment failed (${res.status})`, details: data.details || data.code }, res.status >= 400 ? res.status : 500);
    }
    return json({
      success: true,
      transactionId: data.id,
      status: String(data.status || 'PENDING').toLowerCase(),
      paymentMethod: 'pix',
      pix: { qrCode: data.data.copypaste, expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString() },
    });
  } catch (e) {
    console.error(e);
    return json({ error: e instanceof Error ? e.message : 'Unknown error' }, 500);
  }
});
