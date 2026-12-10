import { albumDetails } from './artist';
import { runtimeHasDomain } from './domain-availability';
import '@napplelets/theme-dsui/styles.css';
import './styles.css';
import { installThemeClient } from '@napplelets/theme-dsui';
import {
  outbox,
  mediaCreateSession,
  mediaDestroySession,
  mediaOnState,
  mediaOnEnded,
  mediaOnCapabilities,
  mediaOnCommand,
  mediaSendCommand,
  resourceBytes,
  storageGetItem,
  storageSetItem,
  type NostrFilter,
} from '@napplet/sdk';
import {
  artwork,
  duration,
  isPreview,
  newest,
  playable,
  references,
  tag,
  trackFilter,
  type CatalogEvent,
} from './catalog';
import { clock } from './queue';
import { createVisualizer, VIS_MODES } from './visualizer';
import { createStore } from './state/store';
import {
  can,
  hasNext,
  hasPrevious,
  initialState,
  isActive,
  REPEAT_LABEL,
  STATUS_LABEL,
  type PlayerState,
} from './state/player';
import { createPlaybackEngine } from './state/engine';
import { createPersistence } from './state/persistence';
import { createReleases, type OutboxQuery } from './state/releases';
import { createArtCache } from './lib/art-cache';
import {
  albumFavorite,
  artistFavorite,
  favoriteKey,
  favoriteStore,
  listFavorites,
  trackFavorite,
  type Favorite,
  type FavoriteType,
} from './favorites';
import {
  createCatalogSource,
  DEFAULT_SETTINGS,
  describe as describeSource,
  type CatalogSettings,
} from './catalog-source';
import { createSettingsView } from './settings';
import { matches, parseTerms } from './search';
import { createSearchView } from './search-view';

const theme = installThemeClient();
const has = {
  media: runtimeHasDomain('media'),
  outbox: runtimeHasDomain('outbox'),
  storage: runtimeHasDomain('storage'),
  resource: runtimeHasDomain('resource'),
};
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const btn = (id: string) => $<HTMLButtonElement>(id);
const name = (e?: CatalogEvent) => (e && tag(e, 'title')) || 'Untitled';

/* ---------------------------------------------------------------- state */

const store = createStore<PlayerState>(initialState());
const engine = createPlaybackEngine(store, { mediaCreateSession, mediaDestroySession, mediaSendCommand, mediaOnState, mediaOnEnded, mediaOnCapabilities, mediaOnCommand } as never, { hasMedia: has.media });
const persistence = createPersistence(store, has.storage ? { get: storageGetItem, set: storageSetItem } : null);
const catalog = createReleases(outbox.query as unknown as OutboxQuery, has.outbox);
const options = catalog.options;
const query = (filters: NostrFilter[]) => outbox.query(filters, options);

let albumVersion = 0;
let closeArtistDetails: (() => void) | undefined;
let albumTracks: (CatalogEvent | undefined)[] = [];
let openRelease: CatalogEvent | undefined;
let seeking = false;

const vis = createVisualizer($<HTMLCanvasElement>('vis'));

/* ------------------------------------------------------------ artwork */

const art = createArtCache((url) => resourceBytes(url));
function paintArt(box: HTMLElement, url: string) {
  const old = box.dataset.src;
  if (old) art.release(old);
  box.dataset.src = url;
  box.querySelector('img')?.remove();
  box.classList.remove('loaded');
  if (!url || !has.resource) return void (box.dataset.src = '');
  void art
    .acquire(url)
    .then((src) => {
      if (box.dataset.src !== url) return;
      const img = document.createElement('img');
      img.alt = '';
      img.src = src;
      img.onload = () => box.classList.add('loaded');
      box.append(img);
    })
    .catch(() => {
      if (box.dataset.src === url) box.dataset.src = '';
    });
}
/** Release grid thumbnails: observed lazily and released when the grid is rebuilt. */
const gridBoxes = new Set<HTMLElement>();
const lazy =
  typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const box = entry.target as HTMLElement;
            lazy?.unobserve(box);
            paintArt(box, box.dataset.lazy ?? '');
          }
        },
        { rootMargin: '120px' },
      )
    : undefined;
function artBox(url: string) {
  const box = document.createElement('span');
  box.className = 'art';
  box.innerHTML = '<svg><use href="#i-disc"/></svg>';
  gridBoxes.add(box);
  if (lazy) {
    box.dataset.lazy = url;
    lazy.observe(box);
  } else paintArt(box, url);
  return box;
}
function dropGridBoxes() {
  for (const box of gridBoxes) {
    lazy?.unobserve(box);
    if (box.dataset.src) art.release(box.dataset.src);
  }
  gridBoxes.clear();
}

/* ------------------------------------------------------------ helpers */

function icon(id: string) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', '#i-' + id);
  svg.append(use);
  return svg;
}
function iconButton(id: string, label: string, action: () => void) {
  const element = document.createElement('button');
  element.className = 'icon';
  element.title = label;
  element.setAttribute('aria-label', label);
  element.append(icon(id));
  element.onclick = (event) => {
    event.stopPropagation();
    action();
  };
  return element;
}
function text(tagName: string, className: string, value: string) {
  const element = document.createElement(tagName);
  element.className = className;
  element.textContent = value;
  return element;
}
const enqueue = engine.enqueue;
const playableOnly = (events: readonly (CatalogEvent | undefined)[]) =>
  events.filter((e): e is CatalogEvent => !!e && !!playable(e));
function playPressed() {
  if (engine.playPressed() === 'empty') showTab('library');
}

/* ------------------------------------------------------------- deck UI */

let marqueeValue = '';
function setMarquee(value: string) {
  if (value === marqueeValue) return;
  marqueeValue = value;
  fitMarquee();
}
function fitMarquee() {
  const box = $('marquee');
  const span = $('marquee-text');
  box.classList.remove('scroll');
  span.textContent = marqueeValue;
  if (span.scrollWidth > box.clientWidth + 1) {
    span.textContent = `${marqueeValue}  ✦  ${marqueeValue}  ✦  `;
    span.style.setProperty('--marquee-duration', `${Math.max(8, marqueeValue.length / 4)}s`);
    box.classList.add('scroll');
  }
}

function tick() {
  const { prefs, length, status, session, flash } = store.get();
  const now = engine.livePosition();
  if (!seeking) {
    const seek = $<HTMLInputElement>('seek');
    seek.value = String(now);
  }
  const shown = seeking ? Number($<HTMLInputElement>('seek').value) : now;
  const value =
    prefs.remaining && length ? '-' + clock(length - shown) : status === 'stopped' && !session ? clock(0) : clock(shown);
  $('time').textContent = flash || value;
  $('time').classList.toggle('blink', status === 'paused');
  $('seek').style.setProperty('--fill', `${length ? (shown / length) * 100 : 0}%`);
}

function renderDeck() {
  const s = store.get();
  const { playlist, current, status, prefs, length, session, actions } = s;
  const item = playlist[current];
  const event = item?.event;
  const url = playable(event);
  const glyph = status === 'loading' ? 'buffering' : status;
  $('glyph').dataset.status = glyph;
  document.body.dataset.status = glyph;
  vis.setActive(status === 'playing');
  if (event) vis.setSeed(event.id);
  if (event) {
    const artist = tag(event, 'artist');
    setMarquee(
      `${current + 1}. ${artist ? artist + ' – ' : ''}${name(event)}${length ? ` (${clock(length)})` : ''}`,
    );
  } else
    setMarquee(
      !has.media
        ? 'Playback needs a shell with media support'
        : playlist.length
          ? `${playlist.length} tracks loaded · press play`
          : 'Ready · pick a release from the library',
    );
  if (($('art').dataset.src ?? '') !== artwork(event)) paintArt($('art'), artwork(event));
  $('b-track').textContent = event
    ? `${String(current + 1).padStart(2, '0')}/${String(playlist.length).padStart(2, '0')}`
    : `--/${String(playlist.length).padStart(2, '0')}`;
  $('b-preview').hidden = !isPreview(url);
  $('b-state').textContent = STATUS_LABEL[status];
  $('b-shuffle').classList.toggle('on', prefs.shuffle);
  $('b-repeat').classList.toggle('on', prefs.repeat !== 'off');
  $('b-repeat').textContent = prefs.repeat === 'one' ? 'RPT1' : 'RPT';
  bindStar(btn('fav-current'), event ? trackFavorite(event) : null);

  const seek = $<HTMLInputElement>('seek');
  seek.max = String(length || 0);
  seek.disabled = !can(s, 'seek') || !length;

  btn('play').disabled = !has.media || (!playlist.length && !has.outbox);
  btn('play').classList.toggle('lit', isActive(s));
  btn('pause').disabled = !session || !(can(s, 'pause') || can(s, 'play'));
  btn('pause').classList.toggle('lit', status === 'paused');
  btn('stop').disabled = !session && status !== 'loading';
  btn('next').disabled = !hasNext(s);
  btn('prev').disabled = !hasPrevious(s);
  btn('shuffle').setAttribute('aria-pressed', String(prefs.shuffle));
  const repeatLabel = REPEAT_LABEL[prefs.repeat];
  btn('repeat').dataset.repeat = prefs.repeat;
  btn('repeat').setAttribute('aria-label', repeatLabel);
  btn('repeat').title = repeatLabel + ' (R)';
  btn('repeat').setAttribute('aria-pressed', String(prefs.repeat !== 'off'));
  const volume = $<HTMLInputElement>('volume');
  volume.value = String(Math.round(prefs.volume * 100));
  volume.style.setProperty('--fill', `${volume.value}%`);
  volume.title =
    session && !actions.includes('volume')
      ? 'This shell does not expose volume control'
      : `Volume ${volume.value}%`;
  tick();
}

/* --------------------------------------------------------- playlist UI */

let dragFrom = -1;
let shownList: PlayerState['playlist'] | undefined;
let shownCurrent = -2;
let shownFilter = '';
function renderPlaylist() {
  const { playlist, current } = store.get();
  const filterText = $<HTMLInputElement>('pl-filter').value;
  // Rebuild only when the list itself changed, so media state updates keep focus and scroll.
  if (playlist === shownList && current === shownCurrent && filterText === shownFilter) return;
  const moved = current !== shownCurrent;
  shownList = playlist;
  shownCurrent = current;
  shownFilter = filterText;
  const filter = $<HTMLInputElement>('pl-filter').value.trim().toLowerCase();
  const rows = playlist.flatMap((item, i) => {
    const event = item.event;
    const artist = tag(event, 'artist');
    if (filter && !(name(event) + ' ' + artist + ' ' + tag(event, 'album')).toLowerCase().includes(filter))
      return [];
    const li = document.createElement('li');
    li.className = 'row' + (i === current ? ' current' : '');
    if (i === current) li.setAttribute('aria-current', 'true');
    const main = document.createElement('button');
    main.className = 'main';
    main.title = 'Play';
    main.append(
      text('span', 'num', String(i + 1).padStart(2, '0') + '.'),
      text('span', 'title', name(event)),
      text('span', 'sub', artist),
      text('span', 'dur', duration(event) ? clock(duration(event)) : ''),
    );
    main.onclick = () => void engine.play(i);
    const tools = document.createElement('span');
    tools.className = 'tools';
    tools.append(
      starButton('Favorite song', trackFavorite(event)),
      iconButton('up', 'Move up', () => engine.move(i, i - 1)),
      iconButton('down', 'Move down', () => engine.move(i, i + 1)),
      iconButton('x', 'Remove', () => engine.remove(i)),
    );
    li.append(main, tools);
    if (!filter) {
      li.draggable = true;
      li.ondragstart = (e) => {
        dragFrom = i;
        li.classList.add('dragging');
        e.dataTransfer?.setData('text/plain', String(i));
      };
      li.ondragend = () => li.classList.remove('dragging');
      li.ondragover = (e) => {
        e.preventDefault();
        li.classList.add('over');
      };
      li.ondragleave = () => li.classList.remove('over');
      li.ondrop = (e) => {
        e.preventDefault();
        li.classList.remove('over');
        if (dragFrom >= 0) engine.move(dragFrom, i);
        dragFrom = -1;
      };
    }
    return [li];
  });
  $('pl-items').replaceChildren(...rows);
  // Follow the current track only when it changes, not on every update.
  if (moved) $('pl-items').querySelector('.current')?.scrollIntoView?.({ block: 'nearest' });
  $('pl-empty').hidden = !!rows.length;
  $('pl-empty').textContent = playlist.length
    ? 'No tracks match the filter.'
    : 'Playlist is empty. Add tracks from the library.';
  const total = playlist.reduce((sum, item) => sum + duration(item.event), 0);
  $('pl-summary').textContent =
    `${playlist.length} track${playlist.length === 1 ? '' : 's'}` + (total ? ` · ${clock(total)}` : '');
  $('pl-count').textContent = String(playlist.length);
  btn('pl-clear').disabled = !playlist.length;
}

function render() {
  renderDeck();
  renderPlaylist();
}

/* ---------------------------------------------------------- library UI */

function showReleases() {
  const releases = catalog.get().releases;
  const filter = $<HTMLInputElement>('search').value.trim();
  const terms = parseTerms(filter);
  dropGridBoxes();
  const rows = Array.from(releases.values())
    .sort((a, b) => b.created_at - a.created_at)
    .filter((e) => matches(e, terms))
    .map((e) => {
      const row = document.createElement('button');
      row.className = 'release';
      const meta = document.createElement('span');
      meta.className = 'meta';
      meta.append(text('span', 'title', name(e)), text('span', 'sub', tag(e, 'artist')));
      row.append(artBox(artwork(e)), meta);
      row.onclick = () => void openAlbum(e);
      return row;
    });
  $('releases').replaceChildren(...rows);
  if (filter && !rows.length)
    $('releases').append(
      text('p', 'empty', `No matches in ${releases.size} loaded release${releases.size === 1 ? '' : 's'}.`),
    );
}

function paintCatalog() {
  const { loading, status, more } = catalog.get();
  btn('more').disabled = loading;
  btn('more').hidden = more.hidden;
  btn('more').textContent = more.label;
  $('catalog-status').textContent = status;
}
let shownReleases = catalog.get().releases;
catalog.subscribe(() => {
  paintCatalog();
  if (catalog.get().releases === shownReleases) return;
  shownReleases = catalog.get().releases;
  showReleases();
});
const browse = () => catalog.browse();

async function openAlbum(album: CatalogEvent) {
  const version = ++albumVersion;
  closeArtistDetails?.();
  closeArtistDetails = albumDetails(album, document.querySelector<HTMLDetailsElement>('#artist-details')!);
  openRelease = album;
  $('lib-browse').hidden = true;
  $('lib-album').hidden = false;
  $('album-title').textContent = name(album);
  $('artist').textContent = tag(album, 'artist');
  bindStar(btn('fav-album'), albumFavorite(album));
  bindStar(btn('fav-artist'), artistFavorite(album));
  paintArt($('album-art'), artwork(album));
  $('tracks').replaceChildren();
  albumTracks = [];
  btn('play-album').disabled = true;
  btn('queue-album').disabled = true;
  $('album-status').textContent = 'Loading tracks…';
  try {
    const refs = references(album);
    const result = refs.length
      ? await query([...new Set(refs)].map(trackFilter))
      : { events: [] };
    if (version !== albumVersion) return;
    const byAddress = newest(result.events.map((r) => r.event));
    albumTracks = refs.map((ref) => byAddress.get(ref));
    albumTracks.forEach((track, i) => {
      const li = document.createElement('li');
      li.className = 'row';
      const main = document.createElement('button');
      main.className = 'main';
      main.append(
        text('span', 'num', String(i + 1).padStart(2, '0') + '.'),
        text('span', 'title', track ? name(track) : 'Unavailable track'),
        text('span', 'sub', isPreview(playable(track)) ? 'Preview' : ''),
        text('span', 'dur', duration(track) ? clock(duration(track)) : ''),
      );
      const usable = !!track && !!playable(track);
      main.disabled = !has.media || !usable;
      main.title = 'Play album from here';
      main.onclick = () => playAlbum(i);
      const tools = document.createElement('span');
      tools.className = 'tools';
      const add = iconButton('add', 'Add to playlist', () => track && enqueue([track]));
      add.disabled = !usable;
      tools.append(starButton('Favorite song', track ? trackFavorite(track) : null), add);
      li.append(main, tools);
      $('tracks').append(li);
    });
    const any = albumTracks.some((t) => playable(t));
    btn('play-album').disabled = !has.media || !any;
    btn('queue-album').disabled = !any;
    $('album-status').textContent = !refs.length
      ? 'This release has no tracks.'
      : has.media
        ? ''
        : 'Playback requires a shell with media support.';
  } catch {
    if (version !== albumVersion) return;
    $('album-status').textContent = 'Could not load tracks.';
    const retry = document.createElement('button');
    retry.className = 'ghost';
    retry.textContent = 'Retry';
    retry.onclick = () => openRelease && void openAlbum(openRelease);
    $('album-status').append(' ', retry);
  }
}

/** Replace the playlist with the open album and start at `from`. */
function playAlbum(from: number) {
  const list = playableOnly(albumTracks);
  const target = albumTracks[from];
  enqueue(list, { replace: true, start: Math.max(0, target ? list.indexOf(target) : 0) });
}

/* ---------------------------------------------------------- favorites */

// Favorites exist only when NAP-STORAGE does: without it every star stays hidden.
const favs = favoriteStore({ get: storageGetItem, set: storageSetItem }, () => syncFavorites());
let favType: FavoriteType | 'all' = 'all';

function paintStar(b: HTMLButtonElement) {
  const on = !!b.dataset.fav && favs.has(b.dataset.fav);
  b.setAttribute('aria-pressed', String(on));
  b.title = on ? 'Unfavorite' : 'Favorite';
}
/** Point a star button at an item (or disable it), keeping it hidden without storage. */
function bindStar(b: HTMLButtonElement, item: Favorite | null) {
  b.hidden = !has.storage;
  b.disabled = !item;
  b.dataset.fav = item ? favoriteKey(item) : '';
  b.onclick = (event) => {
    event.stopPropagation();
    void toggleFav(item);
  };
  paintStar(b);
}
function starButton(label: string, item: Favorite | null) {
  const b = iconButton('star', label, () => undefined);
  b.classList.add('star');
  bindStar(b, item);
  return b;
}
async function toggleFav(item: Favorite | null) {
  if (!item || !has.storage) return;
  const adding = !favs.has(favoriteKey(item));
  engine.flash((await favs.toggle(item)) ? (adding ? 'FAV +' : 'FAV -') : 'ERR');
}
function syncFavorites() {
  for (const b of document.querySelectorAll<HTMLButtonElement>('button[data-fav]')) paintStar(b);
  renderFavorites();
}

const favoriteSongs = () =>
  listFavorites(favs.items, 'track').flatMap((i) => (i.type === 'track' ? [i.event] : []));
function renderFavorites() {
  for (const b of document.querySelectorAll<HTMLButtonElement>('#fav-types button'))
    b.setAttribute('aria-pressed', String(b.dataset.type === favType));
  const songs = favoriteSongs();
  btn('fav-play').hidden = favType === 'artist' || favType === 'album';
  btn('fav-play').disabled = !has.media || !songs.some((e) => playable(e));
  const rows = listFavorites(favs.items, favType).map((item) => {
    const li = document.createElement('li');
    li.className = 'row';
    const main = document.createElement('button');
    main.className = 'main';
    const num = document.createElement('span');
    num.className = 'num';
    const tools = document.createElement('span');
    tools.className = 'tools';
    if (item.type === 'track') {
      const event = item.event;
      num.append(icon('play'));
      main.append(
        num,
        text('span', 'title', name(event)),
        text('span', 'sub', tag(event, 'artist')),
        text('span', 'dur', duration(event) ? clock(duration(event)) : ''),
      );
      main.title = 'Play';
      main.disabled = !has.media || !playable(event);
      main.onclick = () => enqueue([event], { start: 0 });
      const add = iconButton('add', 'Add to playlist', () => enqueue([event]));
      add.disabled = !playable(event);
      tools.append(add);
    } else if (item.type === 'album') {
      num.append(icon('disc'));
      main.append(num, text('span', 'title', name(item.event)), text('span', 'sub', tag(item.event, 'artist')));
      main.title = 'Open album';
      main.onclick = () => openFavoriteAlbum(item.event, item.id);
    } else {
      num.append(icon('person'));
      main.append(num, text('span', 'title', item.name), text('span', 'sub', 'Artist'));
      main.title = 'Show releases';
      main.onclick = () => showArtistReleases(item.id, item.name);
    }
    tools.append(starButton(item.type === 'track' ? 'Favorite song' : 'Favorite ' + item.type, item));
    li.append(main, tools);
    return li;
  });
  $('fav-items').replaceChildren(...rows);
  $('fav-empty').hidden = !!rows.length;
  $('fav-empty').textContent =
    {
      all: 'No favorites yet. Star songs, albums and artists.',
      artist: 'No favorite artists yet.',
      album: 'No favorite albums yet.',
      track: 'No favorite songs yet.',
    }[favType];
}

/** Open a stored album at once, then swap in a newer version if the relay has one. */
function openFavoriteAlbum(stored: CatalogEvent, id: string) {
  showTab('library');
  void openAlbum(stored);
  void catalog.freshAlbum(stored, id).then((fresh) => {
    if (fresh && openRelease === stored) void openAlbum(fresh);
  });
}

/** Filter the release browser to one artist, pulling that artist's releases in too. */
function showArtistReleases(pubkey: string, artist: string) {
  showTab('library');
  if (!$('lib-album').hidden) btn('back').click();
  $<HTMLInputElement>('search').value = artist;
  searchView.dismiss();
  showReleases();
  void catalog.loadArtist(pubkey);
}

/* -------------------------------------------------------------- layout */

type Tab = 'playlist' | 'library' | 'favorites';
function showTab(tab: Tab) {
  if (tab === 'favorites' && !has.storage) tab = 'library';
  if (tab !== 'playlist') document.body.dataset.lib = tab;
  document.body.dataset.tab = tab === 'playlist' ? 'playlist' : 'library';
  const shown = tab === 'playlist' ? 'playlist' : document.body.dataset.lib;
  for (const b of document.querySelectorAll<HTMLButtonElement>('#tabs button'))
    b.setAttribute('aria-pressed', String(b.dataset.tab === shown));
  for (const b of document.querySelectorAll<HTMLButtonElement>('#lib-switch button'))
    b.setAttribute('aria-pressed', String(b.dataset.tab === document.body.dataset.lib));
}

/* -------------------------------------------------------------- wiring */

btn('play').onclick = playPressed;
btn('pause').onclick = engine.pausePressed;
btn('stop').onclick = engine.stop;
btn('next').onclick = () => engine.advance(false);
btn('prev').onclick = engine.previous;
btn('eject').onclick = () => {
  showTab('library');
  $<HTMLInputElement>('search').focus({ preventScroll: true });
};
btn('shuffle').onclick = engine.toggleShuffle;
btn('repeat').onclick = engine.cycleRepeat;
$('time').onclick = () => engine.setPrefs({ remaining: !store.get().prefs.remaining });
$('vis').onclick = () => {
  const { vis: mode } = store.get().prefs;
  engine.setPrefs({ vis: VIS_MODES[(VIS_MODES.indexOf(mode) + 1) % VIS_MODES.length]! });
};
const seekInput = $<HTMLInputElement>('seek');
seekInput.oninput = () => {
  seeking = true;
  tick();
};
seekInput.onchange = () => {
  seeking = false;
  engine.seek(Number(seekInput.value));
  tick();
};
const volumeInput = $<HTMLInputElement>('volume');
volumeInput.oninput = () => engine.setVolume(Number(volumeInput.value) / 100);
for (const b of document.querySelectorAll<HTMLButtonElement>('#tabs button, #lib-switch button'))
  b.onclick = () =>
    showTab(b.dataset.tab === 'library' || b.dataset.tab === 'favorites' ? b.dataset.tab : 'playlist');
for (const b of document.querySelectorAll<HTMLButtonElement>('#fav-types button'))
  b.onclick = () => {
    const type = b.dataset.type;
    favType = type === 'artist' || type === 'album' || type === 'track' ? type : 'all';
    renderFavorites();
  };
btn('fav-play').onclick = () => enqueue(favoriteSongs(), { replace: true, start: 0 });
$('pl-filter').oninput = renderPlaylist;
btn('pl-clear').onclick = engine.clear;
btn('more').onclick = () => void browse();
const searchView = createSearchView({
  options,
  version: () => catalog.get().version,
  releases: () => catalog.get().releases.values(),
  loadMore: browse,
  canLoadMore: catalog.canLoadMore,
  showReleases,
  openAlbum: (event) => void openAlbum(event),
  showArtist: showArtistReleases,
  play: (event) => enqueue([event], { start: 0 }),
  enqueue: (event) => enqueue([event]),
  canPlay: () => has.media,
  icon,
  iconButton,
  starButton,
  text,
});
$('search').oninput = searchView.onInput;
btn('back').onclick = () => {
  ++albumVersion;
  closeArtistDetails?.();
  openRelease = undefined;
  $('lib-album').hidden = true;
  $('lib-browse').hidden = false;
};
btn('play-album').onclick = () => playAlbum(0);
btn('queue-album').onclick = () => enqueue(playableOnly(albumTracks));

document.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target as HTMLElement;
  const typing = target.matches?.('input[type=search], input[type=text], textarea') || target.isContentEditable;
  if (typing) return;
  const onControl = target.matches?.('button, input');
  const keys: Record<string, () => void> = {
    z: engine.previous,
    x: playPressed,
    c: engine.pausePressed,
    v: engine.stop,
    b: () => engine.advance(false),
    s: engine.toggleShuffle,
    r: engine.cycleRepeat,
    l: () => showTab('library'),
    p: () => showTab('playlist'),
    f: () => btn('fav-current').click(),
  };
  const key = event.key.toLowerCase();
  if (keys[key]) {
    event.preventDefault();
    return keys[key]!();
  }
  if (onControl) return;
  if (event.key === ' ') {
    event.preventDefault();
    engine.toggle();
  } else if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && can(store.get(), 'seek') && store.get().length) {
    event.preventDefault();
    engine.seekBy(event.key === 'ArrowLeft' ? -5 : 5);
    tick();
  } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    event.preventDefault();
    const volume = Math.round(store.get().prefs.volume * 100) + (event.key === 'ArrowUp' ? 5 : -5);
    engine.setVolume(Math.min(100, Math.max(0, volume)) / 100);
  }
});

if (typeof ResizeObserver === 'function') new ResizeObserver(() => fitMarquee()).observe($('marquee'));
const clockTimer = setInterval(tick, 250);

window.addEventListener('pagehide', () => {
  closeArtistDetails?.();
  persistence.flush();
  engine.dispose();
  clearInterval(clockTimer);
  vis.close();
  theme.close();
  dropGridBoxes();
  art.clear();
});

/* ---------------------------------------------------------------- boot */

let shownVis = store.get().prefs.vis;
vis.setMode(shownVis);
store.subscribe(() => {
  if (store.get().prefs.vis !== shownVis) vis.setMode((shownVis = store.get().prefs.vis));
  render();
});
render();
$('tab-favorites').hidden = !has.storage;
$('lib-switch').hidden = !has.storage;
renderFavorites();
if (has.storage) void favs.load().catch(() => undefined);
/* Catalog source: in-napplet choice (NAP-STORAGE) > shell NAP-CONFIG > Wavlake default. */
function applySource(settings: CatalogSettings) {
  $('source-label').textContent = describeSource(settings);
  btn('open-settings').title = 'Catalog source: ' + describeSource(settings);
}
const catalogSource = createCatalogSource((settings) => {
  applySource(settings);
  // Start the catalog over from the new source.
  catalog.reset(settings);
  if (!$('lib-album').hidden) btn('back').click();
  if (has.outbox) void browse();
  searchView.refresh();
});
const settingsView = createSettingsView(catalogSource);
btn('open-settings').onclick = () => settingsView.open();
btn('open-settings').hidden = !has.outbox;
window.addEventListener('pagehide', () => catalogSource.close());
paintCatalog();
if (has.outbox)
  void catalogSource
    .load()
    .catch(() => DEFAULT_SETTINGS)
    .then((settings) => {
      catalog.apply(settings);
      applySource(settings);
      return browse();
    });
// Pick the first panel once the stored playlist is known.
showTab(has.outbox ? 'library' : 'playlist');
void persistence.restore().then((restored) => {
  if (restored) showTab('playlist');
});
