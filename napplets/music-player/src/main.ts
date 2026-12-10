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
} from '@napplet/sdk';
import {
  artwork,
  compact,
  duration,
  isCatalogEvent,
  isPreview,
  newest,
  playable,
  references,
  tag,
  trackFilter,
  type CatalogEvent,
} from './catalog';
import { afterRemove, clock, move, nextIndex, prevIndex, type Order, type Repeat } from './queue';
import { createVisualizer, VIS_MODES, type VisMode } from './visualizer';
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
  queryOptions,
  type CatalogSettings,
} from './catalog-source';
import { createSettingsView } from './settings';
import { matches, parseTerms } from './search';
import { createSearchView } from './search-view';

type Status = 'stopped' | 'loading' | 'buffering' | 'playing' | 'paused';
interface Item {
  key: number;
  event: CatalogEvent;
}

const theme = installThemeClient();
const has = {
  media: runtimeHasDomain('media'),
  outbox: runtimeHasDomain('outbox'),
  storage: runtimeHasDomain('storage'),
  resource: runtimeHasDomain('resource'),
};
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const btn = (id: string) => $<HTMLButtonElement>(id);
/** Catalog query options, updated in place when the catalog source changes. */
const options: { relays?: string[]; timeoutMs: number } = queryOptions(DEFAULT_SETTINGS);
const PAGE = 24;
const name = (e?: CatalogEvent) => (e && tag(e, 'title')) || 'Untitled';

/* ---------------------------------------------------------------- state */

let releases = new Map<string, CatalogEvent>();
let until: number | undefined;
let albumVersion = 0;
let closeArtistDetails: (() => void) | undefined;
let albumTracks: (CatalogEvent | undefined)[] = [];
let openRelease: CatalogEvent | undefined;

let playlist: Item[] = [];
let current = -1;
let nextKey = 1;
let played = new Set<number>();
let history: number[] = [];
let failures = 0;

let session = '';
let status: Status = 'stopped';
let actions: readonly string[] = [];
let subscriptions: { close(): void }[] = [];
let playVersion = 0;
let position = 0;
let length = 0;
let stamp = 0;
let seeking = false;
let volumeSent = -1;

const prefs = {
  volume: 0.8,
  shuffle: false,
  repeat: 'off' as Repeat,
  vis: 'bars' as VisMode,
  remaining: false,
};

const vis = createVisualizer($<HTMLCanvasElement>('vis'));

/* ---------------------------------------------------------- persistence */

let saveTimer: ReturnType<typeof setTimeout> | undefined;
function save() {
  if (!has.storage) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const list = playlist.map((item) => compact(item.event));
    void Promise.all([
      storageSetItem('prefs', JSON.stringify(prefs)),
      storageSetItem('playlist', JSON.stringify({ current, list })),
    ]).catch(() => undefined);
  }, 300);
}

async function restore() {
  if (!has.storage) return;
  try {
    const [rawPrefs, rawList] = await Promise.all([
      storageGetItem('prefs'),
      storageGetItem('playlist'),
    ]);
    const stored = JSON.parse(rawPrefs ?? '{}') as Partial<typeof prefs>;
    if (typeof stored.volume === 'number') prefs.volume = Math.min(1, Math.max(0, stored.volume));
    if (typeof stored.shuffle === 'boolean') prefs.shuffle = stored.shuffle;
    if (stored.repeat === 'all' || stored.repeat === 'one') prefs.repeat = stored.repeat;
    if (VIS_MODES.includes(stored.vis as VisMode)) prefs.vis = stored.vis as VisMode;
    if (typeof stored.remaining === 'boolean') prefs.remaining = stored.remaining;
    const saved = JSON.parse(rawList ?? '{}') as { current?: unknown; list?: unknown };
    if (!playlist.length && Array.isArray(saved.list)) {
      playlist = saved.list
        .filter(isCatalogEvent)
        .filter((e) => playable(e))
        .map((event) => ({ key: nextKey++, event }));
      const index = Number(saved.current);
      current = Number.isInteger(index) && index < playlist.length ? index : -1;
    }
  } catch {
    /* corrupt or unavailable storage: start fresh */
  }
}

/* ------------------------------------------------------------ artwork */

const artCache = new Map<string, Promise<string>>();
function artUrl(url: string) {
  let pending = artCache.get(url);
  if (!pending) {
    pending = resourceBytes(url).then((blob) => URL.createObjectURL(blob));
    pending.catch(() => artCache.delete(url));
    artCache.set(url, pending);
  }
  return pending;
}
function paintArt(box: HTMLElement, url: string) {
  box.dataset.src = url;
  box.querySelector('img')?.remove();
  box.classList.remove('loaded');
  if (!url || !has.resource) return;
  void artUrl(url)
    .then((src) => {
      if (box.dataset.src !== url) return;
      const img = document.createElement('img');
      img.alt = '';
      img.src = src;
      img.onload = () => box.classList.add('loaded');
      box.append(img);
    })
    .catch(() => undefined);
}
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
  if (lazy) {
    box.dataset.lazy = url;
    lazy.observe(box);
  } else paintArt(box, url);
  return box;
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
const active = () => status === 'playing' || status === 'buffering';
const can = (action: string) => !!session && actions.includes(action);
const order = (): Order => ({
  length: playlist.length,
  current,
  shuffle: prefs.shuffle,
  repeat: prefs.repeat,
  played: new Set(playlist.flatMap((item, i) => (played.has(item.key) ? [i] : []))),
});
const indexOf = (key: number) => playlist.findIndex((item) => item.key === key);
const livePosition = () =>
  status === 'playing' ? Math.min(length || Infinity, position + (performance.now() - stamp) / 1000) : position;

/* ----------------------------------------------------------- playback */

function retire() {
  subscriptions.forEach((s) => s.close());
  subscriptions = [];
  if (session) mediaDestroySession(session);
  session = '';
  actions = [];
  volumeSent = -1;
}

function applyVolume() {
  if (can('volume') && volumeSent !== prefs.volume) {
    volumeSent = prefs.volume;
    mediaSendCommand(session, 'volume', prefs.volume);
  }
}

async function play(index: number, record = true) {
  const item = playlist[index];
  const url = playable(item?.event);
  if (!item || !url || !has.media) return;
  const version = ++playVersion;
  if (record && current >= 0 && current !== index && playlist[current])
    history = [...history, playlist[current]!.key].slice(-100);
  retire();
  current = index;
  played.add(item.key);
  status = 'loading';
  position = 0;
  length = duration(item.event);
  stamp = performance.now();
  vis.setSeed(item.event.id);
  render();
  save();
  try {
    const art = artwork(item.event);
    const result = await mediaCreateSession({
      owner: 'shell',
      source: { url: url.href },
      metadata: {
        title: name(item.event),
        artist: tag(item.event, 'artist') || undefined,
        album: tag(item.event, 'album') || undefined,
        artwork: art ? { url: art } : undefined,
        duration: length || undefined,
        mediaType: 'audio',
      },
      context: { label: 'Playlist', index, total: playlist.length },
      autoplay: true,
    });
    if (!result.sessionId || result.error) throw Error(result.error);
    if (version !== playVersion) {
      mediaDestroySession(result.sessionId);
      return;
    }
    session = result.sessionId;
    status = 'buffering';
    const id = session;
    const live = () => version === playVersion;
    subscriptions.push(
      mediaOnCapabilities(id, (value) => {
        if (!live()) return;
        actions = value;
        applyVolume();
        render();
      }),
      mediaOnState(id, (state) => {
        if (!live()) return;
        status = state.status;
        position = state.position ?? position;
        if (state.duration) length = state.duration;
        stamp = performance.now();
        if (state.status === 'playing') failures = 0;
        if (state.reason === 'error') return void fail();
        render();
        if (state.status === 'stopped' && state.reason === 'ended') advance(true);
      }),
      mediaOnEnded(id, () => {
        if (!live()) return;
        ++playVersion;
        session = '';
        retire();
        status = 'stopped';
        render();
      }),
    );
    if (typeof mediaOnCommand === 'function')
      subscriptions.push(
        mediaOnCommand(id, (action) => {
          if (!live()) return;
          if (action === 'next') advance(false);
          if (action === 'prev') previous();
        }),
      );
    render();
  } catch {
    if (version === playVersion) fail();
  }
}

/** Skip past a track that could not play, without looping forever. */
function fail() {
  retire();
  status = 'stopped';
  failures++;
  flash('ERR');
  if (failures < playlist.length) setTimeout(() => advance(true), 600);
  else failures = 0;
  render();
}

function advance(auto: boolean) {
  const o = order();
  if (prefs.shuffle && o.played.size >= playlist.length && prefs.repeat === 'all') played.clear();
  const index = nextIndex(prefs.shuffle ? order() : o, auto);
  if (index === null) {
    if (auto) {
      ++playVersion;
      retire();
      status = 'stopped';
      position = 0;
      played.clear();
      render();
    }
    return;
  }
  if (index === current && auto) played.delete(playlist[index]!.key);
  void play(index);
}

function previous() {
  if (can('seek') && livePosition() > 3) {
    mediaSendCommand(session, 'seek', 0);
    position = 0;
    stamp = performance.now();
    return render();
  }
  const indices = history.map(indexOf).filter((i) => i >= 0);
  const index = prevIndex(order(), indices);
  if (index === null) return;
  if (prefs.shuffle && indices.length) history = history.slice(0, -1);
  void play(index, false);
}

function playPressed() {
  if (session && status === 'paused' && can('play')) return mediaSendCommand(session, 'play');
  if (session && active()) return;
  if (current >= 0) return void play(current);
  if (!playlist.length) return showTab('library');
  const first = prefs.shuffle ? (nextIndex(order(), false) ?? 0) : 0;
  void play(first);
}
function pausePressed() {
  if (!session) return;
  if (active() && can('pause')) mediaSendCommand(session, 'pause');
  else if (status === 'paused' && can('play')) mediaSendCommand(session, 'play');
}
function stop() {
  ++playVersion;
  retire();
  status = 'stopped';
  position = 0;
  render();
}
const toggle = () => (active() ? pausePressed() : playPressed());

/* ------------------------------------------------------------- deck UI */

let flashText = '';
let flashTimer: ReturnType<typeof setTimeout> | undefined;
function flash(value: string) {
  flashText = value;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => {
    flashText = '';
    render();
  }, 1600);
}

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
  const now = livePosition();
  if (!seeking) {
    const seek = $<HTMLInputElement>('seek');
    seek.value = String(now);
  }
  const shown = seeking ? Number($<HTMLInputElement>('seek').value) : now;
  const value =
    prefs.remaining && length ? '-' + clock(length - shown) : status === 'stopped' && !session ? clock(0) : clock(shown);
  $('time').textContent = flashText || value;
  $('time').classList.toggle('blink', status === 'paused');
  $('seek').style.setProperty('--fill', `${length ? (shown / length) * 100 : 0}%`);
}

function renderDeck() {
  const item = playlist[current];
  const event = item?.event;
  const url = playable(event);
  const glyph = status === 'loading' ? 'buffering' : status;
  $('glyph').dataset.status = glyph;
  document.body.dataset.status = glyph;
  vis.setActive(status === 'playing');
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
  const labels: Record<string, string> = {
    stopped: 'STOP',
    loading: 'LOAD',
    buffering: 'BUF',
    playing: 'PLAY',
    paused: 'PAUSE',
  };
  $('b-state').textContent = labels[status] ?? 'STOP';
  $('b-shuffle').classList.toggle('on', prefs.shuffle);
  $('b-repeat').classList.toggle('on', prefs.repeat !== 'off');
  $('b-repeat').textContent = prefs.repeat === 'one' ? 'RPT1' : 'RPT';
  bindStar(btn('fav-current'), event ? trackFavorite(event) : null);

  const seek = $<HTMLInputElement>('seek');
  seek.max = String(length || 0);
  seek.disabled = !can('seek') || !length;

  btn('play').disabled = !has.media || (!playlist.length && !has.outbox);
  btn('play').classList.toggle('lit', active());
  btn('pause').disabled = !session || !(can('pause') || can('play'));
  btn('pause').classList.toggle('lit', status === 'paused');
  btn('stop').disabled = !session && status !== 'loading';
  btn('next').disabled = !playlist.length || nextIndex(order(), false) === null;
  btn('prev').disabled = !playlist.length || (current <= 0 && prefs.repeat === 'off' && !(prefs.shuffle && history.length) && !can('seek'));
  btn('shuffle').setAttribute('aria-pressed', String(prefs.shuffle));
  const repeatLabel = { off: 'Repeat off', all: 'Repeat all', one: 'Repeat one' }[prefs.repeat];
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
function renderPlaylist() {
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
    main.onclick = () => void play(i);
    const tools = document.createElement('span');
    tools.className = 'tools';
    tools.append(
      starButton('Favorite song', trackFavorite(event)),
      iconButton('up', 'Move up', () => reorder(i, i - 1)),
      iconButton('down', 'Move down', () => reorder(i, i + 1)),
      iconButton('x', 'Remove', () => remove(i)),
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
        if (dragFrom >= 0) reorder(dragFrom, i);
        dragFrom = -1;
      };
    }
    return [li];
  });
  $('pl-items').replaceChildren(...rows);
  $('pl-items').querySelector('.current')?.scrollIntoView?.({ block: 'nearest' });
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

function reorder(from: number, to: number) {
  current = move(playlist, from, to, current);
  render();
  save();
}
function remove(index: number) {
  const [gone] = playlist.splice(index, 1);
  if (gone) {
    played.delete(gone.key);
    history = history.filter((key) => key !== gone.key);
  }
  const was = current;
  current = afterRemove(current, index);
  if (was === index) {
    stop();
    if (playlist.length) current = Math.min(index, playlist.length - 1);
  }
  render();
  save();
}
function clearPlaylist() {
  stop();
  playlist = [];
  current = -1;
  played.clear();
  history = [];
  render();
  save();
}
function enqueue(events: CatalogEvent[], { replace = false, start = -1 } = {}) {
  const items = events.filter((e) => playable(e)).map((event) => ({ key: nextKey++, event }));
  if (!items.length) return;
  if (replace) {
    stop();
    playlist = items;
    current = -1;
    played.clear();
    history = [];
  } else playlist.push(...items);
  render();
  save();
  if (start >= 0) void play(replace ? start : playlist.length - items.length + start);
  else flash(`+${items.length}`);
}

function render() {
  renderDeck();
  renderPlaylist();
}

/* ---------------------------------------------------------- library UI */

function showReleases() {
  const filter = $<HTMLInputElement>('search').value.trim();
  const terms = parseTerms(filter);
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

/** Load the next page of releases; concurrent callers share one in-flight page. */
let browsing: { version: number; page: Promise<number> } | undefined;
function browse(): Promise<number> {
  if (browsing?.version === catalogVersion) return browsing.page;
  const entry = { version: catalogVersion, page: loadPage() };
  browsing = entry;
  void entry.page.finally(() => {
    if (browsing === entry) browsing = undefined;
  });
  return entry.page;
}

/** One page of releases: its size, or -1 when it failed or the source changed meanwhile. */
async function loadPage(): Promise<number> {
  const version = catalogVersion;
  btn('more').disabled = true;
  $('catalog-status').textContent = 'Loading…';
  try {
    const result = await outbox.query(
      [{ kinds: [34139], '#t': ['album'], limit: PAGE, ...(until === undefined ? {} : { until }) }],
      options,
    );
    // The catalog source changed while this page was loading.
    if (version !== catalogVersion) return -1;
    const page = result.events.map((r) => r.event);
    releases = newest([...releases.values(), ...page]);
    if (page.length) until = Math.min(...page.map((e) => e.created_at)) - 1;
    showReleases();
    btn('more').hidden = page.length < PAGE;
    btn('more').textContent = 'Load more';
    $('catalog-status').textContent = releases.size
      ? `${releases.size} releases`
      : options.relays
        ? 'No releases on these relays.'
        : 'No releases from shell relays.';
    return page.length;
  } catch {
    if (version !== catalogVersion) return -1;
    $('catalog-status').textContent = 'Could not load releases.';
    btn('more').textContent = 'Retry';
    btn('more').hidden = false;
    return -1;
  } finally {
    btn('more').disabled = false;
  }
}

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
      ? await outbox.query([...new Set(refs)].map(trackFilter), options)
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
  const list = albumTracks.filter((e): e is CatalogEvent => !!e && !!playable(e));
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
  flash((await favs.toggle(item)) ? (adding ? 'FAV +' : 'FAV -') : 'ERR');
  tick();
}
function syncFavorites() {
  for (const b of document.querySelectorAll<HTMLButtonElement>('button[data-fav]')) paintStar(b);
  renderFavorites();
}

function renderFavorites() {
  for (const b of document.querySelectorAll<HTMLButtonElement>('#fav-types button'))
    b.setAttribute('aria-pressed', String(b.dataset.type === favType));
  const songs = listFavorites(favs.items, 'track').flatMap((i) => (i.type === 'track' ? [i.event] : []));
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
  if (!has.outbox) return;
  const [, author, ...d] = id.split(':');
  void outbox
    .query([{ kinds: [34139], authors: [author!], '#d': [d.join(':')] }], options)
    .then((result) => {
      const fresh = newest([stored, ...result.events.map((r) => r.event)]).get(id);
      if (fresh && fresh !== stored && openRelease === stored) void openAlbum(fresh);
    })
    .catch(() => undefined);
}

/** Filter the release browser to one artist, pulling that artist's releases in too. */
function showArtistReleases(pubkey: string, artist: string) {
  showTab('library');
  if (!$('lib-album').hidden) btn('back').click();
  $<HTMLInputElement>('search').value = artist;
  searchView.dismiss();
  showReleases();
  if (!has.outbox) return;
  void outbox
    .query([{ kinds: [34139], authors: [pubkey], '#t': ['album'] }], options)
    .then((result) => {
      releases = newest([...releases.values(), ...result.events.map((r) => r.event)]);
      showReleases();
    })
    .catch(() => undefined);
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
btn('pause').onclick = pausePressed;
btn('stop').onclick = stop;
btn('next').onclick = () => advance(false);
btn('prev').onclick = previous;
btn('eject').onclick = () => {
  showTab('library');
  $<HTMLInputElement>('search').focus({ preventScroll: true });
};
btn('shuffle').onclick = () => {
  prefs.shuffle = !prefs.shuffle;
  played.clear();
  if (current >= 0 && playlist[current]) played.add(playlist[current]!.key);
  flash(prefs.shuffle ? 'SHF ON' : 'SHF OFF');
  render();
  save();
};
btn('repeat').onclick = () => {
  prefs.repeat = prefs.repeat === 'off' ? 'all' : prefs.repeat === 'all' ? 'one' : 'off';
  flash({ off: 'RPT OFF', all: 'RPT ALL', one: 'RPT 1' }[prefs.repeat]);
  render();
  save();
};
$('time').onclick = () => {
  prefs.remaining = !prefs.remaining;
  tick();
  save();
};
$('vis').onclick = () => {
  prefs.vis = VIS_MODES[(VIS_MODES.indexOf(prefs.vis) + 1) % VIS_MODES.length]!;
  vis.setMode(prefs.vis);
  save();
};
const seekInput = $<HTMLInputElement>('seek');
seekInput.oninput = () => {
  seeking = true;
  tick();
};
seekInput.onchange = () => {
  seeking = false;
  const value = Number(seekInput.value);
  if (can('seek')) mediaSendCommand(session, 'seek', value);
  position = value;
  stamp = performance.now();
  tick();
};
const volumeInput = $<HTMLInputElement>('volume');
volumeInput.oninput = () => {
  prefs.volume = Number(volumeInput.value) / 100;
  volumeInput.style.setProperty('--fill', `${volumeInput.value}%`);
  flash(`VOL ${volumeInput.value}`);
  applyVolume();
  tick();
  save();
};
for (const b of document.querySelectorAll<HTMLButtonElement>('#tabs button, #lib-switch button'))
  b.onclick = () =>
    showTab(b.dataset.tab === 'library' || b.dataset.tab === 'favorites' ? b.dataset.tab : 'playlist');
for (const b of document.querySelectorAll<HTMLButtonElement>('#fav-types button'))
  b.onclick = () => {
    const type = b.dataset.type;
    favType = type === 'artist' || type === 'album' || type === 'track' ? type : 'all';
    renderFavorites();
  };
btn('fav-play').onclick = () =>
  enqueue(
    listFavorites(favs.items, 'track').flatMap((i) => (i.type === 'track' ? [i.event] : [])),
    { replace: true, start: 0 },
  );
$('pl-filter').oninput = renderPlaylist;
btn('pl-clear').onclick = clearPlaylist;
btn('more').onclick = () => void browse();
const searchView = createSearchView({
  options,
  version: () => catalogVersion,
  releases: () => releases.values(),
  loadMore: browse,
  canLoadMore: () => has.outbox && !btn('more').hidden,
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
btn('queue-album').onclick = () =>
  enqueue(albumTracks.filter((e): e is CatalogEvent => !!e && !!playable(e)));

document.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target as HTMLElement;
  const typing = target.matches?.('input[type=search], input[type=text], textarea') || target.isContentEditable;
  if (typing) return;
  const onControl = target.matches?.('button, input');
  const keys: Record<string, () => void> = {
    z: previous,
    x: playPressed,
    c: pausePressed,
    v: stop,
    b: () => advance(false),
    s: () => btn('shuffle').click(),
    r: () => btn('repeat').click(),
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
    toggle();
  } else if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && can('seek') && length) {
    event.preventDefault();
    const value = Math.min(length, Math.max(0, livePosition() + (event.key === 'ArrowLeft' ? -5 : 5)));
    mediaSendCommand(session, 'seek', value);
    position = value;
    stamp = performance.now();
    tick();
  } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    event.preventDefault();
    volumeInput.value = String(Number(volumeInput.value) + (event.key === 'ArrowUp' ? 5 : -5));
    volumeInput.dispatchEvent(new Event('input'));
  }
});

if (typeof ResizeObserver === 'function') new ResizeObserver(() => fitMarquee()).observe($('marquee'));
const clockTimer = setInterval(tick, 250);

window.addEventListener('pagehide', () => {
  closeArtistDetails?.();
  ++playVersion;
  retire();
  clearInterval(clockTimer);
  vis.close();
  theme.close();
  for (const pending of artCache.values()) void pending.then((url) => URL.revokeObjectURL(url), () => undefined);
});

/* ---------------------------------------------------------------- boot */

vis.setMode(prefs.vis);
render();
void restore().then(() => {
  vis.setMode(prefs.vis);
  render();
});
$('tab-favorites').hidden = !has.storage;
$('lib-switch').hidden = !has.storage;
renderFavorites();
if (has.storage) void favs.load().catch(() => undefined);
/* Catalog source: in-napplet choice (NAP-STORAGE) > shell NAP-CONFIG > Wavlake default. */
let catalogVersion = 0;
function applySource(settings: CatalogSettings) {
  delete options.relays;
  Object.assign(options, queryOptions(settings, options.timeoutMs));
  $('source-label').textContent = describeSource(settings);
  btn('open-settings').title = 'Catalog source: ' + describeSource(settings);
}
const catalogSource = createCatalogSource((settings) => {
  applySource(settings);
  // Start the catalog over from the new source.
  ++catalogVersion;
  releases = new Map();
  until = undefined;
  if (!$('lib-album').hidden) btn('back').click();
  showReleases();
  if (has.outbox) void browse();
  searchView.refresh();
});
const settingsView = createSettingsView(catalogSource);
btn('open-settings').onclick = () => settingsView.open();
btn('open-settings').hidden = !has.outbox;
window.addEventListener('pagehide', () => catalogSource.close());
if (has.outbox)
  void catalogSource
    .load()
    .catch(() => DEFAULT_SETTINGS)
    .then((settings) => {
      applySource(settings);
      return browse();
    });
else {
  btn('more').hidden = true;
  $('catalog-status').textContent = 'Open in a shell with catalog access.';
}
if (!playlist.length) showTab(has.outbox ? 'library' : 'playlist');
