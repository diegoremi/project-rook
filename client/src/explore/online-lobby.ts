import { OnlineRoom, type Connection } from './online-room';
import { uuid, type Join } from './room-protocol';
import './online.css';

const ROOM = 'project-rook.duo.';
const LAST = ROOM + 'last';
const notices = {
  expired: 'Esta partida ya no está disponible. Pide otra invitación.',
  full: 'Esta partida ya tiene dos jugadores. Si ya jugaste, vuelve con el mismo navegador.',
  invalid: 'El enlace no es válido. Pide al anfitrión que copie la invitación completa.',
  replaced: 'Abriste esta partida en otra pestaña.',
  unavailable: 'No pudimos conectar con la sala. Revisa tu conexión e inténtalo de nuevo.',
  slow: 'Se enviaron demasiadas acciones. Espera un momento antes de volver a entrar.',
  retrying: 'Recuperando la conexión…',
  storage: 'Activa el almacenamiento del navegador para guardar tu acceso a la partida.',
};

function read(key: string) {
  const value = localStorage.getItem(key);
  return value && uuid(value) ? value : undefined;
}

function home() {
  history.replaceState(null, '', location.pathname);
  location.reload();
}

export function openLobby(start: (room: OnlineRoom) => void) {
  const modal = document.createElement('dialog');
  modal.id = 'lobby';
  modal.setAttribute('aria-labelledby', 'rook-title');
  modal.innerHTML = `
    <section>
      <div class="rook-mark">Project Rook</div>
      <h1 id="rook-title">Havenreach</h1>
      <div class="rook-scene" aria-hidden="true">
        <i class="rook-pillar"></i><i class="rook-gem"></i><i class="rook-arch"></i>
        <i class="rook-dragon"></i><i class="rook-priest"></i><i class="rook-knight"></i>
      </div>
      <p role="status">Partida privada para dos jugadores</p>
      <nav aria-label="Partida en línea"></nav>
    </section>`;
  modal.oncancel = (event) => event.preventDefault();
  // The game also listens at window level for combat and movement shortcuts.
  modal.onkeydown = (event) => event.stopPropagation();
  document.body.append(modal);
  const message = modal.querySelector('p')!;
  const actions = modal.querySelector('nav')!;
  const button = (label: string, run: () => void) => {
    const item = document.createElement('button');
    item.type = 'button';
    item.textContent = label;
    item.onclick = run;
    actions.append(item);
  };
  const show = (text: string) => {
    message.textContent = text;
    actions.replaceChildren();
    if (!modal.open) modal.showModal();
  };
  const fail = (reason: keyof typeof notices) => {
    show(notices[reason]);
    if (reason === 'unavailable' || reason === 'slow')
      button('Reintentar', () => location.reload());
    if (reason !== 'storage') button('Volver al inicio', home);
    else button('Reintentar', () => location.reload());
  };

  let active: OnlineRoom | undefined;
  let started = false;
  function connection(state: Connection) {
    if (state !== 'connected') return fail(state);
    if (!active) return;
    if (!started) {
      const fragment = '#sala=' + active.id;
      if (location.hash) history.replaceState(null, '', fragment);
      else history.pushState(null, '', fragment);
      try {
        localStorage.setItem(LAST, active.id);
      } catch {
        // The room URL and seat were already saved, only the shortcut is optional.
      }
      started = true;
      start(active);
    }
    modal.close();
  }

  function enter(id: string, create = false, invite?: string) {
    if (active) return;
    if (!uuid(id) || (invite !== undefined && !uuid(invite))) return fail('invalid');
    let join: Join;
    try {
      const saved = read(ROOM + id);
      if (!saved && !create && !invite) return fail('invalid');
      const token = saved ?? crypto.randomUUID();
      // Persist the private key *before* claiming the seat, even if the first
      // welcome packet is lost. The key is never part of a URL.
      localStorage.setItem(ROOM + id, token);
      join = { type: 'join', version: 1, token };
      if (create) join.create = true;
      if (invite) join.invite = invite;
    } catch {
      return fail('storage');
    }
    show(create ? 'Creando partida…' : 'Entrando a la partida…');
    button('Cancelar', home);
    active = new OnlineRoom(id, join, connection);
    active.connect();
  }

  const help = document.getElementById('duo-help')!;
  help.textContent = 'Dúo en línea';
  help.nextElementSibling!.innerHTML =
    'El anfitrión puede copiar la invitación antes de que entre el segundo jugador. Pulsa <kbd>P</kbd> para seguir a tu compañero, incluso por las escaleras. Vuelve con el mismo navegador para recuperar tu lugar.';
  help.nextElementSibling!.insertAdjacentHTML(
    'afterend',
    '<dt>Comunicación</dt><dd><kbd>Enter</kbd> abre el chat y envía mensajes. <kbd>Esc</kbd> lo cierra. En el mismo piso puedes susurrar a 2 casillas, hablar a 7 o gritar a 14. Si la sala admite voz, elige un modo en el micrófono. En modo pulsar, mantén <kbd>M</kbd> o toca y mantén el micrófono.</dd>',
  );
  document.getElementById('inventory-help')!.nextElementSibling!.innerHTML =
    '<kbd>B</kbd> abre tu equipo. Toca una pieza para equiparla o arrástrala a su casilla. Cada jugador tiene su propia armería. Los dos pueden recoger el botín.';
  const exit = document.createElement('button');
  exit.type = 'button';
  exit.id = 'rook-exit';
  exit.textContent = 'Salir al inicio';
  exit.onclick = home;
  document.querySelector('#guide form')!.append(exit);
  window.addEventListener('hashchange', () => location.reload());
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) location.reload();
  });

  if (location.hash) {
    const route = new URLSearchParams(location.hash.slice(1));
    enter(route.get('sala') ?? '', false, route.get('invitar') ?? undefined);
    return;
  }
  try {
    const last = read(LAST);
    if (last && read(ROOM + last)) button('Continuar', () => enter(last));
  } catch {
    return fail('storage');
  }
  button('Crear partida', () => enter(crypto.randomUUID(), true, crypto.randomUUID()));
  modal.showModal();
}
