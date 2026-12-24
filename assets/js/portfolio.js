const sessions = window.portfolioSessions;
const grid = document.querySelector('#portfolio-grid');
const viewer = document.querySelector('#session-viewer');
const viewerImage = viewer.querySelector('img');
const viewerTitle = viewer.querySelector('[data-session-title]');
const viewerCount = viewer.querySelector('[data-photo-count]');
const downloadLink = viewer.querySelector('[data-download-photo]');
const closeButton = viewer.querySelector('[data-close-viewer]');
const previousButton = viewer.querySelector('[data-previous-photo]');
const nextButton = viewer.querySelector('[data-next-photo]');

let activeSession = null;
let activePhotoIndex = 0;
let opener = null;

if (!Array.isArray(sessions) || sessions.length === 0) {
  grid.textContent = 'Фотосессии пока не добавлены.';
} else {
  sessions.forEach((session) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'photo-card portfolio-session';
    card.setAttribute('aria-label', `Открыть фотосессию «${session.title}», ${session.photos.length} фото`);

    const image = document.createElement('img');
    image.src = session.cover;
    image.alt = session.title;
    image.loading = 'lazy';

    const caption = document.createElement('span');
    caption.className = 'photo-caption';
    const text = document.createElement('span');
    const count = document.createElement('small');
    const title = document.createElement('strong');
    count.textContent = `${session.photos.length} фото`;
    title.textContent = session.title;
    text.append(count, title);

    const arrow = document.createElement('b');
    arrow.className = 'arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '↗';
    caption.append(text, arrow);
    card.append(image, caption);
    card.addEventListener('click', () => openSession(session, card));
    grid.append(card);
  });
}

function openSession(session, card) {
  activeSession = session;
  activePhotoIndex = 0;
  opener = card;
  renderCurrentPhoto();
  viewer.hidden = false;
  viewer.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  closeButton.focus();
}

function renderCurrentPhoto() {
  const path = activeSession.photos[activePhotoIndex];
  viewerImage.src = path;
  viewerImage.alt = `${activeSession.title} — фото ${activePhotoIndex + 1}`;
  viewerTitle.textContent = activeSession.title;
  viewerCount.textContent = `${activePhotoIndex + 1} / ${activeSession.photos.length}`;
  downloadLink.href = path;
  downloadLink.download = path.split('/').pop();
}

function changePhoto(offset) {
  if (!activeSession) return;
  activePhotoIndex = (activePhotoIndex + offset + activeSession.photos.length) % activeSession.photos.length;
  renderCurrentPhoto();
}

function closeViewer() {
  viewer.hidden = true;
  viewer.setAttribute('aria-hidden', 'true');
  viewerImage.removeAttribute('src');
  document.body.style.overflow = '';
  activeSession = null;
  if (opener) opener.focus();
}

closeButton.addEventListener('click', closeViewer);
previousButton.addEventListener('click', () => changePhoto(-1));
nextButton.addEventListener('click', () => changePhoto(1));
viewer.addEventListener('click', (event) => {
  if (event.target === viewer) closeViewer();
});
document.addEventListener('keydown', (event) => {
  if (viewer.hidden) return;
  if (event.key === 'Escape') closeViewer();
  if (event.key === 'ArrowLeft') changePhoto(-1);
  if (event.key === 'ArrowRight') changePhoto(1);
});
