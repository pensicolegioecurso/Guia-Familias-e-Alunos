const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

// Carrega variáveis do .env local
if (fs.existsSync(path.join(__dirname, '.env'))) {
  const lines = fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (val.length >= 2 &&
      ((val[0] === '"' && val[val.length - 1] === '"') ||
        (val[0] === "'" && val[val.length - 1] === "'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = val;
  }
}

const driveHandler = require('./api/drive');
const publicPageHandler = require('./api/public-page');

const DEFAULT_PORT = 3000;
let port = Number(process.env.PORT || DEFAULT_PORT);
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

const REWRITES = {
  '/': '/index.html',
  '/inicio': '/index.html',
  '/primeiros-passos': '/primeirosPassos.html',
  '/acessos': '/acessos.html',
  '/avaliacoes': '/avaliacoes.html',
  '/calendario': '/calendario.html',
  '/lista-materiais': '/lista-materiais.html',
  '/contatos': '/contatos.html',
  '/convivencia': '/convivencia.html',
  '/materiais': '/materiais.html',
  '/proposta': '/proposta.html',
  '/login': '/login.html'
};

const BLOCKED = /^\/(\.env.*|dev-server\.js|firestore\.rules)$/i;

function wrapRes(res) {
  res.status = function (code) {
    res.statusCode = code;
    return res;
  };
  res.json = function (obj) {
    if (!res.headersSent) res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(obj));
    return res;
  };
  res.send = function (body) {
    res.end(typeof body === 'string' ? body : JSON.stringify(body));
    return res;
  };
  return res;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(url.pathname);

  if (pathname === '/api/drive') {
    req.query = Object.fromEntries(url.searchParams.entries());
    delete require.cache[require.resolve('./api/drive')];
    const freshDriveHandler = require('./api/drive');
    return freshDriveHandler(req, wrapRes(res));
  }

  if (pathname === '/api/public-page') {
    req.query = Object.fromEntries(url.searchParams.entries());
    return publicPageHandler(req, wrapRes(res));
  }

  if (BLOCKED.test(pathname)) {
    res.statusCode = 403;
    return res.end('Forbidden');
  }

  const dynamicPage = pathname.match(/^\/paginas\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/i);
  let rel = dynamicPage ? '/pagina.html' : (REWRITES[pathname] || pathname);
  if (!path.extname(rel) && fs.existsSync(path.join(__dirname, rel + '.html'))) {
    rel = rel + '.html';
  }

  const filePath = path.resolve(__dirname, '.' + rel);
  if (!filePath.startsWith(path.resolve(__dirname))) {
    res.statusCode = 403;
    return res.end('Forbidden');
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.statusCode = 404;
    return res.end('Not Found');
  }

  const ext = path.extname(filePath).toLowerCase();
  res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
  fs.createReadStream(filePath).pipe(res);
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE' && !process.env.PORT && port === DEFAULT_PORT) {
    port += 1;
    console.warn(`Porta ${DEFAULT_PORT} ocupada; tentando a porta ${port}.`);
    server.listen(port, '127.0.0.1');
    return;
  }
  console.error(`Não foi possível iniciar o servidor na porta ${port}: ${error.message}`);
  process.exitCode = 1;
});

server.on('listening', () => {
  console.log(`Guia Pensi rodando em http://localhost:${port}`);
});
server.listen(port, '127.0.0.1');
