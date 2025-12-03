/* app.js - full app logic */
let current = new Date();
let user = null;
let notifyEnabled = false;
let checkInterval = null;

// DOM
const monthYear = document.getElementById('monthYear');
const daysEl = document.getElementById('days');
const prevBtn = document.getElementById('prev');
const nextBtn = document.getElementById('next');
const dayModal = document.getElementById('dayModal');
const closeModal = document.getElementById('closeModal');
const modalDateTitle = document.getElementById('modalDateTitle');
const eventsList = document.getElementById('eventsList');
const eventForm = document.getElementById('eventForm');
const evTitle = document.getElementById('evTitle');
const evTime = document.getElementById('evTime');
const evDesc = document.getElementById('evDesc');
const clearEvents = document.getElementById('clearEvents');
const upcomingList = document.getElementById('upcomingList');

const themeToggle = document.getElementById('themeToggle');
const notifyToggle = document.getElementById('notifyToggle');
const btnLogin = document.getElementById('btnLogin');
const userArea = document.getElementById('userArea');

const authModal = document.getElementById('authModal');
const closeAuth = document.getElementById('closeAuth');
const loginBtn = document.getElementById('loginBtn');
const registerBtn = document.getElementById('registerBtn');
const authEmail = document.getElementById('authEmail');
const authPass = document.getElementById('authPass');

let selectedDateStr = ''; // YYYY-MM-DD

/* ---------- Helpers ---------- */
function formatMonthYear(d){ return d.toLocaleString('default',{month:'long', year:'numeric'}); }
function ymd(year, month, day){ return `${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`; }
function parseYmd(s){ let [y,m,d]=s.split('-'); return new Date(Number(y),Number(m)-1,Number(d)); }

/* ---------- Auth ---------- */
btnLogin.addEventListener('click', ()=> authModal.classList.remove('hidden'));
closeAuth.addEventListener('click', ()=> authModal.classList.add('hidden'));
loginBtn.addEventListener('click', async ()=>{
  try{
    await auth.signInWithEmailAndPassword(authEmail.value, authPass.value);
    authModal.classList.add('hidden');
  }catch(e){ alert('Login failed: '+e.message); }
});
registerBtn.addEventListener('click', async ()=>{
  try{
    await auth.createUserWithEmailAndPassword(authEmail.value, authPass.value);
    authModal.classList.add('hidden');
  }catch(e){ alert('Register failed: '+e.message); }
});
document.getElementById('closeModal').addEventListener('click', ()=> dayModal.classList.add('hidden'));

/* Auth state listener */
auth.onAuthStateChanged(async (u)=>{
  user = u;
  if(user){
    userArea.innerHTML = `
      <span>${user.email}</span>
      <button id="btnSignOut">Sign out</button>
    `;
    document.getElementById('btnSignOut').addEventListener('click', ()=> auth.signOut());
    // Start app
    loadCalendar();
    subscribeToEvents();
  }else{
    userArea.innerHTML = `<button id="btnLogin">Log in</button>`;
    document.getElementById('btnLogin').addEventListener('click', ()=> authModal.classList.remove('hidden'));
    // Clear calendar and upcoming
    daysEl.innerHTML = '';
    upcomingList.innerHTML = '';
    if(checkInterval){ clearInterval(checkInterval); checkInterval=null; }
  }
});

/* ---------- Calendar Rendering ---------- */
function loadCalendar(){
  const year = current.getFullYear(), month = current.getMonth();
  monthYear.textContent = formatMonthYear(current);
  daysEl.innerHTML = '';

  // first day index
  const firstDayIdx = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month+1, 0).getDate();

  // blank placeholders
  for(let i=0;i<firstDayIdx;i++) daysEl.appendChild(createEmptyCell());

  // fetch events for month from Firestore if user
  const start = ymd(year, month+1, 1);
  const end = ymd(year, month+1, daysInMonth);

  // We'll render days and then populate event counts (subscribeToEvents handles updates)
  for(let d=1; d<=daysInMonth; d++){
    const dateStr = ymd(year, month+1, d);
    const cell = document.createElement('div');
    cell.className = 'day';
    if(new Date().toDateString() === new Date(year, month, d).toDateString()) cell.classList.add('today');

    const dayNum = document.createElement('div');
    dayNum.textContent = d;
    cell.appendChild(dayNum);

    const badge = document.createElement('div');
    badge.className = 'badge';
    badge.style.display = 'none';
    cell.appendChild(badge);

    const preview = document.createElement('div');
    preview.className = 'events-preview';
    cell.appendChild(preview);

    cell.addEventListener('click', ()=> openDayModal(dateStr));
    cell.dataset.date = dateStr;
    daysEl.appendChild(cell);
  }
}

/* create empty cell stub */
function createEmptyCell(){
  const el = document.createElement('div');
  el.className = 'empty';
  return el;
}

/* ---------- Firestore Sync ---------- */
/* subscribeToEvents: listens to user's events and updates UI in realtime */
let unsubscribe = null;
function subscribeToEvents(){
  if(!user) return;
  if(unsubscribe) unsubscribe();
  const eventsRef = db.collection('users').doc(user.uid).collection('events');

  // listen to all user's events (for simplicity). For large apps, query per month.
  unsubscribe = eventsRef.orderBy('date').onSnapshot(snapshot=>{
    const eventsByDate = {};
    snapshot.forEach(doc=>{
      const data = doc.data();
      const id = doc.id;
      const date = data.date; // YYYY-MM-DD
      if(!eventsByDate[date]) eventsByDate[date] = [];
      eventsByDate[date].push({ id, ...data });
    });

    // Update calendar cells
    document.querySelectorAll('.day').forEach(cell=>{
      const date = cell.dataset.date;
      const badge = cell.querySelector('.badge');
      const preview = cell.querySelector('.events-preview');
      const list = eventsByDate[date] || [];
      if(list.length>0){
        badge.style.display = 'inline-block';
        badge.textContent = list.length;
        preview.textContent = list.slice(0,2).map(e=> (e.time? e.time+' ' : '') + e.title ).join(' · ');
      }else{
        badge.style.display = 'none';
        preview.textContent = '';
      }
    });

    // Update upcoming list (next 10 upcoming)
    const allEvents = [];
    snapshot.forEach(doc=>{
      allEvents.push({ id: doc.id, ...doc.data() });
    });
    allEvents.sort((a,b)=> (a.date + (a.time||'')) > (b.date + (b.time||'')) ? 1 : -1);
    upcomingList.innerHTML = '';
    allEvents.slice(0,10).forEach(ev=>{
      const li = document.createElement('li');
      li.textContent = `${ev.date} ${ev.time?ev.time+' ' : ''} — ${ev.title}`;
      upcomingList.appendChild(li);
    });

    // store last snapshot locally for modal use
    window._eventsCache = eventsByDate;
  });
}

/* ---------- Day Modal / CRUD ---------- */
function openDayModal(dateStr){
  selectedDateStr = dateStr;
  modalDateTitle.textContent = dateStr;
  renderEventsList();
  dayModal.classList.remove('hidden');
}

function renderEventsList(){
  const eventsOnDay = (window._eventsCache && window._eventsCache[selectedDateStr]) || [];
  eventsList.innerHTML = '';
  if(eventsOnDay.length===0) eventsList.innerHTML = '<p class="small">No events on this day.</p>';
  eventsOnDay.forEach(ev=>{
    const block = document.createElement('div');
    block.className = 'eventBlock';
    block.innerHTML = `
      <strong>${ev.time? ev.time+' — ' : ''}${ev.title}</strong>
      <p class="small">${ev.description || ''}</p>
      <div style="text-align:right;margin-top:6px">
        <button data-id="${ev.id}" class="editBtn">Edit</button>
        <button data-id="${ev.id}" class="delBtn">Delete</button>
      </div>
    `;
    eventsList.appendChild(block);
  });

  // attach deletes
  eventsList.querySelectorAll('.delBtn').forEach(b=>{
    b.addEventListener('click', async (e)=>{
      const id = e.currentTarget.dataset.id;
      if(!confirm('Delete this event?')) return;
      await db.collection('users').doc(user.uid).collection('events').doc(id).delete();
    });
  });

  eventsList.querySelectorAll('.editBtn').forEach(b=>{
    b.addEventListener('click', (e)=>{
      const id = e.currentTarget.dataset.id;
      const eventsOnDay = window._eventsCache[selectedDateStr] || [];
      const ev = eventsOnDay.find(x=>x.id===id);
      if(ev){
        evTitle.value = ev.title;
        evTime.value = ev.time || '';
        evDesc.value = ev.description || '';
        // when saved we will update existing doc instead of create
        eventForm.dataset.editId = id;
      }
    });
  });
}

/* Add / Update event */
eventForm.addEventListener('submit', async (ev)=>{
  ev.preventDefault();
  if(!user){ alert('Please login to save events'); return; }
  const data = {
    title: evTitle.value,
    time: evTime.value || null,
    description: evDesc.value || '',
    date: selectedDateStr,
    updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
    createdAt: firebase.firestore.FieldValue.serverTimestamp()
  };
  const col = db.collection('users').doc(user.uid).collection('events');
  try{
    if(eventForm.dataset.editId){
      await col.doc(eventForm.dataset.editId).update(data);
      delete eventForm.dataset.editId;
    } else {
      await col.add(data);
    }
    evTitle.value = ''; evTime.value = ''; evDesc.value = '';
    renderEventsList();
  }catch(e){ console.error(e); alert('Save failed: '+e.message); }
});

/* Clear events on this day */
clearEvents.addEventListener('click', async ()=>{
  if(!confirm('Delete all events on this date?')) return;
  const eventsOnDay = (window._eventsCache && window._eventsCache[selectedDateStr]) || [];
  for(const ev of eventsOnDay){
    await db.collection('users').doc(user.uid).collection('events').doc(ev.id).delete();
  }
});

/* ---------- Month nav ---------- */
prevBtn.addEventListener('click', ()=> { current.setMonth(current.getMonth()-1); loadCalendar(); });
nextBtn.addEventListener('click', ()=> { current.setMonth(current.getMonth()+1); loadCalendar(); });

/* ---------- Theme toggle ---------- */
themeToggle.addEventListener('click', ()=>{
  const now = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', now);
  localStorage.setItem('theme', now);
});
(function(){
  const saved = localStorage.getItem('theme') || (window.matchMedia && window.matchMedia('(prefers-color-scheme:light)').matches ? 'light' : 'dark');
  document.documentElement.setAttribute('data-theme', saved);
})();

/* ---------- Notifications ---------- */
notifyToggle.addEventListener('click', async ()=>{
  if(!("Notification" in window)){ alert('Notifications not supported'); return; }
  if(Notification.permission !== 'granted'){
    const p = await Notification.requestPermission();
    if(p !== 'granted') { alert('Enable notifications in browser'); return; }
  }
  notifyEnabled = !notifyEnabled;
  notifyToggle.style.opacity = notifyEnabled ? '1' : '0.6';
  localStorage.setItem('notify', notifyEnabled ? '1' : '0');
  setupChecker();
});
(function(){ notifyEnabled = localStorage.getItem('notify') === '1'; notifyToggle.style.opacity = notifyEnabled ? '1' : '0.6'; })();

function setupChecker(){
  if(checkInterval) clearInterval(checkInterval);
  if(notifyEnabled && user){
    checkInterval = setInterval(checkForDueEvents, 60*1000); // every minute
    checkForDueEvents(); // immediate
  }
}

async function checkForDueEvents(){
  if(!user) return;
  // fetch events for today +/- 0 mins, small efficient query:
  const today = new Date();
  const dateStr = ymd(today.getFullYear(), today.getMonth()+1, today.getDate());
  const snap = await db.collection('users').doc(user.uid).collection('events').where('date','==',dateStr).get();
  const nowHHMM = `${String(today.getHours()).padStart(2,'0')}:${String(today.getMinutes()).padStart(2,'0')}`;
  snap.forEach(doc=>{
    const ev = doc.data();
    if(ev.time && ev.time === nowHHMM){
      // show notification
      new Notification('Event now', { body: `${ev.time} — ${ev.title}` });
    }
  });
}

/* ---------- Export / Import ---------- */
document.getElementById('exportBtn').addEventListener('click', async ()=>{
  if(!user){ alert('Login to export'); return; }
  const snap = await db.collection('users').doc(user.uid).collection('events').get();
  const arr = [];
  snap.forEach(d=> arr.push({ id: d.id, ...d.data() }));
  const blob = new Blob([JSON.stringify(arr, null, 2)], {type:'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = 'calendar-export.json'; a.click();
  URL.revokeObjectURL(url);
});
document.getElementById('importBtn').addEventListener('click', ()=> document.getElementById('importFile').click());
document.getElementById('importFile').addEventListener('change', async (e)=>{
  const f = e.target.files[0];
  if(!f) return;
  const txt = await f.text();
  let arr;
  try{ arr = JSON.parse(txt); }catch(e){ alert('Invalid JSON'); return; }
  if(!user) return alert('Login to import');
  const col = db.collection('users').doc(user.uid).collection('events');
  for(const ev of arr){
    const data = { title: ev.title || ev.name || 'Untitled', time: ev.time || null, description: ev.description || '', date: ev.date };
    await col.add(data);
  }
  alert('Imported ' + (arr.length||0) + ' events');
});

/* ---------- Initial load ---------- */
loadCalendar();

/* When auth changes, start/stop notification checker */
auth.onAuthStateChanged(u=>{
  if(u && notifyEnabled) setupChecker();
  else { if(checkInterval){ clearInterval(checkInterval); checkInterval=null; } }
});
