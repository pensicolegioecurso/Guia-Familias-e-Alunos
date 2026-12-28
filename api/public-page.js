const PROJECT_ID = 'guia-pensi';
const API_KEY = 'AIzaSyCWKHlnKVsXKFclVA2v-1ez5SaeQjRq_0Q';
const CACHE_CONTROL = 'no-store';
const VERCEL_CACHE_CONTROL = 'public, s-maxage=31536000, stale-while-revalidate=31536000';

function decodeValue(value) {
  if (!value || typeof value !== 'object') return null;
  if (Object.prototype.hasOwnProperty.call(value, 'stringValue')) return value.stringValue;
  if (Object.prototype.hasOwnProperty.call(value, 'integerValue')) return Number(value.integerValue);
  if (Object.prototype.hasOwnProperty.call(value, 'doubleValue')) return value.doubleValue;
  if (Object.prototype.hasOwnProperty.call(value, 'booleanValue')) return value.booleanValue;
  if (Object.prototype.hasOwnProperty.call(value, 'nullValue')) return null;
  if (Object.prototype.hasOwnProperty.call(value, 'timestampValue')) return value.timestampValue;
  if (value.arrayValue) return (value.arrayValue.values || []).map(decodeValue);
  if (value.mapValue) return decodeFields(value.mapValue.fields || {});
  return null;
}

function decodeFields(fields) {
  return Object.keys(fields).reduce((result, key) => {
    result[key] = decodeValue(fields[key]);
    return result;
  }, {});
}

module.exports = async function publicPage(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Método não suportado.' });
  }

  const page = String(req.query.page || '');
  if (!/^[a-z0-9][a-z0-9-]{0,99}$/i.test(page)) {
    return res.status(400).json({ error: 'Identificador de página inválido.' });
  }

  try {
    const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/pages/${encodeURIComponent(page)}?key=${encodeURIComponent(API_KEY)}`;
    const response = await fetch(url);
    if (response.status === 404) {
      res.setHeader('Cache-Control', CACHE_CONTROL);
      res.setHeader('Vercel-CDN-Cache-Control', VERCEL_CACHE_CONTROL);
      return res.status(200).json({ exists: false });
    }
    if (!response.ok) {
      throw new Error('Firestore retornou HTTP ' + response.status);
    }

    const document = await response.json();
    const data = decodeFields(document.fields || {});
    res.setHeader('Cache-Control', CACHE_CONTROL);
    res.setHeader('Vercel-CDN-Cache-Control', VERCEL_CACHE_CONTROL);
    return res.status(200).json({ exists: true, data });
  } catch (error) {
    console.error('Falha ao carregar página pública:', error);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ error: 'Não foi possível carregar a página.' });
  }
};
