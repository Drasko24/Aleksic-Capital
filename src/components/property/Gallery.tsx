'use client';

import Image from 'next/image';
import { useCallback, useEffect, useRef, useState } from 'react';
import { messages } from '@/i18n';
import { plural } from '@/lib/format';
import type { PropertyImage } from '@/lib/properties/types';
import { Icon } from '../ui/Icon';
import styles from './Gallery.module.css';

interface GalleryProps {
  images: PropertyImage[];
  title: string;
  /** Location shown over the photograph, e.g. "Seljanovo, Tivat". */
  place?: string;
}

/**
 * Property gallery.
 * - One large photograph: native swipe (scroll-snap) on touch, arrow buttons and
 *   ←/→ keys on desktop; location and counter over its lower edge.
 * - Thumbnail strip below selects a photograph.
 * - Clicking the photograph or "Sve fotografije" opens the lightbox: modal <dialog>,
 *   swipe + arrow keys + buttons, focus returns to the trigger.
 */
export function Gallery({ images, title, place }: GalleryProps) {
  const trackRef = useRef<HTMLUListElement>(null);
  const thumbsRef = useRef<HTMLUListElement>(null);
  const [slide, setSlide] = useState(0);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const count = images.length;
  const illustrative = images.some((img) => img.illustrative);

  // Target of a programmatic (smooth) scroll: intermediate scroll positions are ignored until
  // it is reached, so the counter and the selected thumbnail never flicker back.
  const targetRef = useRef<number | null>(null);
  const settleTimer = useRef<number | undefined>(undefined);

  const onTrackScroll = useCallback(() => {
    const track = trackRef.current;
    if (!track || track.clientWidth === 0) return;
    if (targetRef.current !== null) {
      if (Math.abs(track.scrollLeft - targetRef.current * track.clientWidth) < 2) targetRef.current = null;
      return;
    }
    setSlide(Math.round(track.scrollLeft / track.clientWidth));
  }, []);

  const goTo = useCallback(
    (index: number) => {
      const track = trackRef.current;
      if (!track || count === 0) return;
      const next = (index + count) % count;
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      targetRef.current = next;
      window.clearTimeout(settleTimer.current);
      settleTimer.current = window.setTimeout(() => (targetRef.current = null), 1200);
      track.scrollTo({ left: next * track.clientWidth, behavior: reduce ? 'instant' : 'smooth' });
      setSlide(next);
    },
    [count],
  );

  // Keep the active thumbnail visible inside its strip (without scrolling the page).
  useEffect(() => {
    const strip = thumbsRef.current;
    const thumb = strip?.children[slide] as HTMLElement | undefined;
    if (!strip || !thumb) return;
    const left = thumb.offsetLeft - strip.offsetLeft;
    if (left < strip.scrollLeft || left + thumb.offsetWidth > strip.scrollLeft + strip.clientWidth) {
      strip.scrollTo({ left: left - strip.clientWidth / 2 + thumb.offsetWidth / 2 });
    }
  }, [slide]);

  const open = (index: number, trigger: HTMLElement) => {
    triggerRef.current = trigger;
    setLightboxIndex(index);
  };

  if (count === 0) {
    return <div className={styles.empty} aria-hidden="true" />;
  }

  return (
    <div className={styles.gallery}>
      <div
        className={styles.stage}
        role="group"
        aria-roledescription="galerija"
        aria-label={`Galerija: ${title}`}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            goTo(slide + 1);
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            goTo(slide - 1);
          }
        }}
      >
        <ul ref={trackRef} role="list" className={styles.track} onScroll={onTrackScroll}>
          {images.map((image, index) => (
            <li key={image.src} className={styles.item} aria-hidden={index !== slide || undefined}>
              <button
                type="button"
                className={styles.open}
                tabIndex={index === slide ? 0 : -1}
                onClick={(e) => open(index, e.currentTarget)}
                aria-label={`Uvećaj fotografiju ${index + 1} od ${count}: ${image.alt}`}
              >
                <Image
                  src={image.src}
                  alt={image.alt}
                  fill
                  priority={index === 0}
                  quality={80}
                  sizes="(min-width: 1280px) 1200px, 100vw"
                  className={styles.image}
                />
              </button>
            </li>
          ))}
        </ul>

        {illustrative && <p className={styles.illustrative}>{messages.property.illustrativePhotos}</p>}

        {count > 1 && (
          <>
            <button type="button" className={`${styles.stageNav} ${styles.stagePrev}`} onClick={() => goTo(slide - 1)}>
              <Icon name="chevron-left" size={22} />
              <span className="visually-hidden">Prethodna fotografija</span>
            </button>
            <button type="button" className={`${styles.stageNav} ${styles.stageNext}`} onClick={() => goTo(slide + 1)}>
              <Icon name="chevron-right" size={22} />
              <span className="visually-hidden">Sljedeća fotografija</span>
            </button>
          </>
        )}

        <div className={styles.caption}>
          <p className={styles.place}>
            {place && <span className={styles.placeText}>{place} ·</span>}
            <span className={`${styles.counter} tabular`} aria-live="polite">
              {slide + 1} / {count}
            </span>
          </p>
          <button type="button" className={styles.viewAll} onClick={(e) => open(slide, e.currentTarget)}>
            <Icon name="expand" size={16} />
            <span>
              Sve fotografije <span className="tabular">({count})</span>
            </span>
          </button>
        </div>
      </div>

      {count > 1 && (
        <ul ref={thumbsRef} role="list" className={styles.thumbs} aria-label="Izbor fotografije">
          {images.map((image, index) => (
            <li key={image.src}>
              <button
                type="button"
                className={styles.thumb}
                aria-current={index === slide}
                aria-label={`Prikaži fotografiju ${index + 1} od ${count}`}
                onClick={() => goTo(index)}
              >
                <Image src={image.src} alt="" fill sizes="112px" quality={60} className={styles.image} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <Lightbox
        images={images}
        title={title}
        index={lightboxIndex}
        onIndexChange={setLightboxIndex}
        onClose={() => {
          setLightboxIndex(null);
          triggerRef.current?.focus();
        }}
      />
    </div>
  );
}

interface LightboxProps {
  images: PropertyImage[];
  title: string;
  index: number | null;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}

function Lightbox({ images, title, index, onIndexChange, onClose }: LightboxProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const trackRef = useRef<HTMLUListElement>(null);
  const isOpen = index !== null;
  const current = index ?? 0;
  const count = images.length;

  // Target of an in-flight programmatic scroll; intermediate scroll events are ignored until it settles,
  // so rapid arrow-key presses always step from the intended slide.
  const targetRef = useRef<number | null>(null);
  const settleTimer = useRef<number | undefined>(undefined);

  const scrollToIndex = useCallback((i: number, behavior: ScrollBehavior = 'smooth') => {
    const track = trackRef.current;
    if (!track) return;
    const left = i * track.clientWidth;
    if (Math.abs(track.scrollLeft - left) < 2) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    targetRef.current = i;
    window.clearTimeout(settleTimer.current);
    settleTimer.current = window.setTimeout(() => (targetRef.current = null), 1200);
    track.scrollTo({ left, behavior: reduce ? 'instant' : behavior });
  }, []);

  // Open/close the native modal dialog and jump to the requested photo.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      dialog.showModal();
      scrollToIndex(current, 'instant');
    }
    if (!isOpen && dialog.open) dialog.close();
    // `current` intentionally omitted: only the opening index matters here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, scrollToIndex]);

  const go = (delta: number) => {
    const next = (current + delta + count) % count;
    onIndexChange(next);
    scrollToIndex(next);
  };

  const onScroll = () => {
    const track = trackRef.current;
    if (!track || track.clientWidth === 0) return;
    const i = Math.round(track.scrollLeft / track.clientWidth);
    if (targetRef.current !== null) {
      if (Math.abs(track.scrollLeft - targetRef.current * track.clientWidth) < 2) targetRef.current = null;
      return;
    }
    if (i !== current) onIndexChange(i);
  };

  const image = images[current];

  return (
    <dialog
      ref={dialogRef}
      className={styles.lightbox}
      aria-label={`Fotografije: ${title}`}
      onClose={onClose}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          go(1);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          go(-1);
        }
      }}
    >
      <div className={styles.lightboxBar}>
        <p className={`${styles.lightboxCounter} tabular`} aria-live="polite">
          {current + 1} / {count}
          <span className="visually-hidden"> {plural(count, messages.property.photosCount)}</span>
        </p>
        <button type="button" className={styles.lightboxClose} onClick={onClose} autoFocus>
          <Icon name="close" size={24} />
          <span className="visually-hidden">Zatvori galeriju</span>
        </button>
      </div>

      <ul ref={trackRef} role="list" className={styles.lightboxTrack} onScroll={onScroll}>
        {images.map((img, i) => (
          <li key={img.src} className={styles.lightboxSlide} aria-hidden={i !== current}>
            {isOpen && Math.abs(i - current) <= 2 ? (
              <Image src={img.src} alt={img.alt} fill sizes="100vw" quality={80} className={styles.lightboxImage} />
            ) : null}
          </li>
        ))}
      </ul>

      {count > 1 && (
        <>
          <button type="button" className={`${styles.nav} ${styles.prev}`} onClick={() => go(-1)}>
            <Icon name="chevron-left" size={28} />
            <span className="visually-hidden">Prethodna fotografija</span>
          </button>
          <button type="button" className={`${styles.nav} ${styles.next}`} onClick={() => go(1)}>
            <Icon name="chevron-right" size={28} />
            <span className="visually-hidden">Sljedeća fotografija</span>
          </button>
        </>
      )}

      {image && (
        <p className={styles.lightboxCaption}>
          <span>{image.alt}</span>
          {image.credit && (
            <span className={styles.credit}>
              {image.credit}
              {image.illustrative ? ' · ilustrativna fotografija' : ''}
            </span>
          )}
        </p>
      )}
    </dialog>
  );
}
