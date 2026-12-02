import { forwardRef, useImperativeHandle, useRef } from 'react';
import { app } from '../state/app';
import { go } from './hooks';
import { Icon } from './Icon';
import { pasteNewItem } from './usePaste';
import { liveCameraSupported, smartCameraOn } from '../lib/segment';

export interface CaptureHandle {
  openCamera(): void;
  openGallery(): void;
}

/**
 * Hidden file inputs for the camera and the photo library (openCamera opens
 * the in-app camera instead when it is on).
 * open*() must be called synchronously inside a click handler (browser rule).
 */
export const CaptureInputs = forwardRef<CaptureHandle, { onAdded?: (ids: string[]) => void }>(
  function CaptureInputs({ onAdded }, ref) {
    const cam = useRef<HTMLInputElement>(null);
    const gal = useRef<HTMLInputElement>(null);
    useImperativeHandle(ref, () => ({
      // The in-app camera (live outline + cut-out), unless it is switched off.
      openCamera: () => (smartCameraOn() && liveCameraSupported() ? go('/camera') : cam.current?.click()),
      openGallery: () => gal.current?.click(),
    }));

    const handle = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files ?? []);
      e.target.value = '';
      if (!files.length) return;
      let ids: string[];
      try {
        ids = await app.addPhotos(files);
      } catch (err) {
        alert((err as Error).message);
        return;
      }
      if (onAdded) onAdded(ids);
      else if (ids.length === 1) go(`/scan/${ids[0]}`);
      else go('/scan');
    };

    return (
      <>
        <input
          ref={cam}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          data-testid="camera-input"
          onChange={handle}
        />
        <input
          ref={gal}
          type="file"
          accept="image/*"
          multiple
          hidden
          data-testid="gallery-input"
          onChange={handle}
        />
      </>
    );
  },
);

export function CaptureBar({ compact = false }: { compact?: boolean }) {
  const ref = useRef<CaptureHandle>(null);
  return (
    <div className={`capture-bar ${compact ? 'compact' : ''}`}>
      <CaptureInputs ref={ref} />
      <button className="btn primary big" onClick={() => ref.current?.openCamera()}>
        <Icon name="camera" /> Take photo
      </button>
      <button className="btn big" onClick={() => ref.current?.openGallery()}>
        <Icon name="images" /> From gallery
      </button>
      <button className="btn big" onClick={() => void pasteNewItem()}>
        <Icon name="clipboard" /> Paste
      </button>
      <button className="btn big" onClick={() => go('/add')}>
        <Icon name="globe" /> Shop website
      </button>
    </div>
  );
}
