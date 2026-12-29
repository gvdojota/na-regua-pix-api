import { initializeApp, getApps, cert, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

function initFirebaseAdmin() {
  if (getApps().length > 0) {
    return getApps()[0];
  }

  const rawServiceAccount =
    process.env.FIREBASE_SERVICE_ACCOUNT_KEY ||
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON;

  if (rawServiceAccount) {
    const parsed = JSON.parse(rawServiceAccount);
    if (parsed.private_key && typeof parsed.private_key === 'string') {
      parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
    }
    return initializeApp({
      credential: cert(parsed)
    });
  }

  return initializeApp({
    credential: applicationDefault()
  });
}

function aplicarCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Max-Age', '86400');
}

export default async function handler(req, res) {
  aplicarCors(res);

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ erro: 'Método não permitido.' });
  }

  try {
    let body = req.body || {};
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch (_) {
        return res.status(400).json({ erro: 'JSON inválido no corpo da requisição.' });
      }
    }

    const { email, senha, nome, barbeiroId, cpf } = body;
    const emailLimpo = String(email || '').trim().toLowerCase();
    const senhaLimpa = String(senha || '');
    const nomeLimpo = String(nome || '').trim();
    const barbeiroIdLimpo = barbeiroId
      ? String(barbeiroId).trim().toLowerCase()
      : null;
    const cpfLimpo = cpf ? String(cpf).replace(/\D/g, '') : null;

    if (!emailLimpo || senhaLimpa.length < 6) {
      return res.status(400).json({
        erro: 'Informe um e-mail válido e uma senha com pelo menos 6 caracteres.'
      });
    }

    initFirebaseAdmin();

    const userRecord = await getAuth().createUser({
      email: emailLimpo,
      password: senhaLimpa,
      displayName: nomeLimpo || emailLimpo
    });

    const db = getFirestore();
    await db
      .collection('usuarios')
      .doc(userRecord.uid)
      .set(
        {
          uid: userRecord.uid,
          email: emailLimpo,
          nome: nomeLimpo || emailLimpo,
          perfil: 'barbeiro',
          barbeiroId: barbeiroIdLimpo,
          cpf: cpfLimpo,
          criadoEm: FieldValue.serverTimestamp()
        },
        { merge: true }
      );

    return res.status(201).json({
      uid: userRecord.uid,
      email: userRecord.email,
      barbeiroId: barbeiroIdLimpo
    });
  } catch (err) {
    const codigo = err?.code || '';
    if (codigo === 'auth/email-already-exists') {
      return res.status(409).json({
        erro: 'Este e-mail já está cadastrado no Firebase Auth.'
      });
    }
    if (codigo === 'auth/invalid-email') {
      return res.status(400).json({
        erro: 'E-mail em formato inválido.'
      });
    }
    console.error('Erro em /api/criar-usuario:', err);
    return res.status(500).json({
      erro: err?.message || 'Erro interno ao criar usuário no Firebase.'
    });
  }
}
