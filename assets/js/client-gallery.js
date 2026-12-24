import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const config = window.GALLERY_CONFIG || {};
const titleElement = document.querySelector('#gallery-title');
const expiryElement = document.querySelector('#gallery-expiry');
const messageElement = document.querySelector('#gallery-message');
const photoList = document.querySelector('#photo-list');
const supabaseUrl = (config.supabaseUrl || '').replace(/\/$/, '');

function showMessage(text, isError = false) {
  messageElement.textContent = text;
  messageElement.hidden = !text;
  messageElement.classList.toggle('is-error', isError);
}

async function loadGallery() {
  if (!supabaseUrl || !config.supabaseAnonKey) {
    showMessage('Галерея временно недоступна: backend ещё не настроен.', true);
    return;
  }

  const galleryId = new URLSearchParams(window.location.search).get('gallery');
  const token = new URLSearchParams(window.location.hash.slice(1)).get('token');
  if (!galleryId || !token) {
    showMessage('В ссылке не хватает данных галереи. Попросите фотографа прислать ссылку ещё раз.', true);
    return;
  }

  const supabase = createClient(supabaseUrl, config.supabaseAnonKey);
  const { data, error } = await supabase.functions.invoke('gallery-access', {
    body: { galleryId, token }
  });
  if (error || !data) {
    showMessage('Не удалось открыть галерею. Возможно, срок ссылки истёк. Свяжитесь с фотографом.', true);
    return;
  }

  titleElement.textContent = data.title;
  document.title = `${data.title} — фотографии`;
  const expiry = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long', timeStyle: 'short' });
  expiryElement.textContent = `Скачать фотографии можно до ${expiry.format(new Date(data.expiresAt))}.`;
  photoList.replaceChildren();

  if (!data.photos.length) {
    showMessage('Фотографии пока загружаются. Попробуйте открыть ссылку немного позже.');
    return;
  }

  data.photos.forEach((photo) => {
    const item = document.createElement('li');
    const details = document.createElement('div');
    const name = document.createElement('strong');
    const size = document.createElement('small');
    const download = document.createElement('a');
    name.textContent = photo.name;
    size.textContent = formatSize(photo.size);
    download.href = photo.url;
    download.textContent = 'Скачать ↓';
    download.className = 'filter';
    download.rel = 'noreferrer';
    download.setAttribute('download', photo.name);
    details.append(name, size);
    item.append(details, download);
    photoList.append(item);
  });
  showMessage(`Фотографий: ${data.photos.length}. Нажмите «Скачать» рядом с нужным файлом.`);
}

function formatSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return 'Размер не указан';
  const units = ['Б', 'КБ', 'МБ', 'ГБ'];
  let size = bytes;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit += 1;
  }
  return `${size.toLocaleString('ru-RU', { maximumFractionDigits: 1 })} ${units[unit]}`;
}

loadGallery().catch((error) => {
  console.error('Не удалось загрузить клиентскую галерею:', error);
  showMessage('Не удалось загрузить галерею. Попробуйте ещё раз позже.', true);
});
