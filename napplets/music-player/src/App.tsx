import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { CatalogEvent } from './catalog';
import { Deck } from './components/deck/Deck';
import { LibraryPanel } from './components/library/LibraryPanel';
import { PlaylistPanel } from './components/playlist/PlaylistPanel';
import { SettingsDialog } from './components/SettingsDialog';
import { ShareField } from './components/ShareField';
import { Tabs } from './components/Tabs';
import { ServicesContext } from './context';
import { favoriteKey, trackFavorite } from './favorites';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { NavContext, type Nav, type Tab } from './nav';
import type { Services } from './services';

interface Props {
  services: Services;
  /** Resolves once stored state is read: true when a playlist was restored. */
  restored?: Promise<boolean>;
}

/** The whole player; layout tiers are pure CSS keyed on the body dataset. */
export function App({ services, restored }: Props) {
  const { has, engine, catalog, search, source, favorites, player, catalogSource, links } =
    services;
  const [tab, setTab] = useState<'playlist' | 'library'>(has.outbox ? 'library' : 'playlist');
  const [lib, setLib] = useState<'library' | 'favorites'>('library');
  const [album, setAlbum] = useState<CatalogEvent | null>(null);
  const [query, setQuery] = useState('');
  const [settings, setSettings] = useState(false);
  const [focusSearch, setFocusSearch] = useState(0);
  const queryRef = useRef(query);
  queryRef.current = query;

  function showTab(next: Tab) {
    if (next === 'favorites' && !has.storage) next = 'library';
    if (next !== 'playlist') setLib(next);
    setTab(next === 'playlist' ? 'playlist' : 'library');
  }
  const nav: Nav = {
    showTab,
    album,
    openAlbum: setAlbum,
    closeAlbum: () => setAlbum(null),
    openFavoriteAlbum(stored, id) {
      showTab('library');
      setAlbum(stored);
      void catalog.freshAlbum(stored, id).then((fresh) => {
        if (fresh) setAlbum((open) => (open === stored ? fresh : open));
      });
    },
    showArtist(pubkey, name) {
      showTab('library');
      setAlbum(null);
      setQuery(name);
      search.dismiss();
      void catalog.loadArtist(pubkey);
    },
    query,
    setQuery,
  };
  const playPressed = () => {
    if (engine.playPressed() === 'empty') showTab('library');
  };
  const openLibrary = () => {
    showTab('library');
    setFocusSearch((n) => n + 1);
  };

  // The CSS lays out tabs and library views from these body attributes.
  useLayoutEffect(() => {
    document.body.dataset.tab = tab;
    document.body.dataset.lib = lib;
  }, [tab, lib]);
  useEffect(() => {
    if (focusSearch) document.getElementById('search')?.focus({ preventScroll: true });
  }, [focusSearch]);
  // A restored playlist opens on the Playlist tab.
  useEffect(() => {
    let live = true;
    void restored?.then((had) => live && had && showTab('playlist'));
    return () => {
      live = false;
    };
  }, [restored]);
  // A new catalog source closes the open album and re-runs the search against it.
  useEffect(() => {
    let generation = source.get().generation;
    return source.subscribe(() => {
      if (source.get().generation === generation) return;
      generation = source.get().generation;
      setAlbum(null);
      search.refresh(queryRef.current);
    });
  }, [source, search]);

  // A followed deep link (NAP-INTENT) opens its view; playback was already started.
  const navRef = useRef(nav);
  navRef.current = nav;
  useEffect(() => {
    let applied = 0;
    const apply = () => {
      const { seq, view } = links.store.get();
      if (seq === applied || !view) return;
      applied = seq;
      const nav = navRef.current;
      if (view.kind === 'playlist') nav.showTab('playlist');
      else if (view.kind === 'artist') nav.showArtist(view.pubkey, view.name);
      else {
        nav.showTab('library');
        nav.openAlbum(view.album);
      }
    };
    apply();
    return links.store.subscribe(apply);
  }, [links]);

  useKeyboardShortcuts({
    keys: {
      z: engine.previous,
      x: playPressed,
      c: engine.pausePressed,
      v: engine.stop,
      b: () => engine.advance(false),
      s: engine.toggleShuffle,
      r: engine.cycleRepeat,
      l: () => showTab('library'),
      p: () => showTab('playlist'),
      f: () => {
        const item = engine.currentItem();
        const fav = item ? trackFavorite(item.event) : null;
        if (!fav || !has.storage) return;
        const adding = !favorites.has(favoriteKey(fav));
        void favorites
          .toggle(fav)
          .then((ok) => engine.flash(ok ? (adding ? 'FAV +' : 'FAV -') : 'ERR'));
      },
    },
    free: {
      ' ': () => void (engine.toggle() === 'empty' && showTab('library')),
      ArrowLeft: () => engine.seekBy(-5),
      ArrowRight: () => engine.seekBy(5),
      ArrowUp: () => engine.setVolume(Math.round(player.get().prefs.volume * 100 + 5) / 100),
      ArrowDown: () => engine.setVolume(Math.round(player.get().prefs.volume * 100 - 5) / 100),
    },
  });

  return (
    <ServicesContext.Provider value={services}>
      <NavContext.Provider value={nav}>
        <Deck onPlay={playPressed} onEject={openLibrary} />
        <Tabs shown={tab === 'playlist' ? 'playlist' : lib} onShow={showTab} />
        <PlaylistPanel />
        <LibraryPanel lib={lib} onSettings={() => setSettings(true)} />
        {settings && <SettingsDialog source={catalogSource} onClose={() => setSettings(false)} />}
        <ShareField />
      </NavContext.Provider>
    </ServicesContext.Provider>
  );
}
