import { initializeApp, getApps, cert, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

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

    const { uid, email } = body;
    initFirebaseAdmin();
    const auth = getAuth();
    const db = getFirestore();

    let uidAlvo = uid ? String(uid).trim() : null;

    // Se o front-end não mandar o UID, busca pelo e-mail no Auth
    if (!uidAlvo && email) {
      try {
        const userRecord = await auth.getUserByEmail(String(email).trim().toLowerCase());
        uidAlvo = userRecord.uid;
      } catch (e) {
        if (e.code === 'auth/user-not-found') {
          return res.status(200).json({ sucesso: true, aviso: 'Usuário já não existia no Auth.' });
        }
        throw e;
      }
    }

    if (!uidAlvo) {
      return res.status(400).json({ erro: 'Informe o uid ou email do usuário para excluir.' });
    }

    // 1. Apaga do Firebase Authentication
    try {
      await auth.deleteUser(uidAlvo);
    } catch (e) {
      if (e.code !== 'auth/user-not-found') {
        throw e;
      }
    }

    // 2. Apaga o documento correspondente no Firestore (coleção usuarios)
    await db.collection('usuarios').doc(uidAlvo).delete();

    return res.status(200).json({
      sucesso: true,
      uid: uidAlvo
    });
  } catch (err) {
    console.error('Erro em /api/excluir-usuario:', err);
    return res.status(500).json({
      erro: err?.message || 'Erro interno ao excluir usuário.'
    });
  }
}
