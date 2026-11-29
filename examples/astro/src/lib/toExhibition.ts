import type { ImageMetadata } from 'astro';
import { getImage } from 'astro:assets';
import { getEntries, type CollectionEntry } from 'astro:content';
import type { ArtworkInput, ExhibitionInput } from 'exhibition-tour';

/** Wall texture: big enough to look sharp up close, small enough for the GPU. */
const TEXTURE_WIDTH = 2048;
/** Lightbox image: for zooming in. */
const FULL_WIDTH = 4096;

async function imageUrl(image: ImageMetadata, width: number, quality: number): Promise<string> {
  // SVGs are passed through untouched; raster images get resized + converted.
  if (image.format === 'svg') return image.src;
  const result = await getImage({ src: image, width: Math.min(width, image.width), format: 'webp', quality });
  return result.src;
}

/**
 * Turns an `exhibitions` entry plus the referenced `artworks` into the data
 * <exhibition-tour> expects. Runs at build time (or on the server).
 */
export async function toExhibition(entry: CollectionEntry<'exhibitions'>): Promise<ExhibitionInput> {
  const { title, room, levels, labels, hang } = entry.data;
  const works = await getEntries(hang.map((h) => h.artwork));

  const usedIds = new Map<string, number>();
  const artworks: ArtworkInput[] = await Promise.all(
    hang.map(async (h, i) => {
      const work = works[i];
      if (!work) throw new Error(`Exhibition "${entry.id}": unknown artwork "${h.artwork.id}"`);
      const a = work.data;

      // The same work may hang twice in one show; ids must stay unique.
      const n = usedIds.get(work.id) ?? 0;
      usedIds.set(work.id, n + 1);
      const id = n === 0 ? work.id : `${work.id}-${n + 1}`;

      return {
        id,
        src: await imageUrl(a.image, TEXTURE_WIDTH, 82),
        fullSrc: await imageUrl(a.image, FULL_WIDTH, 90),
        size: { w: h.widthMeters ?? a.widthMeters },
        level: h.level,
        wall: h.wall,
        position: h.position,
        height: h.height,
        frame: h.frame,
        passepartout: h.passepartout,
        label: wallLabel(h.label, labels, a.labelText),
        title: a.title,
        artist: a.artist,
        year: a.year,
        alt: a.alt,
        // Markdown body, rendered by Astro from files in this repo → trusted HTML.
        descriptionHtml: work.rendered?.html,
        details: a.details,
        links: a.links,
      } satisfies ArtworkInput;
    }),
  );

  return { title, room, levels, labels, artworks };
}

/** The hang entry's label with the artwork's labelText filled in (an explicit `text` wins). */
function wallLabel(
  own: ArtworkInput['label'],
  shared: ArtworkInput['label'],
  text: string | undefined,
): ArtworkInput['label'] {
  if (own === false || (own === undefined && !shared)) return own;
  return { ...(text ? { text } : {}), ...(typeof own === 'object' ? own : {}) };
}

/** JSON that is safe to embed inside a <script> element. */
export function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replace(/[<\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
}
