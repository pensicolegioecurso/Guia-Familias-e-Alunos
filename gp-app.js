(function () {
  'use strict';

  var CFG = window.GP_CONFIG || {};
  var PAGINAS_DADOS = ['calendario', 'lista-materiais', 'materiais'];
  var MAX_VERSOES = CFG.maxVersoes || 25;
  var LIMITE_MB = CFG.limiteMB || 15;
  var EXTENSOES = CFG.extensoes || [];

  var readyCallbacks = [];
  var isReady = false;
  var authUser = null;
  var userAuthorized = false;
  var verifiedAuthUid = null;
  var authStateVersion = 0;
  var db = null;
  var auth = null;
  var initPromise = null;
  var DRIVE_ADMIN_EMAIL = 'conecta@pensi.com.br';
  var EDITORS_DOC = 'config/editors';
  var EDITOR_SESSION_KEY = 'gp-editor-session';

  function hasEditorSession() {
    try {
      var apiKey = CFG.firebase && CFG.firebase.apiKey;
      return window.localStorage.getItem(EDITOR_SESSION_KEY) === '1' ||
        !!(apiKey && window.localStorage.getItem('firebase:authUser:' + apiKey + ':[DEFAULT]'));
    } catch (e) {
      return false;
    }
  }

  function setEditorSession(active) {
    try {
      if (active) window.localStorage.setItem(EDITOR_SESSION_KEY, '1');
      else window.localStorage.removeItem(EDITOR_SESSION_KEY);
    } catch (e) {
      console.warn('Não foi possível salvar o estado da sessão do editor no navegador:', e);
    }
  }

  function montarResultadoGuia(results, pagina) {
    var d = results.data || {};
    var dados = null;
    var html = null;
    var pageTitle = '';
    if (results.exists) {
      if (d.html) html = d.html;
      pageTitle = String(d.title || '');
      if (PAGINAS_DADOS.indexOf(pagina) !== -1) {
        dados = d.dados || (d._tipo === 'dados' ? d : null);
      }
    }
    return {
      autorizado: userAuthorized,
      html: html,
      titulo: pageTitle,
      naoEncontrada: String(pagina || '').indexOf('custom-') === 0 && !results.exists,
      dados: dados,
      paginasSite: results.paginasSite,
      extensoes: userAuthorized ? EXTENSOES : [],
      limiteMB: LIMITE_MB
    };
  }

  function getStaticEditors() {
    return (CFG.editorEmails || []).map(function (email) {
      return String(email).trim().toLowerCase();
    }).filter(Boolean);
  }

  function loadDynamicPages() {
    return db.collection('pages').where('dynamicPage', '==', true).get().then(function (snap) {
      return snap.docs.map(function (doc) {
        var data = doc.data() || {};
        return {
          id: doc.id,
          title: String(data.title || data.slug || doc.id),
          path: '/paginas/' + encodeURIComponent(String(data.slug || ''))
        };
      }).filter(function (page) {
        return page.path !== '/paginas/';
      }).sort(function (a, b) {
        return a.title.localeCompare(b.title, 'pt-BR');
      });
    });
  }

  function loadPageCatalog() {
    return loadDynamicPages().then(function (dynamicPages) {
      return (CFG.pages || []).concat(dynamicPages);
    });
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var existing = document.querySelector('script[src="' + src + '"]');
      if (existing) {
        if (existing.dataset.loaded === '1') return resolve();
        existing.addEventListener('load', resolve);
        existing.addEventListener('error', function () { reject(new Error('Falha ao carregar ' + src)); });
        return;
      }
      var s = document.createElement('script');
      s.src = src;
      s.async = false;
      s.onload = function () { s.dataset.loaded = '1'; resolve(); };
      s.onerror = function () { reject(new Error('Falha ao carregar ' + src)); };
      document.head.appendChild(s);
    });
  }

  function ensureFirebaseSdk() {
    if (window.firebase && window.firebase.auth && window.firebase.firestore) {
      return Promise.resolve();
    }
    var base = 'https://www.gstatic.com/firebasejs/10.14.1/';
    return loadScript(base + 'firebase-app-compat.js')
      .then(function () { return loadScript(base + 'firebase-auth-compat.js'); })
      .then(function () { return loadScript(base + 'firebase-firestore-compat.js'); });
  }

  function checkEmailAllowed(email) {
    if (!email) return Promise.resolve(false);
    var norm = String(email).trim().toLowerCase();
    if (!db) return Promise.resolve(false);
    var ref = db.doc(EDITORS_DOC);
    return ref.get().then(function (snap) {
      if (!snap.exists) {
        if (norm !== DRIVE_ADMIN_EMAIL) return false;
        var initialEditors = getStaticEditors();
        if (initialEditors.indexOf(DRIVE_ADMIN_EMAIL) === -1) {
          initialEditors.push(DRIVE_ADMIN_EMAIL);
        }
        return ref.set({ emails: initialEditors }).then(function () {
          return true;
        });
      }
      var data = snap.data() || {};
      var arr = Array.isArray(data.emails) ? data.emails : [];
      if (norm === DRIVE_ADMIN_EMAIL && !arr.some(function (item) {
        return String(item).trim().toLowerCase() === DRIVE_ADMIN_EMAIL;
      })) {
        return ref.update({
          emails: firebase.firestore.FieldValue.arrayUnion(DRIVE_ADMIN_EMAIL)
        }).then(function () {
          return true;
        });
      }
      return arr.some(function (e) { return String(e).trim().toLowerCase() === norm; });
    });
  }

  function initFirebase() {
    if (initPromise) return initPromise;
    initPromise = ensureFirebaseSdk().then(function () {
      if (!firebase.apps.length) {
        firebase.initializeApp(CFG.firebase);
      }
      auth = firebase.auth();
      db = firebase.firestore();
      return new Promise(function (resolve) {
        var resolved = false;
        auth.onAuthStateChanged(function (user) {
          var version = ++authStateVersion;
          authUser = user || null;
          checkEmailAllowed(user ? user.email : '').then(function (ok) {
            if (version !== authStateVersion) return;
            userAuthorized = !!(user && ok);
            verifiedAuthUid = userAuthorized ? user.uid : null;
            setEditorSession(userAuthorized);
            if (!resolved) {
              resolved = true;
              resolve({ user: authUser, authorized: userAuthorized });
            }
            document.dispatchEvent(new CustomEvent('gp:auth', {
              detail: { user: authUser, authorized: userAuthorized }
            }));
          }).catch(function (error) {
            if (version !== authStateVersion) return;
            console.error('Não foi possível verificar a lista de editores no Firestore:', error);
            userAuthorized = !!(user && user.uid === verifiedAuthUid && userAuthorized);
            if (!resolved) {
              resolved = true;
              resolve({ user: authUser, authorized: userAuthorized });
            }
            document.dispatchEvent(new CustomEvent('gp:auth', {
              detail: { user: authUser, authorized: userAuthorized, verificationError: error }
            }));
          });
        });
      });
    });
    return initPromise;
  }

  /* ===================== LINKS NA MESMA GUIA ===================== */

  function mapLegacyHref(rawHref) {
    if (!rawHref) return rawHref;
    var trimmed = String(rawHref).trim();
    if (!trimmed || trimmed.charAt(0) === '#' || /^(mailto:|tel:|javascript:)/i.test(trimmed)) {
      return trimmed;
    }
    try {
      var u = new URL(trimmed, window.location.origin);
      if (u.hostname === 'sites.google.com' && /^\/pensi\.com\.br\/(guia-pensi|guiapensiteste)(\/.*)?$/i.test(u.pathname)) {
        var sub = decodeURIComponent(u.pathname.replace(/^\/pensi\.com\.br\/(guia-pensi|guiapensiteste)/i, '')) || '/';
        sub = sub.replace(/\/+$/, '').toLowerCase() || '/';
        var mapped = (CFG.legacyRoutes && CFG.legacyRoutes[sub]) || '/index.html';
        return mapped + (u.search || '') + (u.hash || '');
      }
    } catch (e) {}
    return trimmed;
  }

  function normalizeLinks(scope) {
    var root = scope || document;
    var links = root.querySelectorAll ? root.querySelectorAll('a[href]') : [];
    for (var i = 0; i < links.length; i++) {
      var a = links[i];
      var orig = a.getAttribute('href');
      var mapped = mapLegacyHref(orig);
      if (mapped === orig && document.body.getAttribute('data-gp-dynamic') === '1' &&
        orig && orig.charAt(0) !== '#' && orig.charAt(0) !== '/' &&
        !/^(mailto:|tel:|javascript:|https?:)/i.test(orig)) {
        var relativeUrl = new URL(orig, window.location.origin + '/');
        mapped = relativeUrl.pathname + relativeUrl.search + relativeUrl.hash;
      }
      if (mapped !== orig) {
        a.setAttribute('href', mapped);
      }
      if (!a.hasAttribute('download')) {
        var external = false;
        try {
          var absolute = new URL(orig || a.getAttribute('href'), window.location.href);
          external = /^https?:$/i.test(absolute.protocol) && absolute.origin !== window.location.origin;
        } catch (e) {}
        a.setAttribute('target', external ? '_blank' : '_self');
        if (external) {
          a.setAttribute('rel', 'noopener noreferrer');
        } else {
          a.removeAttribute('rel');
        }
      }
    }
    var imgs = root.querySelectorAll ? root.querySelectorAll('img[src]') : [];
    for (var j = 0; j < imgs.length; j++) {
      var im = imgs[j];
      var src = im.getAttribute('src') || '';
      var m = src.match(/^https?:\/\/lh3\.googleusercontent\.com\/d\/([\w-]+)/i);
      if (m) {
        im.setAttribute('src', '/api/drive?action=img&id=' + encodeURIComponent(m[1]));
      }
    }
  }

  function installSameTabGuard() {
    document.addEventListener('click', function (ev) {
      if (document.body && document.body.classList.contains('gpe-on')) return;
      var t = ev.target;
      var a = t && t.closest ? t.closest('a[href]') : null;
      if (!a || a.hasAttribute('download')) return;
      var orig = a.getAttribute('href');
      var mapped = mapLegacyHref(orig);
      if (mapped !== orig) {
        a.setAttribute('href', mapped);
      }
      if (a.getAttribute('target') !== '_blank') {
        a.setAttribute('target', '_self');
      }
    }, true);
  }

  /* ===================== API EQUIVALENTE AO APPS SCRIPT ===================== */

  function exigirEditor() {
    if (!authUser || !userAuthorized) {
      throw new Error('Você precisa estar conectado com um e-mail autorizado.');
    }
  }

  function formatarDataBR(d) {
    function z(n) { return (n < 10 ? '0' : '') + n; }
    return z(d.getDate()) + '/' + z(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' +
      z(d.getHours()) + ':' + z(d.getMinutes()) + ':' + z(d.getSeconds());
  }

  function tentarParseJson(texto) {
    var t = String(texto == null ? '' : texto).trim();
    if (!t || t.charAt(0) === '<') {
      return { ok: false, valor: null, erro: 'O conteúdo enviado é HTML, não JSON.' };
    }
    try {
      return { ok: true, valor: JSON.parse(t), erro: '' };
    } catch (e) {
      return { ok: false, valor: null, erro: 'JSON inválido: ' + (e && e.message ? e.message : e) };
    }
  }

  function authHeaders() {
    if (!authUser) return Promise.reject(new Error('Usuário não autenticado.'));
    return authUser.getIdToken().then(function (token) {
      return {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + token
      };
    });
  }

  function base64ToUint8Array(base64) {
    var bin = atob(base64);
    var len = bin.length;
    var bytes = new Uint8Array(len);
    for (var i = 0; i < len; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }

  var API = {
    ready: function () {
      return initFirebase();
    },

    getUser: function () {
      return authUser;
    },

    isAuthorized: function () {
      return userAuthorized;
    },

    isDriveAdmin: function () {
      return !!(authUser && String(authUser.email || '').trim().toLowerCase() === DRIVE_ADMIN_EMAIL);
    },

    listarPaginas: function () {
      return initFirebase().then(function () {
        return loadPageCatalog();
      });
    },

    listarEditores: function () {
      return initFirebase().then(function () {
        exigirEditor();
        return db.doc(EDITORS_DOC).get();
      }).then(function (snap) {
        if (!snap.exists) throw new Error('A lista de editores ainda não foi inicializada. Entre como conecta@pensi.com.br.');
        var emails = snap.data().emails;
        if (!Array.isArray(emails)) return [];
        var seen = {};
        return emails.reduce(function (unique, email) {
          var normalized = String(email || '').trim().toLowerCase();
          if (normalized && !seen[normalized]) {
            seen[normalized] = true;
            unique.push(normalized);
          }
          return unique;
        }, []).sort();
      });
    },

    adicionarEditor: function (email) {
      return initFirebase().then(function () {
        exigirEditor();
        var norm = String(email || '').trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(norm)) {
          throw new Error('Informe um endereço de e-mail válido.');
        }
        return db.doc(EDITORS_DOC).update({
          emails: firebase.firestore.FieldValue.arrayUnion(norm)
        }).then(function () {
          return norm;
        });
      });
    },

    removerEditor: function (email) {
      return initFirebase().then(function () {
        exigirEditor();
        var norm = String(email || '').trim().toLowerCase();
        var currentEmail = String((authUser && authUser.email) || '').trim().toLowerCase();
        if (!norm || norm === DRIVE_ADMIN_EMAIL) {
          throw new Error('A permissão de conecta@pensi.com.br não pode ser removida.');
        }
        if (norm === currentEmail) {
          throw new Error('Você não pode remover sua própria permissão.');
        }
        var editorsRef = db.doc(EDITORS_DOC);
        return editorsRef.get().then(function (snap) {
          if (!snap.exists) throw new Error('A lista de editores não foi encontrada.');
          var emails = snap.data().emails;
          if (!Array.isArray(emails)) throw new Error('A lista de editores está inválida.');
          return editorsRef.update({
            emails: emails.filter(function (item) {
              return String(item || '').trim().toLowerCase() !== norm;
            })
          });
        }).then(function () {
          return norm;
        });
      });
    },

    removerPagina: function (pagina) {
      return initFirebase().then(function () {
        exigirEditor();
        var pageId = String(pagina || '');
        if (!/^custom-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(pageId)) {
          throw new Error('Somente páginas criadas pelo painel podem ser excluídas.');
        }

        var pageRef = db.collection('pages').doc(pageId);
        return pageRef.get().then(function (pageDoc) {
          if (!pageDoc.exists || !(pageDoc.data() || {}).dynamicPage) {
            throw new Error('A página não existe ou não pode ser excluída.');
          }

          function deleteVersions() {
            return pageRef.collection('versions').limit(400).get().then(function (snap) {
              if (snap.empty) return pageRef.delete();
              var batch = db.batch();
              snap.docs.forEach(function (version) {
                batch.delete(version.ref);
              });
              return batch.commit().then(deleteVersions);
            });
          }

          return deleteVersions();
        }).then(function () {
          return pageId;
        });
      });
    },

    criarPagina: function (title, slug) {
      return initFirebase().then(function () {
        exigirEditor();
        var pageTitle = String(title || '').trim();
        var pageSlug = String(slug || '').trim().toLowerCase();
        if (!pageTitle || pageTitle.length > 100) {
          throw new Error('O título deve ter entre 1 e 100 caracteres.');
        }
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(pageSlug) || pageSlug.length > 60) {
          throw new Error('O endereço deve conter apenas letras sem acento, números e hífens.');
        }

        var pageId = 'custom-' + pageSlug;
        var pageRef = db.collection('pages').doc(pageId);
        var escapedTitle = pageTitle.replace(/[&<>"']/g, function (char) {
          return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char];
        });
        var html = '<div data-gp-include="topo"></div>' +
          '<main id="conteudo" class="wrap"><section class="section" data-gp-section>' +
          '<h1>' + escapedTitle + '</h1><p>Edite esta página e publique quando estiver pronta.</p>' +
          '</section></main><div data-gp-include="rodape"></div>';
        return db.runTransaction(function (transaction) {
          return transaction.get(pageRef).then(function (snap) {
            if (snap.exists) throw new Error('Já existe uma página com esse endereço.');
            transaction.set(pageRef, {
              dynamicPage: true,
              title: pageTitle,
              slug: pageSlug,
              html: html,
              criadoEm: new Date().toISOString(),
              criadoPor: authUser.email || ''
            });
            return { id: pageId, title: pageTitle, path: '/paginas/' + pageSlug };
          });
        });
      });
    },

    loginGoogle: function () {
      return initFirebase().then(function () {
        var provider = new firebase.auth.GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        return auth.signInWithPopup(provider);
      }).then(function (cred) {
        return checkEmailAllowed(cred.user ? cred.user.email : '').then(function (ok) {
          authUser = cred.user;
          userAuthorized = ok;
          verifiedAuthUid = ok && cred.user ? cred.user.uid : null;
          setEditorSession(userAuthorized);
          if (!ok) {
            return auth.signOut().then(function () {
              authUser = null;
              userAuthorized = false;
              verifiedAuthUid = null;
              throw new Error('Este e-mail não tem permissão de edição no Guia Pensi.');
            });
          }
          return { user: cred.user, authorized: true };
        });
      });
    },

    loginEmail: function (email, senha) {
      return initFirebase().then(function () {
        return auth.signInWithEmailAndPassword(String(email || '').trim(), String(senha || ''));
      }).then(function (cred) {
        return checkEmailAllowed(cred.user ? cred.user.email : '').then(function (ok) {
          authUser = cred.user;
          userAuthorized = ok;
          verifiedAuthUid = ok && cred.user ? cred.user.uid : null;
          setEditorSession(userAuthorized);
          if (!ok) {
            return auth.signOut().then(function () {
              authUser = null;
              userAuthorized = false;
              verifiedAuthUid = null;
              throw new Error('Este e-mail não tem permissão de edição no Guia Pensi.');
            });
          }
          return { user: cred.user, authorized: true };
        });
      });
    },

    logout: function () {
      return initFirebase().then(function () {
        return auth.signOut();
      }).then(function () {
        authUser = null;
        userAuthorized = false;
        verifiedAuthUid = null;
        setEditorSession(false);
      });
    },

    carregarGuia: function (pagina) {
      if (!userAuthorized) {
        return fetch('/api/public-page?page=' + encodeURIComponent(String(pagina || 'inicio')))
            .then(function (response) {
              if (!response.ok) throw new Error('Não foi possível carregar o conteúdo público da página.');
              return response.json();
            })
            .then(function (result) {
              return {
                exists: !!result.exists,
                data: result.data || {},
                paginasSite: CFG.pages || []
              };
            }).then(function (results) { return montarResultadoGuia(results, pagina); });
      }
      return Promise.all([
        db.collection('pages').doc(String(pagina || 'inicio')).get().then(function (doc) {
          return { exists: doc.exists, data: doc.exists ? (doc.data() || {}) : {} };
        }),
        loadPageCatalog().catch(function (error) {
          console.warn('Firestore listar páginas:', error);
          return CFG.pages || [];
        })
      ]).then(function (results) {
        return montarResultadoGuia({
          exists: results[0].exists,
          data: results[0].data,
          paginasSite: results[1]
        }, pagina);
      });
    },

    salvarGuia: function (pagina, conteudo) {
      return initFirebase().then(function () {
        exigirEditor();
        if (typeof conteudo !== 'string' || !conteudo.length) {
          throw new Error('Os dados recebidos são inválidos (vazio).');
        }
        if (conteudo.length > 2000000) {
          throw new Error('O conteúdo está muito grande para ser salvo.');
        }

        var agora = new Date();
        var iso = agora.toISOString();
        var por = authUser.email || '';
        var payload;
        var versaoPayload;
        var parsed = (PAGINAS_DADOS.indexOf(pagina) !== -1) ? tentarParseJson(conteudo) : { ok: false };

        if (parsed.ok) {
          payload = {
            _tipo: 'dados',
            dados: parsed.valor,
            dadosAtualizadoEm: iso,
            dadosPor: por
          };
          versaoPayload = {
            _tipo: 'dados',
            dados: parsed.valor,
            criadoEmMs: agora.getTime(),
            dataFormatada: formatarDataBR(agora),
            por: por
          };
        } else {
          payload = {
            html: conteudo,
            atualizadoEm: iso,
            por: por
          };
          versaoPayload = {
            _tipo: 'html',
            html: conteudo,
            criadoEmMs: agora.getTime(),
            dataFormatada: formatarDataBR(agora),
            por: por
          };
        }

        var pageRef = db.collection('pages').doc(pagina);
        return pageRef.set(payload, { merge: true }).then(function () {
          return pageRef.collection('versions').add(versaoPayload).then(function () {
            return pageRef.collection('versions').orderBy('criadoEmMs', 'desc').get().then(function (snap) {
              var extra = snap.docs.slice(MAX_VERSOES);
              if (!extra.length) return;
              var batch = db.batch();
              extra.forEach(function (doc) { batch.delete(doc.ref); });
              return batch.commit();
            });
          }).catch(function () {
            /* histórico não deve impedir publicação */
          });
        }).then(function () {
          return {
            sucesso: true,
            mensagem: 'Página publicada com sucesso.'
          };
        });
      });
    },

    restaurarGuia: function (pagina) {
      return initFirebase().then(function () {
        exigirEditor();
        var ref = db.collection('pages').doc(pagina);
        if (PAGINAS_DADOS.indexOf(pagina) !== -1) {
          return ref.set({ html: firebase.firestore.FieldValue.delete() }, { merge: true });
        }
        return ref.delete();
      }).then(function () {
        return {
          sucesso: true,
          mensagem: 'Versão original restaurada. Recarregue a página (F5) para ver.'
        };
      });
    },

    listarVersoes: function (pagina) {
      return initFirebase().then(function () {
        exigirEditor();
        return db.collection('pages').doc(pagina).collection('versions')
          .orderBy('criadoEmMs', 'desc')
          .limit(MAX_VERSOES)
          .get();
      }).then(function (snap) {
        return snap.docs.filter(function (d) {
          var v = d.data() || {};
          return typeof v.html === 'string' && v.html.length > 0;
        }).map(function (d) {
          var v = d.data() || {};
          return {
            id: d.id,
            data: v.dataFormatada || formatarDataBR(new Date(v.criadoEmMs || Date.now()))
          };
        });
      });
    },

    carregarVersao: function (pagina, id) {
      return initFirebase().then(function () {
        exigirEditor();
        return db.collection('pages').doc(pagina).collection('versions').doc(String(id)).get();
      }).then(function (doc) {
        if (!doc.exists) throw new Error('Versão não encontrada.');
        var d = doc.data() || {};
        return {
          html: d.html || '',
          dados: d.dados || null
        };
      });
    },

    enviarFormulario: function (pagina, titulo, campos) {
      return initFirebase().then(function () {
        if (!Array.isArray(campos) || !campos.length || campos.length > 15) {
          throw new Error('Formulário inválido.');
        }
        var limpos = campos.map(function (c) {
          return {
            nome: String((c && c.nome) || '').slice(0, 80),
            valor: String((c && c.valor) || '').slice(0, 2000)
          };
        });
        return db.collection('formularios').add({
          pagina: String(pagina || 'inicio'),
          titulo: String(titulo || 'Formulário').slice(0, 80),
          campos: limpos,
          criadoEm: new Date().toISOString()
        });
      }).then(function () {
        return { sucesso: true };
      });
    },

    enviarArquivo: function (nome, mime, base64) {
      return initFirebase().then(function () {
        exigirEditor();
        var bytes = base64ToUint8Array(base64);
        if (bytes.byteLength > LIMITE_MB * 1024 * 1024) {
          throw new Error('O arquivo passa de ' + LIMITE_MB + ' MB.');
        }

        return authHeaders().then(function (headers) {
          // Arquivos até 2,5 MB vão direto em uma única chamada ao /api/drive.
          // Arquivos maiores usam sessão resumable do Google Drive para não bater no limite de 4,5 MB da Vercel.
          if (bytes.byteLength <= 2500000) {
            return fetch('/api/drive', {
              method: 'POST',
              headers: headers,
              body: JSON.stringify({
                action: 'upload',
                name: nome,
                mime: mime || 'application/octet-stream',
                base64: base64
              })
            }).then(handleApiResponse);
          }

          return fetch('/api/drive', {
            method: 'POST',
            headers: headers,
            body: JSON.stringify({
              action: 'startUpload',
              name: nome,
              mime: mime || 'application/octet-stream',
              size: bytes.byteLength
            })
          }).then(handleApiResponse).then(function (session) {
            return fetch(session.uploadUrl, {
              method: 'PUT',
              headers: {
                'Content-Type': session.mime || mime || 'application/octet-stream'
              },
              body: bytes
            }).then(function (upRes) {
              if (!upRes.ok) {
                throw new Error('Falha ao enviar arquivo ao Google Drive (' + upRes.status + ').');
              }
              return upRes.json();
            }).then(function (driveFile) {
              return fetch('/api/drive', {
                method: 'POST',
                headers: headers,
                body: JSON.stringify({
                  action: 'finalizeUpload',
                  fileId: driveFile.id
                })
              }).then(handleApiResponse);
            });
          });
        });
      });
    },

    listarArquivos: function () {
      return initFirebase().then(function () {
        exigirEditor();
        return authHeaders();
      }).then(function (headers) {
        return fetch('/api/drive?action=list', {
          method: 'GET',
          headers: { 'Authorization': headers.Authorization }
        }).then(handleApiResponse);
      });
    },

    obterArquivoCalendario: function (fileId) {
      var id = String(fileId || '');
      if (!id || id.indexOf('novo-') === 0) {
        return Promise.reject(new Error('Arquivo não enviado.'));
      }
      return fetch('/api/drive?action=file&id=' + encodeURIComponent(id))
        .then(handleApiResponse);
    }
  };

  function handleApiResponse(res) {
    return res.text().then(function (txt) {
      var data = null;
      try { data = txt ? JSON.parse(txt) : null; } catch (e) {}
      if (!res.ok) {
        if (res.status === 405 && /^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname) && window.location.port === '5500') {
          throw new Error('O Live Server (porta 5500) não executa a API /api/drive. Para testar uploads localmente, rode "npm start" no terminal e acesse http://localhost:3000 (ou faça deploy na Vercel).');
        }
        throw new Error((data && data.error) || txt || ('Erro HTTP ' + res.status));
      }
      return data;
    });
  }

  window.GP_API = API;

  window.GP_WHEN_READY = function (fn) {
    if (isReady) {
      fn();
    } else {
      readyCallbacks.push(fn);
    }
  };

  /* ===================== CARREGAMENTO DE PARCIAIS E BOOT ===================== */

  function loadCss(href) {
    if (document.querySelector('link[href="' + href + '"]')) return;
    var l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = href;
    document.head.appendChild(l);
  }

  function fetchText(url) {
    var assetUrl = url.charAt(0) === '/' ? url : '/' + url;
    return fetch(assetUrl).then(function (r) {
      if (!r.ok) throw new Error('Falha ao carregar ' + url);
      return r.text();
    }).then(function (txt) {
      return txt.replace(/<!--\s*Code injected by live-server\s*-->[\s\S]*?<\/script>/gi, '');
    });
  }

  function mountFragment(html, container) {
    var tpl = document.createElement('template');
    tpl.innerHTML = html;
    var scripts = [];
    var styles = [];
    var frag = document.createDocumentFragment();

    Array.prototype.slice.call(tpl.content.childNodes).forEach(function (node) {
      if (node.nodeType === 1 && node.tagName === 'SCRIPT') {
        scripts.push(node);
      } else if (node.nodeType === 1 && node.tagName === 'STYLE') {
        styles.push(node);
      } else {
        if (node.nodeType === 1) {
          Array.prototype.slice.call(node.querySelectorAll('script')).forEach(function (s) {
            scripts.push(s);
            s.parentNode.removeChild(s);
          });
          Array.prototype.slice.call(node.querySelectorAll('style')).forEach(function (st) {
            styles.push(st);
            st.parentNode.removeChild(st);
          });
        }
        frag.appendChild(node);
      }
    });

    styles.forEach(function (st) {
      document.head.appendChild(st);
    });

    (container || document.body).appendChild(frag);

    scripts.forEach(function (oldScript) {
      var s = document.createElement('script');
      if (oldScript.src) {
        s.src = oldScript.src;
        s.async = false;
      } else {
        s.textContent = oldScript.textContent;
      }
      document.body.appendChild(s);
    });
  }

  function injectPartials() {
    var tasks = [];
    var topoSlots = document.querySelectorAll('[data-gp-include="topo"]');
    var rodapeSlots = document.querySelectorAll('[data-gp-include="rodape"]');

    if (topoSlots.length) {
      tasks.push(fetchText('topo.html').then(function (html) {
        Array.prototype.forEach.call(topoSlots, function (el) {
          el.outerHTML = html;
        });
      }));
    }
    if (rodapeSlots.length) {
      tasks.push(fetchText('rodape.html').then(function (html) {
        Array.prototype.forEach.call(rodapeSlots, function (el) {
          el.outerHTML = html;
        });
      }));
    }

    return Promise.all(tasks);
  }

  var editorMounted = false;
  function mountEditorModules() {
    if (editorMounted || !userAuthorized) return Promise.resolve();
    editorMounted = true;
    loadCss('/editor.css');
    return fetchText('/editor.html').then(function (h) {
      mountFragment(h, document.body);
    }).then(function () {
      return loadScript('/editor.js');
    }).then(function () {
      return loadScript('/editorPlus.js');
    }).then(function () {
      return loadScript('/EditorMover.js');
    }).then(function () {
      return loadScript('/editorListas.js');
    }).catch(function (e) {
      editorMounted = false;
      console.error('Erro ao carregar módulos do editor:', e);
    });
  }

  function boot() {
    installSameTabGuard();
    var root = document.getElementById('gp-root');
    var page = (document.body.getAttribute('data-gp-page') || 'inicio').trim().toLowerCase();
    var params = new URLSearchParams(window.location.search);

    function showDynamicPageError(error) {
      if (!root || document.body.getAttribute('data-gp-dynamic') !== '1') return;
      var main = document.createElement('main');
      main.className = 'wrap';
      var title = document.createElement('h1');
      title.textContent = 'Não foi possível carregar esta página';
      var message = document.createElement('p');
      message.textContent = error && error.message
        ? error.message
        : 'Verifique sua conexão e se as regras do Firestore foram publicadas.';
      main.appendChild(title);
      main.appendChild(message);
      root.textContent = '';
      root.appendChild(main);
    }

    var needsFirebase = page === 'login' || params.get('editar') === '1' || hasEditorSession();
    var authReady = needsFirebase
      ? initFirebase()
      : Promise.resolve({ user: null, authorized: false });

    authReady.then(function (authState) {
      if (page === 'login') {
        isReady = true;
        readyCallbacks.forEach(function (fn) {
          try { fn(); } catch (e) { console.error(e); }
        });
        readyCallbacks = [];
        document.dispatchEvent(new Event('gp:ready'));
        return;
      }

      loadCss('/editor.css');

      var loadSaved = Promise.resolve();
      if (root) {
        loadSaved = API.carregarGuia(page).then(function (r) {
          if (r && r.naoEncontrada) {
            root.innerHTML = '<main class="wrap"><h1>Página não encontrada</h1><p>O endereço pode estar incorreto ou a página foi removida.</p></main>';
            return;
          }
          if (r && r.html) {
            root.innerHTML = r.html;
            root.setAttribute('data-gp-hydrated', '1');
            normalizeLinks(root);
          }
          if (r && r.titulo) document.title = r.titulo + ' | Guia Pensi';
        }).catch(function (e) {
          console.warn('Firestore carregarGuia:', e);
          showDynamicPageError(e);
        });
      }

      return loadSaved.then(function () {
        if (root) normalizeLinks(root);
        return injectPartials();
      }).then(function () {
        return loadScript('/scriptGuia.js');
      }).then(function () {
        // Editor visual só é carregado e exibido para usuários autenticados e autorizados.
        if (userAuthorized) {
          return mountEditorModules();
        }
        return loadScript('/editorPlus.js');
      }).then(function () {
        if (root) normalizeLinks(root);

        isReady = true;
        readyCallbacks.forEach(function (fn) {
          try { fn(); } catch (e) { console.error(e); }
        });
        readyCallbacks = [];
        document.dispatchEvent(new Event('gp:ready'));
      });
    }).catch(function (err) {
      console.error('Erro ao inicializar Guia Pensi:', err);
      showDynamicPageError(err);
      isReady = true;
      readyCallbacks.forEach(function (fn) {
        try { fn(); } catch (e) {}
      });
      readyCallbacks = [];
    });
  }

  document.addEventListener('gp:auth', function (ev) {
    var page = (document.body && document.body.getAttribute('data-gp-page')) || '';
    if (page !== 'login' && ev && ev.detail && ev.detail.authorized) {
      mountEditorModules();
    }
  });

  document.addEventListener('gp:conteudo', function () {
    var root = document.getElementById('gp-root');
    if (root) normalizeLinks(root);
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
