(function () {
  'use strict';

  window.GP_CONFIG = {
    firebase: {
      apiKey: "AIzaSyCWKHlnKVsXKFclVA2v-1ez5SaeQjRq_0Q",
      authDomain: "guia-pensi.firebaseapp.com",
      projectId: "guia-pensi",
      storageBucket: "guia-pensi.firebasestorage.app",
      messagingSenderId: "695527550701",
      appId: "1:695527550701:web:72e3f8f6f5dce00714e6e4",
      measurementId: "G-YYS58XCHLQ"
    },
    editorEmails: [
      'conecta@pensi.com.br',
      'silvia.soares@pensi.com.br',
      'alexandre.macedo@pensi.com',
      'jessica.silva@pensi.com.br',
      'luciana.vidal@pensi.com.br',
      'rafaela.quintella@pensi.com.br'
    ],
    extensoes: [
      'jpg', 'jpeg', 'png', 'gif', 'webp', 'pdf',
      'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx',
      'txt', 'csv', 'zip', 'mp4', 'mp3'
    ],
    limiteMB: 15,
    maxVersoes: 25,
    pages: [
      { id: 'inicio', title: 'Início', path: 'index.html' },
      { id: 'primeiros-passos', title: 'Primeiros passos', path: 'primeirosPassos.html' },
      { id: 'acessos', title: 'Acessos e plataformas', path: 'acessos.html' },
      { id: 'calendario', title: 'Calendário escolar', path: 'calendario.html' },
      { id: 'lista-materiais', title: 'Lista de materiais', path: 'lista-materiais.html' },
      { id: 'materiais', title: 'Materiais e uniformes', path: 'materiais.html' },
      { id: 'avaliacoes', title: 'Avaliações e aprendizagem', path: 'avaliacoes.html' },
      { id: 'convivencia', title: 'Convivência e cuidados', path: 'convivencia.html' },
      { id: 'contatos', title: 'Contatos', path: 'contatos.html' },
      { id: 'proposta', title: 'Proposta do projeto', path: 'proposta.html' }
    ],
    legacyRoutes: {
      '/': 'index.html',
      '/início': 'index.html',
      '/inicio': 'index.html',
      '/acessos': 'acessos.html',
      '/avaliacoes': 'avaliacoes.html',
      '/avaliacoes-e-aprendizagem': 'avaliacoes.html',
      '/calendario': 'calendario.html',
      '/lista-materiais': 'lista-materiais.html',
      '/contatos': 'contatos.html',
      '/convivencia': 'convivencia.html',
      '/convivencia-e-cuidados': 'convivencia.html',
      '/materiais': 'materiais.html',
      '/materiais-e-uniformes': 'materiais.html',
      '/primeiros-passos': 'primeirosPassos.html',
      '/proposta': 'proposta.html',
      '/proposta-do-projeto': 'proposta.html'
    }
  };
})();
