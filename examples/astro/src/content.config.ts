import { defineCollection, reference } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

/**
 * Two collections:
 *  - artworks:    one Markdown file per work. Frontmatter = facts, body = description.
 *  - exhibitions: a room (optionally over several levels) plus a hanging list. Where and how a work hangs
 *                 (wall, frame, passepartout) belongs to the exhibition, so the
 *                 same work can hang differently in another show.
 */

const artworks = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/artworks' }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      artist: z.string().optional(),
      year: z.string().optional(),
      image: image(),
      /** Image width on the wall in meters (height follows the aspect ratio). */
      widthMeters: z.number().positive(),
      alt: z.string().optional(),
      /** Short text for the wall label beside the work (the Markdown body is the long description). */
      labelText: z.string().optional(),
      details: z.array(z.object({ label: z.string(), value: z.string() })).default([]),
      links: z.array(z.object({ label: z.string(), href: z.string() })).default([]),
    }),
});

const frame = z.object({
  preset: z.enum(['oak', 'walnut', 'black', 'gold', 'white', 'none']).default('oak'),
  profile: z.enum(['flat', 'classic', 'box']).optional(),
  width: z.number().positive().optional(),
  depth: z.number().positive().optional(),
});

/** Wall label: true / false, or where and how it hangs. The text defaults to the artwork's labelText. */
const label = z.union([
  z.boolean(),
  z.object({
    side: z.enum(['right', 'left', 'below']).optional(),
    text: z.string().optional(),
    width: z.number().positive().optional(),
    height: z.number().positive().optional(),
  }),
]);

const sides = z.object({ top: z.number(), right: z.number(), bottom: z.number(), left: z.number() });

const passepartout = z.object({
  width: z.union([z.number().positive(), sides]).optional(),
  color: z.string().optional(),
  bevel: z.boolean().optional(),
});

const exhibitions = defineCollection({
  loader: glob({ pattern: '**/*.json', base: './src/content/exhibitions' }),
  schema: z.object({
    title: z.string(),
    intro: z.string().optional(),
    room: z
      .object({
        shape: z.enum(['rect', 'L', 'circle', 'ring']).optional(),
        /** For 'circle' and 'ring'. */
        radius: z.number().positive().optional(),
        innerRadius: z.number().positive().optional(),
        width: z.number().positive().optional(),
        depth: z.number().positive().optional(),
        height: z.number().positive().optional(),
        wallColor: z.string().optional(),
        floor: z.enum(['oak', 'concrete']).optional(),
        /** For shape 'L': the cut-out corner. */
        notch: z
          .object({
            width: z.number().positive().optional(),
            depth: z.number().positive().optional(),
            corner: z.enum(['ne', 'nw', 'se', 'sw']).optional(),
          })
          .optional(),
      })
      .default({}),
    /** Floors with the room's shape, bottom first; each can have its own theme and look. */
    levels: z
      .array(
        z.object({
          id: z.string(),
          title: z.string().optional(),
          /** Short name on the map's level button, e.g. "0" or "EG". */
          label: z.string().optional(),
          wallColor: z.string().optional(),
          floor: z.enum(['oak', 'concrete']).optional(),
        }),
      )
      .optional(),
    /** Wall labels for every work in this show; a hang entry's `label` overrides it. */
    labels: label.optional(),
    /** Hanging order = guided tour order (per level). */
    hang: z.array(
      z.object({
        artwork: reference('artworks'),
        /** Level id; required when the exhibition has levels. */
        level: z.string().optional(),
        /** Depends on room.shape: north | south | east | west (+ inner-* in an L), wall (circle), outer | inner (ring). Checked when the tour loads. */
        wall: z.string(),
        position: z.number().default(0),
        height: z.number().positive().optional(),
        /** Overrides the artwork's widthMeters for this show. */
        widthMeters: z.number().positive().optional(),
        frame: frame.optional(),
        passepartout: passepartout.optional(),
        label: label.optional(),
      }),
    ),
  }),
});

export const collections = { artworks, exhibitions };
