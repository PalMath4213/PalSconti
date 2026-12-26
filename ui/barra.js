for (const b of document.querySelectorAll('[data-fai]')) b.onclick = () => window.barra.fai(b.dataset.fai);
window.barra.stato(s => {
  document.querySelector('[data-fai=indietro]').disabled = !s.indietro;
  const dove = document.querySelector('#dove');
  dove.textContent = s.errore || (s.host ? s.host + (s.sicuro ? '' : ' (non sicuro)') + (s.carica ? ', caricamento…' : '') : 'Caricamento…');
  dove.title = dove.textContent;
});
