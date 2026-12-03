import { useEffect, useRef, useState } from 'react';
import { app } from '../state/app';
import {
  downloadImage,
  extractUrl,
  imagesFromPasteEvent,
  isHttpUrl,
  readClipboard,
  takeSharedPayload,
} from '../lib/webimage';
import { PageBar } from './ItemPage';
import { PENDING_LINK_KEY, importText } from './importNav';
import { looksLikeImport } from '../lib/importText';
import { isIOS } from '../lib/platform';
import { go } from './hooks';
import { Icon } from './Icon';

type Msg = { kind: 'error' | 'info'; text: string };

export function AddFromWebPage({ shared, wish = false }: { shared: boolean; wish?: boolean }) {
  // Arriving from "Paste from clipboard" with a product page link.
  const [pendingLink] = useState(() => {
    try {
      return sessionStorage.getItem(PENDING_LINK_KEY) ?? '';
    } catch {
      return '';
    }
  });
  useEffect(() => {
    try {
      sessionStorage.removeItem(PENDING_LINK_KEY);
    } catch {
      /* ignore */
    }
  }, []);
  const [link, setLink] = useState(pendingLink);
  const [msg, setMsg] = useState<Msg | undefined>(
    pendingLink
      ? { kind: 'info', text: 'The clipboard had a product link (saved below). Now copy the product photo and tap Paste image.' }
      : undefined,
  );
  const [imageUrl, setImageUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const gallery = useRef<HTMLInputElement>(null);
  const linkRef = useRef(link);
  useEffect(() => {
    linkRef.current = link;
  }, [link]);

  const addImages = async (images: Blob[], productLink = linkRef.current) => {
    setBusy(true);
    setMsg(undefined);
    try {
      const ids = await app.addPhotos(images, {
        link: isHttpUrl(productLink) ? productLink : '',
        fromWeb: true,
        wish,
      });
      go(ids.length === 1 ? `/scan/${ids[0]}` : '/scan', true);
    } catch (e) {
      setMsg({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  // Something shared from another app (Android share sheet).
  useEffect(() => {
    if (!shared) return;
    let alive = true;
    void takeSharedPayload().then((p) => {
      if (!alive || !p) return;
      const url = extractUrl(p.text) ?? '';
      if (p.files.length) void addImages(p.files, url);
      else if (url) {
        setLink(url);
        setMsg({ kind: 'info', text: 'Link saved. Now add the product photo below.' });
      }
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shared]);

  // Ctrl/Cmd+V of an image anywhere on the page (desktop, iPad keyboard).
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const imgs = imagesFromPasteEvent(e);
      if (imgs.length) {
        e.preventDefault();
        void addImages(imgs);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fromAddress = async (address: string) => {
    setBusy(true);
    setMsg(undefined);
    try {
      const blob = await downloadImage(address);
      await addImages([blob]);
    } catch (e) {
      setMsg({ kind: 'error', text: (e as Error).message });
      setBusy(false);
    }
  };

  const pasteImage = async () => {
    setMsg(undefined);
    try {
      const { images, text } = await readClipboard();
      if (images.length) return void (await addImages(images));
      if (looksLikeImport(text)) return importText(text!);
      const url = extractUrl(text);
      if (!url) {
        setMsg({
          kind: 'error',
          text: 'No image on the clipboard. On the shop page, press and hold the product photo, tap Copy, then come back and tap “Paste image”.',
        });
        return;
      }
      // A copied link: maybe the image's own address, maybe the product page.
      setBusy(true);
      try {
        await addImages([await downloadImage(url)]);
      } catch {
        setBusy(false);
        if (!link) setLink(url);
        setMsg({
          kind: 'info',
          text: 'The clipboard had a link, not a photo, so it is saved as the product link. Now copy the product photo itself and tap “Paste image” again.',
        });
      }
    } catch (e) {
      const denied = (e as Error).name === 'NotAllowedError';
      setMsg({
        kind: 'error',
        text: denied
          ? 'Clipboard access was blocked. Allow it when the browser asks, or long-press the field below and paste the image address instead.'
          : (e as Error).message,
      });
    }
  };

  return (
    <div className="page add-web">
      <PageBar title={wish ? "Add to wishlist" : "Add from the web"} />
      <input
        ref={gallery}
        type="file"
        accept="image/*"
        multiple
        hidden
        data-testid="web-gallery-input"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (files.length) void addImages(files);
        }}
      />
      <p className="lead">
        Bought something online? Use the shop&rsquo;s photo instead of scanning it. Shop photos on a
        clean background make the nicest catalogue.
      </p>

      <button className="banner info as-link" onClick={() => go('/import')}>
        <Icon name="sparkle" />
        <span>
          <b>No API key?</b> Let Claude in the Claude app fill in the details from the link. Tap to see how →
        </span>
      </button>

      <section className="card form">
        <h2>
          <span className="step">1</span> Product link <span className="hint">(optional)</span>
        </h2>
        <label className="field">
          <span className="sr-only">Product link</span>
          <input
            className="input"
            type="url"
            inputMode="url"
            autoCapitalize="off"
            placeholder="https://shop.com/product…"
            value={link}
            onChange={(e) => setLink(e.target.value)}
          />
        </label>
        <p className="hint-block">Saved with the item. It also helps Claude work out the product and brand.</p>
      </section>

      <section className="card form">
        <h2>
          <span className="step">2</span> Product photo
        </h2>
        <button className="btn primary big" disabled={busy} onClick={pasteImage}>
          {busy ? <span className="spinner" /> : <Icon name="clipboard" />} Paste image
        </button>
        <p className="hint-block">
          On the shop page, <b>press and hold the photo → Copy</b>, then come back and tap Paste image.
          A saved image or screenshot works too.
          {isIOS() && ' On iPhone, tap the small “Paste” bubble that appears after tapping the button.'}
        </p>
        <button className="btn big" disabled={busy} onClick={() => gallery.current?.click()}>
          <Icon name="images" /> Choose from photos
        </button>

        <form
          className="url-row"
          onSubmit={(e) => {
            e.preventDefault();
            if (isHttpUrl(imageUrl)) void fromAddress(imageUrl);
            else setMsg({ kind: 'error', text: 'That is not a web address.' });
          }}
        >
          <label className="field">
            <span className="field-label">Or paste the image address</span>
            <input
              className="input"
              type="url"
              inputMode="url"
              autoCapitalize="off"
              placeholder="https://…/photo.jpg"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
            />
          </label>
          <button className="btn" disabled={busy || !imageUrl.trim()}>
            Add
          </button>
        </form>
      </section>

      {msg && (
        <div className={`banner ${msg.kind === 'error' ? 'error' : 'info'}`} role="status">
          <Icon name={msg.kind === 'error' ? 'alert' : 'link'} /> {msg.text}
        </div>
      )}
    </div>
  );
}
