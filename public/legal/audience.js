(() => {
  const key = 'legacychain-audience-v1';
  const input = document.querySelector('#visit-choice');
  const status = document.querySelector('#visit-status');
  function refresh() {
    try {
      input.checked = localStorage.getItem(key) === 'yes';
      input.disabled = false;
      status.textContent = input.checked ? 'Mesure activée dans ce navigateur.' : 'Mesure désactivée dans ce navigateur.';
    } catch {
      input.checked = false;
      input.disabled = true;
      status.textContent = 'Stockage inaccessible. Aucun choix ne peut être enregistré ici.';
    }
  }
  input.addEventListener('change', () => {
    try {
      if (input.checked) localStorage.setItem(key,'yes');
      else localStorage.removeItem(key);
      refresh();
    } catch {
      refresh();
      status.textContent = 'Modification non enregistrée. Vérifiez les paramètres du navigateur.';
    }
  });
  window.addEventListener('storage', refresh);
  window.addEventListener('pageshow', refresh);
  refresh();
})();
