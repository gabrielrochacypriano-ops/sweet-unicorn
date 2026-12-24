/* =====================================================================
   CONFIGURAÇÃO DO APP — Faturamentos Sweet Unicorn
   ===================================================================== */
window.APP_CONFIG = {

  /* 1) Cole aqui a configuração do seu projeto Firebase
        (Firebase → Configurações do projeto → Seus apps → App da Web → "Configuração").
        Troque só os valores entre aspas. */
  firebase: {
    apiKey: "AIzaSyDrROWbhFQjPpsFcg46S0F0QmY1uVbaFGM",
    authDomain: "sweet-unicorn.firebaseapp.com",
    projectId: "sweet-unicorn",
    storageBucket: "sweet-unicorn.firebasestorage.app",
    messagingSenderId: "724444937656",
    appId: "1:724444937656:web:b54b874a67b08bfd6ba34d"
  },

  /* 2) Quem pode entrar e o que pode fazer.
        desenvolvedor = tudo | editor = lança e edita (menos Ajustes) | visualizacao = só vê
        IMPORTANTE: se mudar esta lista, mude também o arquivo firestore.rules
        (é ele que realmente protege os dados). */
  perfis: {
    "gabrielrochacypriano@gmail.com": { nome: "Gabriel Cypriano", perfil: "desenvolvedor" },
    "bahsousass@gmail.com":           { nome: "Bárbara",          perfil: "visualizacao" },
    "sweetunicorndoces@gmail.com":    { nome: "Sweet Unicorn",    perfil: "visualizacao" }
  }
};
