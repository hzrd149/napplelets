import { useRef, useState } from 'preact/hooks';
import { useArtwork } from '../hooks/useArtwork';
import { useVisible } from '../hooks/useVisible';
import { Icon } from './Icon';

interface Props {
  url: string;
  id?: string;
  /** Wait until the box nears the viewport before fetching. */
  lazy?: boolean;
  block?: boolean;
}

/** Cover art over a disc placeholder; the image fades in once it has loaded. */
export function Art({ url, id, lazy = false, block = false }: Props) {
  const ref = useRef<HTMLElement>(null);
  const visible = useVisible(ref, lazy);
  const src = useArtwork(url, visible);
  const [loaded, setLoaded] = useState('');
  const Tag = block ? 'div' : 'span';
  return (
    <Tag
      ref={ref as never}
      id={id}
      class={'art' + (src && loaded === src ? ' loaded' : '')}
      aria-hidden={block ? 'true' : undefined}
    >
      <Icon name="disc" hidden={false} />
      {src && <img key={src} alt="" src={src} onLoad={() => setLoaded(src)} />}
    </Tag>
  );
}
