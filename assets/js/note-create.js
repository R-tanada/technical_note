(function () {
  const button = document.getElementById('new-note');
  const dialog = document.getElementById('note-dialog');
  const form = document.getElementById('new-note-form');
  const message = document.getElementById('create-message');
  const submit = document.getElementById('create-submit');

  button.addEventListener('click', function () {
    message.textContent = '';
    dialog.showModal();
  });
  document.getElementById('create-cancel').addEventListener('click', function () {
    dialog.close();
  });
  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    if (location.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(location.hostname)) {
      message.textContent = 'Python の note_server.py からトップを開いてください。';
      return;
    }
    const data = new FormData(form);
    submit.disabled = true;
    message.textContent = '';
    try {
      const response = await fetch('/api/notes', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({title: data.get('title'), category: data.get('category')})
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || '作成できませんでした。');
      if (result.editorUrl) return location.assign(result.editorUrl);
      form.reset();
      if (result.opened) {
        message.textContent = '';
        dialog.close();
      } else {
        message.textContent = result.message || 'ノートは作成済みです。編集画面を開けませんでした。';
      }
    } catch (error) {
      message.textContent = String(error);
    } finally {
      submit.disabled = false;
    }
  });
})();