interface GatewayError {
  error?: string;
  code?: string;
  details?: { ticketMax?: number; ticketMin?: number };
}

export async function paymentErrorMessage(error: { message: string; context?: unknown }): Promise<string> {
  if (!(error.context instanceof Response)) {
    return 'Não foi possível conectar ao pagamento. Verifique sua conexão e tente novamente.';
  }
  let body: GatewayError;
  try {
    body = await error.context.clone().json();
  } catch {
    return 'O serviço de pagamento está indisponível. Tente novamente em alguns minutos.';
  }
  const currency = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  if (body.code === 'payment.businessLogic.ticketMax' || body.details?.ticketMax != null) {
    const limit = Number(body.details?.ticketMax);
    return Number.isFinite(limit)
      ? `Não foi possível gerar o Pix: o limite por pagamento da loja na Masterfy é ${currency(limit)}. A loja precisa aumentar esse limite para aceitar este pedido.`
      : 'O pedido ultrapassa o limite de pagamento da loja na Masterfy. A loja precisa aumentar esse limite.';
  }
  if (body.code === 'payment.businessLogic.ticketMin' || body.details?.ticketMin != null) {
    const limit = Number(body.details?.ticketMin);
    return Number.isFinite(limit)
      ? `O valor mínimo para pagamento por Pix é ${currency(limit)}.`
      : 'O pedido está abaixo do valor mínimo permitido pela Masterfy.';
  }
  if (error.context.status === 429) return 'Muitas tentativas de pagamento. Aguarde alguns minutos antes de tentar novamente.';
  if (error.context.status >= 500) return 'O serviço de pagamento está indisponível. Tente novamente em alguns minutos.';
  return body.error || 'Não foi possível gerar o Pix. Confira os dados do pedido e tente novamente.';
}