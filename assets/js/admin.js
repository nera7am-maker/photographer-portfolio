import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { Upload } from 'https://esm.sh/tus-js-client@4';

const config = window.GALLERY_CONFIG || {};
const configMessage = document.querySelector('#config-message');
const loginPanel = document.querySelector('#login-panel');
const dashboard = document.querySelector('#dashboard');
const loginForm = document.querySelector('#login-form');
const loginMessage = document.querySelector('#login-message');
const galleryForm = document.querySelector('#gallery-form');
const uploadMessage = document.querySelector('#upload-message');
const sharePanel = document.querySelector('#share-panel');
const shareLink = document.querySelector('#share-link');
const galleryList = document.querySelector('#gallery-list');
const galleryListMessage = document.querySelector('#gallery-list-message');
const logoutButton = document.querySelector('#logout-button');
const supabaseUrl = (config.supabaseUrl || '').replace(/\/$/, '');

function showMessage(element, text, isError = false) {
  element.textContent = text;
  element.hidden = !text;
  element.classList.toggle('is-error', isError);
}

if (!supabaseUrl || !config.supabaseAnonKey) {
  showMessage(configMessage, 'Кабинет ещё не подключён. Укажите URL проекта и публичный anon key в assets/js/gallery-config.js после настройки backend по инструкции README_RU.md.', true);
  loginForm.querySelectorAll('input, button').forEach((control) => { control.disabled = true; });
} else {
  const supabase = createClient(supabaseUrl, config.supabaseAnonKey);
  let currentSession = null;

  async function loadGalleries() {
    showMessage(galleryListMessage, 'Загружаем список…');
    const { data, error } = await supabase
      .from('client_galleries')
      .select('id,title,created_at,expires_at')
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) {
      showMessage(galleryListMessage, `Не удалось загрузить список галерей: ${error.message}`, true);
      return;
    }

    galleryList.replaceChildren();
    if (!data.length) {
      showMessage(galleryListMessage, 'Пока нет созданных галерей.');
      return;
    }

    const formatter = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });
    data.forEach((gallery) => {
      const item = document.createElement('li');
      const title = document.createElement('strong');
      const dates = document.createElement('small');
      title.textContent = gallery.title;
      dates.textContent = `Создана: ${formatter.format(new Date(gallery.created_at))} · Доступ до: ${formatter.format(new Date(gallery.expires_at))}`;
      item.append(title, dates);
      galleryList.append(item);
    });
    showMessage(galleryListMessage, '');
  }

  function setLoggedIn(session) {
    currentSession = session;
    loginPanel.hidden = Boolean(session);
    dashboard.hidden = !session;
    if (session) loadGalleries();
  }

  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = loginForm.querySelector('button[type="submit"]');
    button.disabled = true;
    showMessage(loginMessage, 'Выполняется вход…');
    const formData = new FormData(loginForm);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: formData.get('email'),
      password: formData.get('password')
    });
    button.disabled = false;

    if (error) {
      showMessage(loginMessage, `Не удалось войти: ${error.message}`, true);
      return;
    }
    loginForm.reset();
    showMessage(loginMessage, '');
    setLoggedIn(data.session);
  });

  logoutButton.addEventListener('click', async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      showMessage(uploadMessage, `Не удалось выйти: ${error.message}`, true);
      return;
    }
    setLoggedIn(null);
  });

  document.querySelector('#copy-link').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(shareLink.value);
      showMessage(uploadMessage, 'Ссылка скопирована. Отправьте её клиенту.');
    } catch (error) {
      showMessage(uploadMessage, `Не удалось скопировать ссылку: ${error.message}. Скопируйте её вручную.`, true);
    }
  });

  galleryForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!currentSession) {
      showMessage(uploadMessage, 'Сессия завершена. Войдите снова.', true);
      setLoggedIn(null);
      return;
    }

    const button = galleryForm.querySelector('button[type="submit"]');
    const files = Array.from(galleryForm.elements.photos.files);
    const title = galleryForm.elements.title.value.trim();
    if (!files.length) {
      showMessage(uploadMessage, 'Выберите хотя бы один файл.', true);
      return;
    }

    button.disabled = true;
    sharePanel.hidden = true;
    showMessage(uploadMessage, 'Создаём галерею…');

    try {
      const { data, error } = await supabase.functions.invoke('create-gallery', { body: { title } });
      if (error) throw error;
      if (!data || !data.gallery || !data.token) throw new Error('Backend вернул неполный ответ.');

      const link = new URL('client-gallery.html', window.location.href);
      link.searchParams.set('gallery', data.gallery.id);
      link.hash = new URLSearchParams({ token: data.token }).toString();

      let uploaded = 0;
      const failures = [];
      for (const [index, file] of files.entries()) {
        showMessage(uploadMessage, `Загружаем ${index + 1} из ${files.length}: ${file.name}`);
        const safeName = file.name
          .replace(/[\\/]/g, '_')
          .replace(/[\u0000-\u001f\u007f]/g, '')
          .trim()
          .slice(-180) || 'photo';
        const objectName = `${crypto.randomUUID()}__${safeName}`;
        try {
          await uploadFile(file, `${data.gallery.id}/${objectName}`, currentSession);
          uploaded += 1;
        } catch (error) {
          failures.push(`${file.name}: ${error.message}`);
        }
      }

      if (failures.length) {
        const { error: cleanupError } = await supabase.functions.invoke('delete-gallery', {
          body: { galleryId: data.gallery.id }
        });
        sharePanel.hidden = true;
        shareLink.value = '';
        const cleanupStatus = cleanupError
          ? ' Не удалось удалить частичную галерею; она останется недоступной клиентам и будет удалена по истечении срока.'
          : ' Частичная галерея удалена.';
        showMessage(uploadMessage, `Загружено ${uploaded} из ${files.length}. Не удалось загрузить: ${failures.join('; ')}.${cleanupStatus} Устраните проблему и попробуйте ещё раз.`, true);
      } else {
        shareLink.value = link.href;
        sharePanel.hidden = false;
        showMessage(uploadMessage, `Готово: загружено ${uploaded} файлов. Скопируйте ссылку и отправьте клиенту.`);
        galleryForm.reset();
      }
      await loadGalleries();
    } catch (error) {
      showMessage(uploadMessage, `Не удалось создать галерею: ${error.message}`, true);
    } finally {
      button.disabled = false;
    }
  });

  function uploadFile(file, objectPath, session) {
    return new Promise((resolve, reject) => {
      const upload = new Upload(file, {
        endpoint: `${supabaseUrl}/storage/v1/upload/resumable`,
        headers: {
          authorization: `Bearer ${session.access_token}`,
          apikey: config.supabaseAnonKey
        },
        metadata: {
          bucketName: 'client-galleries',
          objectName: objectPath,
          contentType: file.type || 'application/octet-stream',
          cacheControl: '3600'
        },
        chunkSize: 6 * 1024 * 1024,
        uploadDataDuringCreation: true,
        removeFingerprintOnSuccess: true,
        retryDelays: [0, 1000, 3000, 5000],
        onError: reject,
        onSuccess: resolve
      });
      upload.start();
    });
  }

  supabase.auth.getSession().then(({ data, error }) => {
    if (error) {
      showMessage(loginMessage, `Не удалось проверить вход: ${error.message}`, true);
      return;
    }
    setLoggedIn(data.session);
  });

  supabase.auth.onAuthStateChange((_event, session) => {
    currentSession = session;
    if (!session) setLoggedIn(null);
  });
}
