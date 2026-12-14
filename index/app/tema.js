// Carregado de forma síncrona antes do CSS (DESENHO.md 2.9): aplica o tema salvo, ou o do sistema, sem piscar.
(function aplicarTemaInicial() {
  var tema = null;
  try {
    tema = localStorage.getItem('ireportweb:tema');
  } catch (storageBloqueado) {
    // Sem storage, vale o tema do sistema.
  }
  if (tema !== 'claro' && tema !== 'escuro') {
    tema = matchMedia('(prefers-color-scheme: dark)').matches ? 'escuro' : 'claro';
  }
  document.documentElement.dataset.theme = tema;
})();
