import type { ReelClip } from "../_components/ProductionReel";

/**
 * The moving footage for each shoot page.
 *
 * TWO KINDS, AND THEY ARE NOT MIXED IN ONE STRIP.
 *
 * TWO ORIGINS, AND THE FILE PATH IS WHICH ONE.
 *
 * Clips under /video/flying-dresses/shoots/generated/ are the ones the owner
 * supplied on 5 November 2026. Every one carries a C2PA manifest reading
 * `c2pa.created` with digitalsourcetype/trainedAlgorithmicMedia and the
 * generator "Runway". They are generated motion and are marked as such.
 *
 * Clips under /video/flying-dresses/shoots/photo/ are filmed. The Ain Sokhna
 * yacht clips arrived on 4 December 2026 as five HEVC camera originals
 * (IMG_4033, IMG_4098, IMG_4173, IMG_4190, IMG_4218), 1920x1080 at 29.97fps,
 * with no C2PA, no JUMBF and no generator string anywhere in their bytes.
 * Four are used; the fifth was composed for landscape with both subjects low
 * in frame and no 3:4 crop kept them, so it was left out rather than
 * published badly cropped.
 *
 * `shootAerial` is filmed too: a DJI drone pass over Fayoum. It stays in its
 * own structure because it is a single landscape plate rather than a strip.
 *
 * EVERYTHING HERE IS SILENT, AND THE REASON IS NO LONGER THE SAME FOR ALL OF
 * IT. That sentence used to read "none of the sources carried an audio
 * stream", which was true of the Runway files and is NOT true of the yacht
 * footage: those five .mov files each carry audio. It was dropped at encode
 * (`-an`), deliberately, because the strip autoplays muted and a track nobody
 * can hear is weight on a phone connection for nothing. Wind and engine
 * noise, not music, so there is no third party's recording being withheld.
 * Said plainly because a comment that is true of half the files is worse than
 * no comment.
 */

const G = "/video/flying-dresses/shoots/generated";
const P = "/photos/flying-dresses/shoots/generated";
/** Filmed footage and its posters, kept apart from the generated paths. */
const RV = "/video/flying-dresses/shoots/photo";
const RP = "/photos/flying-dresses/shoots/photo";

/**
 * The clips print no caption. The owner decided on 5 November 2026 that
 * generated imagery carries no visible label; see SHOW_GENERATED_CREDIT in
 * _lib/assets.ts for the whole note.
 *
 * `provenance` is what the file IS and never changes. `caption` is what the
 * page prints. Keeping them as two fields is the point: the check script
 * reads the first, the visitor sees the second, and nobody has to weaken the
 * record to change the design.
 */
const GENERATED_PROVENANCE = "Generated motion, art-directed by the owner";
const GENERATED_CAPTION = "";
/** What the yacht clips are. Read by the check script, never printed. */
const FILMED_PROVENANCE = "Filmed on the Ain Sokhna yacht session, supplied by the owner";

function reel(slug: string, n: number, alt: string): ReelClip & { provenance: string } {
  const id = `${slug}-reel-${n}`;
  return {
    id,
    mp4: `${G}/${id}.mp4`,
    webm: `${G}/${id}.webm`,
    poster: `${P}/poster-${id}.jpg`,
    width: 720,
    height: 1280,
    alt,
    caption: GENERATED_CAPTION,
    provenance: GENERATED_PROVENANCE,
  };
}

/**
 * A filmed clip. Same shape, different paths and a different provenance
 * string, so that nothing about where a file came from is inferred from
 * anything but where it sits on disk.
 *
 * 720x960 rather than 720x1280: brand.css crops every reel to 3/4 with
 * object-fit, so encoding at 3/4 is the frame the visitor actually sees and
 * spends no bytes on strips that get cropped away.
 */
function filmedReel(slug: string, n: number, alt: string): ReelClip & { provenance: string } {
  const id = `${slug}-reel-${n}`;
  return {
    id,
    mp4: `${RV}/${id}.mp4`,
    webm: `${RV}/${id}.webm`,
    poster: `${RP}/poster-${id}.jpg`,
    width: 720,
    height: 960,
    alt,
    caption: "",
    provenance: FILMED_PROVENANCE,
  };
}

export const shootReels: Record<string, (ReelClip & { provenance: string })[]> = {
  "white-desert": [1, 2, 3, 4].map((n) =>
    reel("white-desert", n, "A flying dress moving among the white chalk formations")
  ),
  fayoum: [1, 2, 3, 4, 5, 6].map((n) =>
    reel("fayoum", n, "A flying dress moving on the pale dunes of Fayoum")
  ),
  "red-sea-yacht": [
    filmedReel("red-sea-yacht", 1, "A turquoise flying dress moving on the bow of a yacht at sea"),
    filmedReel("red-sea-yacht", 2, "A pink flying dress moving on the bow of a yacht at sea"),
    filmedReel("red-sea-yacht", 3, "A pink flying dress and its train moving along a yacht's railing"),
    filmedReel("red-sea-yacht", 4, "A pink flying dress lifting in the wind on the bow of a yacht"),
  ],
};

/**
 * The clips as the CLIENT component receives them: no `provenance`.
 *
 * ProductionReel is a client component, so whatever it is handed is
 * serialized into the page's RSC payload and shipped to the browser. Passing
 * the whole record put "Generated motion, art-directed by the owner" into the
 * HTML source six times on the Fayoum page — invisible to a reader, since no
 * caption element renders, but present to anyone reading source, and of no
 * use to the component, which never reads the field.
 *
 * So the record stays on the server, where the check script reads it, and the
 * browser gets only what it needs to play a video.
 */
export function clipsFor(slug: string): ReelClip[] {
  return (shootReels[slug] ?? []).map((entry) => {
    const { provenance, ...clip } = entry;
    void provenance;
    return clip;
  });
}

export type AerialPlate = {
  mp4: string;
  poster: string;
  width: number;
  height: number;
  alt: string;
  caption: string;
};

export const shootAerial: Record<string, AerialPlate> = {
  fayoum: {
    mp4: "/video/flying-dresses/shoots/photo/fayoum-aerial.mp4",
    poster: "/photos/flying-dresses/shoots/photo/poster-fayoum-aerial.jpg",
    width: 1280,
    height: 720,
    alt: "An aerial pass over the pale dunes and lakes of Fayoum",
    caption: "Filmed over Fayoum from a drone",
  },
};
