// "Try it on this computer": one page with the shared screen in a frame and
// virtual phones beside it, so a visitor can test the apps alone. Each phone
// is the normal phone page with its own stored id (?as=a, ?as=b, ...), so the
// room sees separate phones. Same origin, so this page can read the room code.
const APPS = { 'spirit-board': 'Spirit Board', 'possessed-talk': 'Possessed Talk' };
const MAX_PHONES = 4;
const $ = (id) => document.getElementById(id);
const asked = new URLSearchParams(location.search).get('app');
const app = Object.hasOwn(APPS, asked) ? asked : 'spirit-board';
for (const [id, link] of [['spirit-board', $('linkBoard')], ['possessed-talk', $('linkTalk')]]) {
  if (id === app) link.setAttribute('aria-current', 'page');
}
document.title = `POSSESSED: try ${APPS[app]} on one computer`;
$('screen').src = `/apps/${app}/`;
let room = null;
let phones = 0;
// The screen page shows its room code in #room once the server answers.
function readRoom() {
  try {
    const t = $('screen').contentDocument?.getElementById('room')?.textContent ?? '';
    return /^[A-HJ-NP-Z]{4}$/.test(t) ? t : null;
  } catch {
    return null;
  }
}
const poll = setInterval(() => {
  const code = readRoom();
  if (!code) return;
  clearInterval(poll);
  room = code;
  $('status').textContent = `Room ${room}. Add a virtual phone to join it.`;
  $('addPhone').disabled = false;
  addPhone();
}, 200);
function addPhone() {
  if (!room || phones >= MAX_PHONES) return;
  const label = String.fromCharCode(97 + phones); // a, b, c, d
  phones++;
  const box = document.createElement('div');
  box.className = 'phone';
  const title = document.createElement('p');
  title.className = 'phone-label';
  title.textContent = `Phone ${label.toUpperCase()}`;
  const frame = document.createElement('iframe');
  frame.title = `Virtual phone ${label.toUpperCase()}`;
  frame.src = `/join?room=${room}&as=${label}`;
  // Skip the start screen: a desktop browser has no tilt, so use touch controls.
  frame.addEventListener('load', () => {
    try {
      frame.contentDocument.getElementById('goTouch')?.click();
    } catch {
      // the phone page still works with one tap
    }
  });
  box.append(title, frame);
  $('phones').append(box);
  $('addPhone').disabled = phones >= MAX_PHONES;
  $('status').textContent = `Room ${room}. ${phones} virtual ${phones === 1 ? 'phone' : 'phones'} joined.`;
}
$('addPhone').addEventListener('click', addPhone);
