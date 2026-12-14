import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

function normalize(s: string) {
  const u = s.toUpperCase();
  if (u === 'PAID') return 'paid';
  if (u === 'PENDING' || u === 'PROCESSING') return 'pending';
  if (u === 'REFUSED') return 'failed';
  if (u === 'REFUNDED' || u === 'MED' || u === 'CHARGEDBACK') return 'refunded';
  return u.toLowerCase();
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const body = await req.json().catch(() => ({}));
    // Masterfy webhook (payment.created / payment.paid ...) — acknowledge only
    if (!body.transactionId) {
      console.log('Masterfy webhook:', req.headers.get('x-webhook-event'), body?.id, body?.status);
      return json({ received: true });
    }
    const id = String(body.transactionId);
    if (!/^[a-z0-9]{10,40}$/i.test(id)) return json({ error: 'Invalid id' }, 400);
    const apiKey = Deno.env.get('MASTERFY_API_KEY');
    if (!apiKey) return json({ error: 'Payment gateway not configured' }, 500);

    const res = await fetch(`https://api.masterfypagamentos.com/v1/payment/${id}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (res.status === 429) return json({ success: true, transactionId: id, status: 'pending' });
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) return json({ error: data.message || 'Status check failed' }, res.status || 500);
    const raw = String(data.status ?? '');
    return json({ success: true, transactionId: id, status: normalize(raw), rawStatus: raw });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'Unknown error' }, 500);
  }
});
