const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const { google } = require('googleapis');

const PROJECT_ID = 'guia-pensi';
const DRIVE_ADMIN_EMAIL = 'conecta@pensi.com.br';
const DEFAULT_EDITORS = [
  'conecta@pensi.com.br',
];

const LIMITE_MB = 15;
const EXTENSOES = [
  'jpg', 'jpeg', 'png', 'gif', 'webp', 'pdf',
  'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx',
  'txt', 'csv', 'zip', 'mp4', 'mp3'
];
const MIME_POR_EXT = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  pdf: 'application/pdf'
};

let certCache = { certs: null, expiresAt: 0 };

function parseJsonEnv(raw) {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch (e1) {
    try {
      const decoded = Buffer.from(trimmed, 'base64').toString('utf8');
      return JSON.parse(decoded);
    } catch (e2) {
      throw new Error('Variável JSON de credencial inválida.');
    }
  }
}

function getAllowedEditors() {
  const envList = String(process.env.EDITOR_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return envList.length ? envList : DEFAULT_EDITORS;
}

async function getFirestoreEditors(idToken) {
  const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/config/editors`;
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${idToken}` }
  });
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error('Não foi possível verificar a lista de editores no Firestore.');
  }

  const document = await response.json();
  const values = document.fields &&
    document.fields.emails &&
    document.fields.emails.arrayValue &&
    document.fields.emails.arrayValue.values;
  return Array.isArray(values)
    ? values.map((value) => String(value.stringValue || '').trim().toLowerCase()).filter(Boolean)
    : [];
}

async function fetchFirebaseCerts() {
  if (certCache.certs && Date.now() < certCache.expiresAt) {
    return certCache.certs;
  }
  const res = await fetch('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com');
  if (!res.ok) throw new Error('Falha ao buscar certificados do Firebase.');
  const cc = res.headers.get('cache-control') || '';
  const m = cc.match(/max-age=(\d+)/);
  const maxAge = m ? Number(m[1]) * 1000 : 3600000;
  certCache = {
    certs: await res.json(),
    expiresAt: Date.now() + maxAge
  };
  return certCache.certs;
}

function base64UrlToBuf(str) {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  return Buffer.from(str.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64');
}

async function verifyFirebaseIdToken(idToken) {
  if (!idToken) throw new Error('Token de autenticação ausente.');

  const fbCreds = parseJsonEnv(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
  if (fbCreds) {
    const admin = require('firebase-admin');
    if (!admin.apps.length) {
      admin.initializeApp({ credential: admin.credential.cert(fbCreds) });
    }
    return admin.auth().verifyIdToken(idToken);
  }

  const parts = String(idToken).split('.');
  if (parts.length !== 3) throw new Error('Token JWT inválido.');

  const header = JSON.parse(base64UrlToBuf(parts[0]).toString('utf8'));
  const payload = JSON.parse(base64UrlToBuf(parts[1]).toString('utf8'));
  const signature = base64UrlToBuf(parts[2]);

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Cabeçalho JWT inválido.');
  }

  const certs = await fetchFirebaseCerts();
  const cert = certs[header.kid];
  if (!cert) throw new Error('Chave do token Firebase desconhecida.');

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(parts[0] + '.' + parts[1]);
  verifier.end();
  if (!verifier.verify(cert, signature)) {
    throw new Error('Assinatura do token inválida.');
  }

  const now = Math.floor(Date.now() / 1000);
  if (payload.exp <= now || payload.iat > now + 300) {
    throw new Error('Sessão expirada. Faça login novamente.');
  }
  if (payload.aud !== PROJECT_ID || payload.iss !== `https://securetoken.google.com/${PROJECT_ID}`) {
    throw new Error('Token não pertence ao projeto Guia Pensi.');
  }
  if (!payload.sub) {
    throw new Error('Usuário inválido no token.');
  }

  return payload;
}

async function requireEditor(req) {
  const authHeader = req.headers.authorization || '';
  const m = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!m) {
    const err = new Error('Login obrigatório para esta ação.');
    err.status = 401;
    throw err;
  }

  const decoded = await verifyFirebaseIdToken(m[1]);
  const email = String(decoded.email || '').trim().toLowerCase();
  const firestoreEditors = await getFirestoreEditors(m[1]);
  const allowedEditors = firestoreEditors || getAllowedEditors();
  if (!email || !allowedEditors.includes(email)) {
    const err = new Error('Você não tem autorização para esta ação.');
    err.status = 403;
    throw err;
  }
  return decoded;
}

async function requireDriveAdmin(req) {
  const decoded = await requireEditor(req);
  if (String(decoded.email || '').trim().toLowerCase() !== DRIVE_ADMIN_EMAIL) {
    const err = new Error('A conexão do Google Drive só pode ser administrada por conecta@pensi.com.br.');
    err.status = 403;
    throw err;
  }
  return decoded;
}

function getOAuthClientConfig() {
  const clientId = String(process.env.GOOGLE_CLIENT_ID || '').trim();
  const clientSecret = String(process.env.GOOGLE_CLIENT_SECRET || '').trim();
  return { clientId, clientSecret };
}

function signOAuthState(payload, secret) {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(data).digest('base64url');
  return data + '.' + sig;
}

function verifyOAuthState(state, secret) {
  const parts = String(state || '').split('.');
  if (parts.length !== 2) throw new Error('State OAuth inválido.');
  const expected = crypto.createHmac('sha256', secret).update(parts[0]).digest('base64url');
  if (!crypto.timingSafeEqual(Buffer.from(parts[1]), Buffer.from(expected))) {
    throw new Error('Assinatura de state OAuth inválida.');
  }
  const payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
  if (!payload.exp || Date.now() > payload.exp) {
    throw new Error('Sessão de autorização expirada. Tente novamente.');
  }
  return payload;
}

function saveLocalEnvVars(vars) {
  if (process.env.VERCEL) return false;
  try {
    const envPath = path.join(__dirname, '..', '.env');
    let lines = fs.existsSync(envPath)
      ? fs.readFileSync(envPath, 'utf8').split(/\r?\n/).filter(Boolean)
      : [];
    const keys = Object.keys(vars);
    lines = lines.filter((l) => {
      const k = l.split('=')[0].trim();
      return k && !keys.includes(k);
    });
    for (const k of keys) {
      process.env[k] = vars[k];
      lines.push(`${k}=${vars[k]}`);
    }
    fs.writeFileSync(envPath, lines.join('\n') + '\n', 'utf8');
    return true;
  } catch (e) {
    return false;
  }
}

function escHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getDriveClients() {
  const folderId = String(process.env.GOOGLE_DRIVE_FOLDER_ID || '1XeYQp23IMB0mdRgdT8i4jmY8SyaHbhnQ').trim();
  if (!folderId) {
    throw new Error('GOOGLE_DRIVE_FOLDER_ID não configurado na Vercel.');
  }

  const { clientId, clientSecret } = getOAuthClientConfig();
  const refreshToken = String(process.env.GOOGLE_REFRESH_TOKEN || '').trim();
  const saJson = parseJsonEnv(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
  const impersonateEmail = String(process.env.GOOGLE_IMPERSONATE_EMAIL || '').trim() || undefined;
  let authClient;

  if (clientId && clientSecret && refreshToken) {
    const oauth2 = new google.auth.OAuth2(clientId, clientSecret);
    oauth2.setCredentials({ refresh_token: refreshToken });
    authClient = oauth2;
  } else if (saJson && saJson.client_email && saJson.private_key) {
    authClient = new google.auth.JWT({
      email: saJson.client_email,
      key: String(saJson.private_key).replace(/\\n/g, '\n'),
      scopes: ['https://www.googleapis.com/auth/drive'],
      subject: impersonateEmail
    });
  } else if (process.env.GOOGLE_CLIENT_EMAIL && process.env.GOOGLE_PRIVATE_KEY) {
    authClient = new google.auth.JWT({
      email: process.env.GOOGLE_CLIENT_EMAIL,
      key: String(process.env.GOOGLE_PRIVATE_KEY).replace(/\\n/g, '\n'),
      scopes: ['https://www.googleapis.com/auth/drive'],
      subject: impersonateEmail
    });
  } else {
    throw new Error('Credenciais do Google Drive (OAuth2 ou Service Account) não configuradas.');
  }

  const drive = google.drive({ version: 'v3', auth: authClient });
  return { drive, authClient, folderId };
}

function sanitizeFileMeta(name, mime) {
  const cleanName = String(name || 'arquivo')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .slice(0, 120);
  const ext = (cleanName.split('.').pop() || '').toLowerCase();
  if (!EXTENSOES.includes(ext)) {
    const err = new Error('Tipo de arquivo não permitido: .' + ext);
    err.status = 400;
    throw err;
  }
  const finalMime = MIME_POR_EXT[ext] || mime || 'application/octet-stream';
  return { cleanName, ext, finalMime };
}

function descrever(file, aviso) {
  const id = file.id;
  const mime = file.mimeType || 'application/octet-stream';
  return {
    id,
    nome: file.name,
    mime,
    imagem: /^image\//.test(mime),
    urlImagem: '/api/drive?action=img&id=' + encodeURIComponent(id),
    urlArquivo: 'https://drive.google.com/file/d/' + id + '/view',
    aviso: aviso || ''
  };
}

async function grantPublicView(drive, fileId) {
  try {
    await drive.permissions.create({
      fileId,
      supportsAllDrives: true,
      requestBody: { role: 'reader', type: 'anyone' }
    });
    return '';
  } catch (e1) {
    return 'Atenção: não foi possível liberar o arquivo publicamente no Drive automaticamente. Confira as permissões da pasta.';
  }
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  try {
    const action = String((req.query && req.query.action) || '').trim();

    if (req.method === 'GET' && req.query && req.query.code && req.query.state) {
      const { clientId, clientSecret } = getOAuthClientConfig();
      if (!clientId || !clientSecret) {
        res.statusCode = 500;
        return res.end('GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET não configurados.');
      }
      const st = verifyOAuthState(req.query.state, clientSecret);
      const oauth2 = new google.auth.OAuth2(clientId, clientSecret, st.redirectUri);
      const { tokens } = await oauth2.getToken(String(req.query.code));
      if (!tokens.refresh_token) {
        res.statusCode = 400;
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.end('<h2>O Google não enviou o refresh_token.</h2><p>Acesse <a href="https://myaccount.google.com/permissions">myaccount.google.com/permissions</a>, remova o app Guia Pensi e autorize novamente.</p><p><a href="/login.html">Voltar ao login</a></p>');
      }

      oauth2.setCredentials(tokens);
      const drive = google.drive({ version: 'v3', auth: oauth2 });
      const folderId = String(process.env.GOOGLE_DRIVE_FOLDER_ID || '1XeYQp23IMB0mdRgdT8i4jmY8SyaHbhnQ').trim();
      const created = await drive.files.create({
        supportsAllDrives: true,
        requestBody: { name: '_teste-oauth.txt', parents: [folderId] },
        media: { mimeType: 'text/plain', body: Readable.from(Buffer.from('ok')) },
        fields: 'id'
      });
      await drive.files.delete({ fileId: created.data.id, supportsAllDrives: true });

      const savedLocally = saveLocalEnvVars({
        GOOGLE_CLIENT_ID: clientId,
        GOOGLE_CLIENT_SECRET: clientSecret,
        GOOGLE_REFRESH_TOKEN: tokens.refresh_token
      });

      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end(
        '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Google Drive Conectado</title>' +
        '<style>body{font:16px/1.5 Arial,sans-serif;max-width:720px;margin:40px auto;padding:0 20px;background:#fbfaf7;color:#222}' +
        '.box{background:#fff;border:1px solid #ddd;border-radius:14px;padding:28px}' +
        'pre{background:#f4f4f4;padding:12px;border-radius:8px;overflow:auto;font-size:12px;word-break:break-all}' +
        '.btn{display:inline-block;padding:12px 20px;background:#ffcf00;color:#222;font-weight:700;border-radius:8px;text-decoration:none;margin-top:16px}</style></head><body>' +
        '<div class="box"><h1>Google Drive conectado e testado!</h1>' +
        '<p>O upload de teste na pasta do Drive funcionou perfeitamente.</p>' +
        (savedLocally ? '<p><b>Local:</b> As credenciais já foram salvas no <code>.env</code> e ativadas automaticamente.</p>' : '') +
        '<p><b>Para a Vercel</b> (em <i>Project Settings → Environment Variables</i>), garanta estas 3 variáveis:</p>' +
        '<pre>GOOGLE_CLIENT_ID=' + escHtml(clientId) + '\nGOOGLE_CLIENT_SECRET=' + escHtml(clientSecret) + '\nGOOGLE_REFRESH_TOKEN=' + escHtml(tokens.refresh_token) + '</pre>' +
        '<a class="btn" href="/login.html">Voltar ao Painel do Editor</a></div></body></html>'
      );
    }

    if (req.method === 'GET' && action === 'status') {
      await requireEditor(req);
      const { clientId, clientSecret } = getOAuthClientConfig();
      const refreshToken = String(process.env.GOOGLE_REFRESH_TOKEN || '').trim();
      const folderId = String(process.env.GOOGLE_DRIVE_FOLDER_ID || '1XeYQp23IMB0mdRgdT8i4jmY8SyaHbhnQ').trim();
      return res.status(200).json({
        oauthConfigured: !!(clientId && clientSecret),
        hasRefreshToken: !!(clientId && clientSecret && refreshToken),
        folderId
      });
    }

    if (req.method === 'GET' && action === 'oauthStart') {
      await requireDriveAdmin(req);
      const { clientId, clientSecret } = getOAuthClientConfig();
      if (!clientId || !clientSecret) {
        return res.status(400).json({ error: 'GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET não encontrados.' });
      }
      const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
      const fallbackOrigin = `${proto}://${req.headers.host || 'localhost:3000'}`;
      const redirectUri = String((req.query && req.query.redirectUri) || `${fallbackOrigin}/api/drive`).trim();
      const state = signOAuthState({ redirectUri, exp: Date.now() + 10 * 60 * 1000 }, clientSecret);
      const oauth2 = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
      const authUrl = oauth2.generateAuthUrl({
        access_type: 'offline',
        prompt: 'consent',
        scope: ['https://www.googleapis.com/auth/drive'],
        state
      });
      return res.status(200).json({ authUrl, redirectUri });
    }

    if (req.method === 'GET' && action === 'list') {
      await requireEditor(req);
      const { drive, folderId } = getDriveClients();
      const resp = await drive.files.list({
        q: `'${folderId}' in parents and trashed = false`,
        fields: 'files(id, name, mimeType, createdTime)',
        orderBy: 'createdTime desc',
        pageSize: 100,
        supportsAllDrives: true,
        includeItemsFromAllDrives: true
      });
      const files = (resp.data.files || [])
        .filter((f) => !/\.json$/i.test(f.name || ''))
        .slice(0, 80)
        .map((f) => descrever(f, ''));
      return res.status(200).json(files);
    }

    if (req.method === 'GET' && action === 'img') {
      const fileId = String((req.query && req.query.id) || '').trim();
      if (!/^[\w-]+$/.test(fileId) || fileId.startsWith('novo-')) {
        return res.status(400).json({ error: 'ID inválido.' });
      }
      const { drive, folderId } = getDriveClients();
      const metaResp = await drive.files.get({
        fileId,
        fields: 'id, name, mimeType, size, parents, trashed',
        supportsAllDrives: true
      });
      const meta = metaResp.data;
      if (meta.trashed) {
        return res.status(404).json({ error: 'Arquivo na lixeira.' });
      }
      if (!Array.isArray(meta.parents) || !meta.parents.includes(folderId)) {
        return res.status(403).json({ error: 'Arquivo fora da pasta do Guia Pensi.' });
      }
      const size = Number(meta.size || 0);
      if (size > 4000000) {
        res.statusCode = 302;
        res.setHeader('Location', 'https://lh3.googleusercontent.com/d/' + encodeURIComponent(fileId));
        return res.end();
      }
      const mediaResp = await drive.files.get(
        { fileId, alt: 'media', supportsAllDrives: true },
        { responseType: 'arraybuffer' }
      );
      const buf = Buffer.from(mediaResp.data);
      res.statusCode = 200;
      res.setHeader('Content-Type', meta.mimeType || 'application/octet-stream');
      res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=86400');
      res.setHeader('Content-Length', String(buf.length));
      return res.end(buf);
    }

    if (req.method === 'GET' && action === 'file') {
      const fileId = String((req.query && req.query.id) || '').trim();
      if (!/^[\w-]+$/.test(fileId) || fileId.startsWith('novo-')) {
        return res.status(400).json({ error: 'Arquivo não enviado ou ID inválido.' });
      }
      const { drive, folderId } = getDriveClients();
      const metaResp = await drive.files.get({
        fileId,
        fields: 'id, name, mimeType, size, parents, trashed',
        supportsAllDrives: true
      });
      const meta = metaResp.data;
      if (meta.trashed) {
        return res.status(404).json({ error: 'Arquivo na lixeira.' });
      }
      if (!Array.isArray(meta.parents) || !meta.parents.includes(folderId)) {
        return res.status(403).json({ error: 'Arquivo fora da pasta do Guia Pensi.' });
      }

      const size = Number(meta.size || 0);
      if (size > 3000000) {
        return res.status(200).json({
          mode: 'url',
          mime: meta.mimeType || 'application/pdf',
          previewUrl: 'https://drive.google.com/file/d/' + fileId + '/preview',
          viewUrl: 'https://drive.google.com/file/d/' + fileId + '/view'
        });
      }

      const mediaResp = await drive.files.get(
        { fileId, alt: 'media', supportsAllDrives: true },
        { responseType: 'arraybuffer' }
      );
      const base64 = Buffer.from(mediaResp.data).toString('base64');
      return res.status(200).json({
        mode: 'proxy',
        mime: meta.mimeType || 'application/octet-stream',
        base64
      });
    }

    if (req.method === 'POST') {
      await requireEditor(req);
      const body = await readJsonBody(req);
      const postAction = String(body.action || action || '').trim();
      const { drive, authClient, folderId } = getDriveClients();

      if (postAction === 'upload') {
        const { cleanName, finalMime } = sanitizeFileMeta(body.name, body.mime);
        const buf = Buffer.from(String(body.base64 || ''), 'base64');
        if (!buf.length) {
          return res.status(400).json({ error: 'Arquivo vazio.' });
        }
        if (buf.length > LIMITE_MB * 1024 * 1024) {
          return res.status(400).json({ error: 'O arquivo passa de ' + LIMITE_MB + ' MB.' });
        }

        const created = await drive.files.create({
          supportsAllDrives: true,
          requestBody: {
            name: cleanName,
            parents: [folderId]
          },
          media: {
            mimeType: finalMime,
            body: Readable.from(buf)
          },
          fields: 'id, name, mimeType'
        });

        const aviso = await grantPublicView(drive, created.data.id);
        return res.status(200).json(descrever(created.data, aviso));
      }

      if (postAction === 'startUpload') {
        const { cleanName, finalMime } = sanitizeFileMeta(body.name, body.mime);
        const size = Number(body.size || 0);
        if (!size || size > LIMITE_MB * 1024 * 1024) {
          return res.status(400).json({ error: 'Tamanho de arquivo inválido ou maior que ' + LIMITE_MB + ' MB.' });
        }

        const tokenRes = await authClient.getAccessToken();
        const accessToken = typeof tokenRes === 'string' ? tokenRes : tokenRes && tokenRes.token;
        if (!accessToken) {
          throw new Error('Não foi possível obter token do Google Drive.');
        }

        const headers = {
          'Authorization': 'Bearer ' + accessToken,
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Type': finalMime,
          'X-Upload-Content-Length': String(size)
        };
        if (req.headers.origin) {
          headers['Origin'] = req.headers.origin;
        }

        const initRes = await fetch(
          'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true',
          {
            method: 'POST',
            headers,
            body: JSON.stringify({
              name: cleanName,
              parents: [folderId]
            })
          }
        );

        if (!initRes.ok) {
          const errTxt = await initRes.text();
          throw new Error('Erro ao iniciar upload no Drive: ' + errTxt);
        }

        const uploadUrl = initRes.headers.get('location');
        if (!uploadUrl) {
          throw new Error('Google Drive não retornou URL de upload.');
        }
        return res.status(200).json({ uploadUrl, mime: finalMime });
      }

      if (postAction === 'finalizeUpload') {
        const fileId = String(body.fileId || '').trim();
        if (!/^[\w-]+$/.test(fileId)) {
          return res.status(400).json({ error: 'ID de arquivo inválido.' });
        }
        const metaResp = await drive.files.get({
          fileId,
          fields: 'id, name, mimeType, parents',
          supportsAllDrives: true
        });
        const meta = metaResp.data;
        if (!Array.isArray(meta.parents) || !meta.parents.includes(folderId)) {
          return res.status(403).json({ error: 'Arquivo não pertence à pasta configurada.' });
        }
        const aviso = await grantPublicView(drive, fileId);
        return res.status(200).json(descrever(meta, aviso));
      }

      return res.status(400).json({ error: 'Ação POST desconhecida.' });
    }

    return res.status(405).json({ error: 'Método ou ação não suportada.' });
  } catch (err) {
    const status = err.status || 500;
    return res.status(status).json({ error: err.message || 'Erro interno no servidor.' });
  }
};
