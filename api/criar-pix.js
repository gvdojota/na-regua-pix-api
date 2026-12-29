import crypto from 'crypto';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ erro: 'Use POST' });

  const token = process.env.MERCADOPAGO_ACCESS_TOKEN || process.env.MP_ACCESS_TOKEN;
  if (!token) {
    return res.status(500).json({ erro: 'MERCADOPAGO_ACCESS_TOKEN não configurado.' });
  }

  try {
    let body = req.body || {};
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch (_) {
        return res.status(400).json({ erro: 'JSON inválido.' });
      }
    }

    const { valor, descricao, email, referencia, cpf } = body;
    const amount = Number(valor);

    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ erro: 'Valor inválido.' });
    }

    const emailLimpo = String(email || '').trim().toLowerCase();
    const payerEmail = emailLimpo.includes('@') ? emailLimpo : 'cliente@naregua.app';
    const cpfDigitos = String(cpf || '').replace(/\D/g, '');

    const descLimpa = String(descricao || 'Na Regua - Pagamento PIX')
      .replace(/[^\w\sÀ-ÿ.-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 100);

    const refLimpa = String(referencia || `pix-${Date.now()}`)
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 64);

    const payload = {
      transaction_amount: Number(amount.toFixed(2)),
      description: descLimpa || 'Na Regua - Pagamento PIX',
      payment_method_id: 'pix',
      external_reference: refLimpa,
      payer: {
        email: payerEmail,
        ...(cpfDigitos.length === 11
          ? { identification: { type: 'CPF', number: cpfDigitos } }
          : {})
      }
    };

    if (process.env.MERCADOPAGO_WEBHOOK_URL) {
      payload.notification_url = process.env.MERCADOPAGO_WEBHOOK_URL;
    }

    const mpResp = await fetch('https://api.mercadopago.com/v1/payments', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'X-Idempotency-Key': crypto.randomUUID()
      },
      body: JSON.stringify(payload)
    });

    const data = await mpResp.json().catch(() => ({}));
    if (!mpResp.ok) {
      console.error('[criar-pix] Falha Mercado Pago:', mpResp.status, JSON.stringify(data));
      return res.status(mpResp.status).json({
        erro: data.message || data.cause?.[0]?.description || 'Erro no Mercado Pago',
        detalhes: data
      });
    }

    const tx = data.point_of_interaction?.transaction_data || {};

    return res.status(200).json({
      id: data.id,
      status: data.status,
      qr_code: tx.qr_code || '',
      qr_code_base64: tx.qr_code_base64 || '',
      ticket_url: tx.ticket_url || ''
    });
  } catch (err) {
    console.error('[criar-pix] Exceção:', err);
    return res.status(500).json({ erro: 'Falha ao gerar PIX', detalhes: String(err) });
  }
}
