'use strict';

const firebaseConfig = {
  apiKey: "AIzaSyCYBoumkb22YWN3TmRwpmX04N_9RXAL6KM",
  authDomain: "appartement-strasbourg.firebaseapp.com",
  projectId: "appartement-strasbourg",
  storageBucket: "appartement-strasbourg.firebasestorage.app",
  messagingSenderId: "682575059640",
  appId: "1:682575059640:web:563db103234e538654724d"
};

const colorPalette = [
  '#FFCDD2', '#F8BBD0', '#E1BEE7', '#D1C4E9', '#C5CAE9',
  '#BBDEFB', '#B3E5FC', '#B2DFDB', '#C8E6C9', '#DCEDC8',
  '#F0F4C3', '#FFF9C4', '#FFECB3', '#FFE0B2', '#FFCCBC'
];

firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.firestore();

const state = {
  authUser: null,
  profile: null,
  users: [],
  reservations: [],
  currentMonth: new Date(),
  selectedColor: '',
  unsubscribers: []
};

const $ = (id) => document.getElementById(id);
const isParent = () => state.profile?.role === 'parent';

function setMessage(id, text = '', type = '') {
  const el = $(id);
  if (!el) return;
  el.textContent = text;
  el.className = `message ${type}`.trim();
}

function initials(name = '') {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || '?';
}

function paintAvatar(el, user) {
  if (!el || !user) return;
  el.textContent = initials(user.name);
  el.style.backgroundColor = user.color || '#E1BEE7';
  el.style.backgroundImage = '';
  if (user.photo && /^https:\/\//i.test(user.photo)) {
    el.textContent = '';
    el.style.backgroundImage = `url("${user.photo.replaceAll('"', '%22')}")`;
  }
}

function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDate(value) {
  if (!value) return '';
  const [year, month, day] = value.split('-');
  return `${day}/${month}/${year}`;
}

function stopListeners() {
  state.unsubscribers.forEach((unsubscribe) => unsubscribe());
  state.unsubscribers = [];
}

function showLogin(message = '') {
  stopListeners();
  state.authUser = null;
  state.profile = null;
  state.users = [];
  state.reservations = [];
  $('login-screen').hidden = false;
  $('main-header').hidden = true;
  $('app').hidden = true;
  $('main-nav').hidden = true;
  closeModal();
  if (message) setMessage('login-message', message, 'error');
}

function showApp() {
  $('login-screen').hidden = true;
  $('main-header').hidden = false;
  $('app').hidden = false;
  $('main-nav').hidden = false;
  updateChrome();
  showScreen('calendar');
}

function updateChrome() {
  paintAvatar($('header-avatar'), state.profile);
  $('nav-requests').hidden = !isParent();
  $('nav-stats').hidden = !isParent();
  $('infos-buttons').hidden = !isParent();

  const pending = state.reservations.filter((r) => r.status === 'pending').length;
  const badge = $('requests-badge');
  badge.textContent = String(pending);
  badge.hidden = !isParent() || pending === 0;
}

function showScreen(screenId) {
  if ((screenId === 'requests' || screenId === 'stats') && !isParent()) screenId = 'calendar';

  document.querySelectorAll('.screen-content').forEach((screen) => {
    screen.hidden = screen.id !== `${screenId}-screen`;
  });
  document.querySelectorAll('.nav-item').forEach((button) => {
    const active = button.dataset.target === screenId;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });

  const titles = {
    calendar: '📅 Planning',
    requests: '📨 Demandes',
    stats: '📊 Statistiques',
    infos: '💡 Infos pratiques',
    profile: '👤 Mon profil'
  };
  $('header-title').textContent = titles[screenId] || 'Appartement Strasbourg';

  if (screenId === 'calendar') renderCalendar();
  if (screenId === 'requests') renderPendingRequests();
  if (screenId === 'stats') renderStats();
  if (screenId === 'infos') loadInfos();
  if (screenId === 'profile') loadProfileForm();
}

function startListeners() {
  stopListeners();

  state.unsubscribers.push(
    db.collection('users').onSnapshot((snapshot) => {
      state.users = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
      const mine = state.users.find((user) => user.id === state.authUser.uid);
      if (mine) state.profile = { id: mine.id, ...mine };
      updateChrome();
      renderCalendar();
      renderStats();
    }, () => setMessage('calendar-message', 'Impossible de charger les profils.', 'error'))
  );

  state.unsubscribers.push(
    db.collection('reservations').onSnapshot((snapshot) => {
      state.reservations = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
      updateChrome();
      renderCalendar();
      renderPendingRequests();
      renderStats();
    }, () => setMessage('calendar-message', 'Impossible de charger les réservations.', 'error'))
  );
}

auth.onAuthStateChanged(async (user) => {
  if (!user) {
    showLogin();
    return;
  }

  try {
    const profileDoc = await db.collection('users').doc(user.uid).get();
    if (!profileDoc.exists) {
      await auth.signOut();
      showLogin('Compte connecté, mais profil familial introuvable. Demande à un parent de créer ton profil.');
      return;
    }
    state.authUser = user;
    state.profile = { id: profileDoc.id, ...profileDoc.data() };
    showApp();
    startListeners();
  } catch (error) {
    console.error(error);
    showLogin('Impossible de charger ton profil. Réessaie dans un instant.');
  }
});

$('login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = $('login-button');
  button.disabled = true;
  setMessage('login-message', 'Connexion…');
  try {
    await auth.signInWithEmailAndPassword(
      $('login-email').value.trim(),
      $('login-password').value
    );
    $('login-password').value = '';
    setMessage('login-message');
  } catch (error) {
    console.error(error);
    setMessage('login-message', 'Adresse e-mail ou mot de passe incorrect.', 'error');
  } finally {
    button.disabled = false;
  }
});

$('reset-password').addEventListener('click', async () => {
  const email = $('login-email').value.trim();
  if (!email) {
    setMessage('login-message', 'Écris d’abord ton adresse e-mail.', 'error');
    return;
  }
  try {
    await auth.sendPasswordResetEmail(email);
    setMessage('login-message', 'Si ce compte existe, un e-mail de réinitialisation vient d’être envoyé.', 'success');
  } catch (error) {
    console.error(error);
    setMessage('login-message', 'Impossible d’envoyer l’e-mail de réinitialisation.', 'error');
  }
});

$('logout').addEventListener('click', () => auth.signOut());
$('header-profile').addEventListener('click', () => showScreen('profile'));
document.querySelectorAll('.nav-item').forEach((button) => {
  button.addEventListener('click', () => showScreen(button.dataset.target));
});
$('previous-month').addEventListener('click', () => changeMonth(-1));
$('next-month').addEventListener('click', () => changeMonth(1));
$('new-reservation').addEventListener('click', () => openBookingModal(localDateString()));

function changeMonth(delta) {
  state.currentMonth.setMonth(state.currentMonth.getMonth() + delta);
  renderCalendar();
}

function renderCalendar() {
  const grid = $('calendar-grid');
  if (!grid || !state.profile) return;
  grid.replaceChildren();

  $('current-month').textContent = state.currentMonth.toLocaleDateString('fr-FR', {
    month: 'long', year: 'numeric'
  });

  ['L', 'M', 'M', 'J', 'V', 'S', 'D'].forEach((day) => {
    const header = document.createElement('div');
    header.className = 'calendar-day header';
    header.textContent = day;
    grid.appendChild(header);
  });

  const year = state.currentMonth.getFullYear();
  const month = state.currentMonth.getMonth();
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  let startOffset = firstDay.getDay() - 1;
  if (startOffset === -1) startOffset = 6;

  for (let i = 0; i < startOffset; i += 1) {
    const empty = document.createElement('div');
    empty.className = 'calendar-day other-month';
    grid.appendChild(empty);
  }

  for (let day = 1; day <= lastDay.getDate(); day += 1) {
    const date = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const dayReservations = state.reservations.filter((r) => date >= r.startDate && date <= r.endDate);
    const approved = dayReservations.find((r) => r.status === 'approved');
    const pending = dayReservations.find((r) => r.status === 'pending');
    const shown = approved || pending;

    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'calendar-day';

    const number = document.createElement('span');
    number.className = 'day-number';
    number.textContent = String(day);
    cell.appendChild(number);

    if (shown) {
      const owner = state.users.find((user) => user.id === shown.userId);
      cell.classList.add(approved ? 'reserved' : 'pending');
      if (approved && owner?.color) cell.style.backgroundColor = owner.color;

      const name = document.createElement('span');
      name.className = 'day-name';
      name.textContent = shown.userName || owner?.name || '';
      cell.appendChild(name);

      if (pending && !approved) {
        const status = document.createElement('span');
        status.className = 'day-status';
        status.textContent = '⏳';
        cell.appendChild(status);
      }

      cell.setAttribute('aria-label', `${formatDate(date)} — ${approved ? 'réservé' : 'en attente'} par ${shown.userName || ''}`);
      cell.addEventListener('click', () => {
        if (isParent()) openBookingModal(null, shown);
        else setMessage('calendar-message', `${approved ? 'Réservé' : 'En attente'} : ${shown.userName || ''} du ${formatDate(shown.startDate)} au ${formatDate(shown.endDate)}.`);
      });
    } else {
      cell.setAttribute('aria-label', `${formatDate(date)} — libre, créer une demande`);
      cell.addEventListener('click', () => openBookingModal(date));
    }

    grid.appendChild(cell);
  }
}
function openBookingModal(dateValue = null, existing = null) {
  if (!state.profile) return;
  $('res-id').value = existing?.id || '';
  $('res-start').value = existing?.startDate || dateValue || localDateString();
  $('res-end').value = existing?.endDate || dateValue || localDateString();
  $('modal-title').textContent = existing
    ? `Réservation de ${existing.userName || ''}`
    : (isParent() ? 'Bloquer une date' : 'Faire une demande');
  $('delete-reservation').hidden = !existing;
  setMessage('reservation-message');
  $('reservation-modal').hidden = false;
  $('res-start').focus();
}

function closeModal() {
  $('reservation-modal').hidden = true;
}

$('close-modal').addEventListener('click', closeModal);
$('reservation-modal').addEventListener('click', (event) => {
  if (event.target.id === 'reservation-modal') closeModal();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !$('reservation-modal').hidden) closeModal();
});

$('reservation-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const id = $('res-id').value;
  const startDate = $('res-start').value;
  const endDate = $('res-end').value;

  if (!startDate || !endDate || startDate > endDate) {
    setMessage('reservation-message', 'Dates invalides.', 'error');
    return;
  }

  const existing = state.reservations.find((r) => r.id === id);
  const conflict = state.reservations.find((r) =>
    r.id !== id &&
    r.status === 'approved' &&
    startDate <= r.endDate &&
    endDate >= r.startDate
  );
  if (conflict) {
    setMessage('reservation-message', `Conflit avec la réservation de ${conflict.userName || 'quelqu’un'}.`, 'error');
    return;
  }

  const data = {
    startDate,
    endDate,
    userId: existing?.userId || state.authUser.uid,
    userName: existing?.userName || state.profile.name,
    status: isParent() ? 'approved' : 'pending',
    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
  };

  try {
    if (id) {
      await db.collection('reservations').doc(id).update(data);
    } else {
      const reservationRef = await db.collection('reservations').add({
        ...data,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });

      if (data.status === 'pending') {
        const parents = state.users.filter((user) => user.role === 'parent' && user.email && user.notifyOnReservation === true);
        if (parents.length) {
          await db.collection('mail').add({
            to: parents.map((user) => user.email),
            message: {
              subject: `Nouvelle demande de réservation - ${data.userName}`,
              text: [
                'Bonjour,',
                '',
                `${data.userName} a fait une demande de réservation pour l’appartement de Strasbourg.`,
                `Dates : du ${formatDateFr(data.startDate)} au ${formatDateFr(data.endDate)}.`,
                '',
                'Vous pouvez valider ou refuser la demande ici :',
                'https://jallew.github.io/app-famille/',
                '',
                'À bientôt,',
                'Appartement Strasbourg'
              ].join('\n')
            },
            reservationId: reservationRef.id,
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
          });
        }
      }
    }
    closeModal();
    setMessage('calendar-message', isParent() ? 'Réservation enregistrée.' : 'Demande envoyée.', 'success');
  } catch (error) {
    console.error(error);
    setMessage('reservation-message', 'Enregistrement impossible. Vérifie ta connexion ou tes droits.', 'error');
  }
});

$('delete-reservation').addEventListener('click', async () => {
  const id = $('res-id').value;
  if (!id || !confirm('Supprimer cette réservation ?')) return;
  try {
    await db.collection('reservations').doc(id).delete();
    closeModal();
    setMessage('calendar-message', 'Réservation supprimée.', 'success');
  } catch (error) {
    console.error(error);
    setMessage('reservation-message', 'Suppression impossible.', 'error');
  }
});

function renderPendingRequests() {
  const container = $('pending-requests');
  if (!container || !isParent()) return;
  container.replaceChildren();

  const pending = state.reservations
    .filter((r) => r.status === 'pending')
    .sort((a, b) => a.startDate.localeCompare(b.startDate));

  if (pending.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'Aucune demande en attente';
    container.appendChild(empty);
    return;
  }

  pending.forEach((reservation) => {
    const card = document.createElement('article');
    card.className = 'request-card';

    const title = document.createElement('h3');
    title.textContent = `👤 ${reservation.userName || ''}`;
    const dates = document.createElement('p');
    dates.textContent = `📅 Du ${formatDate(reservation.startDate)} au ${formatDate(reservation.endDate)}`;

    const actions = document.createElement('div');
    actions.className = 'request-actions';

    const approve = document.createElement('button');
    approve.type = 'button';
    approve.className = 'btn-approve';
    approve.textContent = 'Accepter';
    approve.addEventListener('click', () => processRequest(reservation.id, true));

    const reject = document.createElement('button');
    reject.type = 'button';
    reject.className = 'btn-reject';
    reject.textContent = 'Refuser';
    reject.addEventListener('click', () => processRequest(reservation.id, false));

    actions.append(approve, reject);
    card.append(title, dates, actions);
    container.appendChild(card);
  });
}

async function processRequest(id, approved) {
  try {
    if (approved) {
      await db.collection('reservations').doc(id).update({
        status: 'approved',
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      });
    } else if (confirm('Refuser et supprimer cette demande ?')) {
      await db.collection('reservations').doc(id).delete();
    }
  } catch (error) {
    console.error(error);
    alert('Action impossible. Vérifie ta connexion ou tes droits.');
  }
}
function formatDateFr(dateString) {
  return new Date(`${dateString}T12:00:00`).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
}
function nightsBetween(startDate, endDate) {
  const start = new Date(`${startDate}T12:00:00`);
  const end = new Date(`${endDate}T12:00:00`);
  return Math.max(0, Math.round((end - start) / 86400000));
}

function nightsInYear(startDate, endDate, year) {
  const start = startDate < `${year}-01-01` ? `${year}-01-01` : startDate;
  const end = endDate > `${year + 1}-01-01` ? `${year + 1}-01-01` : endDate;
  return nightsBetween(start, end);
}

function renderStats() {
  const container = $('stats-container');
  if (!container || !isParent()) return;
  container.replaceChildren();

  const statsYear = new Date().getFullYear();
  const totals = new Map();
  const addTotal = (key, nights) => totals.set(key, (totals.get(key) || 0) + nights);

  state.reservations
    .filter((r) => r.status === 'approved')
    .forEach((r) => {
      const nights = nightsInYear(r.startDate, r.endDate, statsYear);
      if (nights === 0) return;
      if (r.userId) addTotal(`id:${r.userId}`, nights);
      if (r.userName) addTotal(`name:${r.userName.trim().toLowerCase()}`, nights);
    });

  const rowsByKey = new Map();
  state.users.forEach((user) => {
    const byId = totals.get(`id:${user.id}`) || 0;
    const byName = user.name ? (totals.get(`name:${user.name.trim().toLowerCase()}`) || 0) : 0;
    rowsByKey.set(user.id, { user, nights: Math.max(byId, byName) });
  });

  // Anciennes réservations : le propriétaire peut exister dans l'agenda
  // sans profil actuel, ou avec un ancien userId. On l'affiche quand même.
  state.reservations
    .filter((r) => r.status === 'approved' && r.userName)
    .forEach((r) => {
      const alreadyShown = [...rowsByKey.values()].some(({ user }) =>
        user.id === r.userId ||
        (user.name && user.name.trim().toLowerCase() === r.userName.trim().toLowerCase())
      );
      if (!alreadyShown) {
        const key = `legacy:${r.userName.trim().toLowerCase()}`;
        rowsByKey.set(key, {
          user: { id: key, name: r.userName, color: '#E0E0E0', photo: '' },
          nights: totals.get(`name:${r.userName.trim().toLowerCase()}`) || 0
        });
      }
    });

  const rows = [...rowsByKey.values()].sort((a, b) => b.nights - a.nights);
  const max = Math.max(1, ...rows.map((row) => row.nights));

  const title = document.createElement('h2');
  title.textContent = `Classement des réservations ${statsYear}`;
  container.appendChild(title);

  if (rows.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'Aucune réservation pour le moment';
    container.appendChild(empty);
    return;
  }

  rows.forEach(({ user, nights }) => {
    const card = document.createElement('article');
    card.className = 'stat-card';
    const avatar = document.createElement('span');
    avatar.className = 'avatar';
    paintAvatar(avatar, user);

    const info = document.createElement('div');
    info.className = 'stat-info';
    const name = document.createElement('strong');
    name.textContent = user.name || '';
    const count = document.createElement('div');
    count.textContent = `${nights} nuit(s) réservée(s)`;
    const barBg = document.createElement('div');
    barBg.className = 'stat-bar-bg';
    const bar = document.createElement('div');
    bar.className = 'stat-bar-fill';
    bar.style.width = `${(nights / max) * 100}%`;
    bar.style.backgroundColor = user.color || '#ccc';
    barBg.appendChild(bar);
    info.append(name, count, barBg);
    card.append(avatar, info);
    container.appendChild(card);
  });
}

async function loadInfos() {
  try {
    const doc = await db.collection('infos').doc('general').get();
    $('infos-content').value = doc.exists ? (doc.data().text || '') : '';
    setMessage('infos-message');
  } catch (error) {
    console.error(error);
    setMessage('infos-message', 'Impossible de charger les infos pratiques.', 'error');
  }
}

$('edit-infos').addEventListener('click', () => {
  $('infos-content').readOnly = false;
  $('infos-content').focus();
  $('edit-infos').hidden = true;
  $('save-infos').hidden = false;
});

$('save-infos').addEventListener('click', async () => {
  try {
    await db.collection('infos').doc('general').set({
      text: $('infos-content').value,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedBy: state.authUser.uid
    }, { merge: true });
    $('infos-content').readOnly = true;
    $('edit-infos').hidden = false;
    $('save-infos').hidden = true;
    setMessage('infos-message', 'Infos enregistrées.', 'success');
  } catch (error) {
    console.error(error);
    setMessage('infos-message', 'Enregistrement impossible.', 'error');
  }
});

function renderColorPicker(selectedColor) {
  const container = $('color-picker');
  container.replaceChildren();
  state.selectedColor = selectedColor || colorPalette[2];

  colorPalette.forEach((color) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `color-option${color === state.selectedColor ? ' selected' : ''}`;
    button.style.backgroundColor = color;
    button.setAttribute('aria-label', `Choisir la couleur ${color}`);
    button.setAttribute('aria-pressed', String(color === state.selectedColor));
    button.addEventListener('click', () => renderColorPicker(color));
    container.appendChild(button);
  });
}

function loadProfileForm() {
  if (!state.profile) return;
  $('profile-name').value = state.profile.name || '';
  $('profile-email').value = state.authUser.email || state.profile.email || '';
  $('profile-photo-url').value = state.profile.photo || '';
  paintAvatar($('profile-avatar'), state.profile);
  renderColorPicker(state.profile.color);
  setMessage('profile-message');
}

$('profile-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const name = $('profile-name').value.trim();
  const photo = $('profile-photo-url').value.trim();

  if (!name) {
    setMessage('profile-message', 'Le nom est obligatoire.', 'error');
    return;
  }
  if (photo && !/^https:\/\//i.test(photo)) {
    setMessage('profile-message', 'La photo doit utiliser une URL HTTPS.', 'error');
    return;
  }

  try {
    await db.collection('users').doc(state.authUser.uid).update({
      name,
      photo,
      color: state.selectedColor,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    state.profile = { ...state.profile, name, photo, color: state.selectedColor };
    paintAvatar($('profile-avatar'), state.profile);
    updateChrome();
    setMessage('profile-message', 'Profil mis à jour.', 'success');
  } catch (error) {
    console.error(error);
    setMessage('profile-message', 'Mise à jour impossible.', 'error');
  }
});


$('password-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const currentPassword = $('current-password').value;
  const newPassword = $('new-password').value;
  try {
    const credential = firebase.auth.EmailAuthProvider.credential(state.authUser.email, currentPassword);
    await state.authUser.reauthenticateWithCredential(credential);
    await state.authUser.updatePassword(newPassword);
    event.target.reset();
    setMessage('password-message', 'Mot de passe changé.', 'success');
  } catch (error) {
    console.error(error);
    setMessage('password-message', 'Changement impossible : vérifie le mot de passe actuel.', 'error');
  }
});

