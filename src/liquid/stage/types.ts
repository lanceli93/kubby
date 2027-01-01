import type { DomainId, StageKind } from "../domains";
import type { Rect } from "./math";
import type { PlateRun } from "./plate";

/** One poster, portrait or landscape card. Text arrives already localised. */
export interface StageItem {
  /** Unique inside its list (the same film may appear in two sections). */
  key: string;
  id: string;
  kind: StageKind;
  title: string;
  /** API paths, resolved with resolveImageSrc by the engine. */
  poster: string | null;
  blur: string | null;
  still: string | null;
  /** The picture behind its page, when `still` shows something else (an episode). */
  behind?: string | null;
  /** Personal rating → edge light, coating, halo. Pass null to switch effects off. */
  rating: number | null;
  /** Lines under the title on the slab. */
  rows: PlateRun[][];
  /** Changes whenever title / rows / rating change. */
  version: string;
  /** Text shown at rest: people's names, films without a poster. */
  label?: { title: string; sub?: string; align: "center" | "left"; lines: number };
  /** Two lines below the tile: title; year on the left, a score on the right in the tier's colour. */
  caption?: { title: string; sub?: string; right?: string; tier: number };
  /** Landscape card (continue watching): the picture is the still. */
  wide?: boolean;
  /** A library on the home shelf: up to seven posters in a case, `note` (how many films) next to the name. */
  box?: { posters: string[]; note: string };
  /** 0..1 resume line. */
  progress?: number;
}

export interface WallLayout {
  readonly count: number;
  readonly contentHeight: number;
  /** Height of the controls at the top; slabs stay below it. */
  readonly top: number;
  /** In content px: x from the left of the viewport, y from the top of the scroll content. */
  rect(index: number): Rect;
  /** Indexes touching [y0, y1], in order. */
  range(y0: number, y1: number): number[];
  hit(x: number, y: number): number;
  move(index: number, dir: "left" | "right" | "up" | "down"): number;
  /** Largest tile and largest landscape card, for texture sizes. */
  readonly tileW: number;
  readonly labelW: number;
}

/** What the wall shows. Lives on in the engine after the wall page unmounts. */
export interface WallSource {
  /** Same key = same list: positions are kept. Different key = re-sorted / re-filtered. */
  key: string;
  /** Whose wall this is. Another domain never gets to see it. */
  domain: DomainId;
  layout: WallLayout;
  item(index: number): StageItem | null;
  indexOf(id: string): number;
  /** Library these films belong to: they fly out of its box on the shelf (`b:<scope>`) and back into it. */
  scope?: string;
  /** Lines of text that scroll with the tiles. */
  headings?: readonly { y: number; x: number; text: string; sub?: string }[];
  /** Ask for items around an index that are not loaded yet. */
  request(index: number): void;
}

export interface StageScene {
  id: string;
  kind: StageKind;
  still: string | null;
  poster: string | null;
  blur?: string | null;
  rating?: number | null;
  /** Where the words are: shades the left (desktop), the lower part (phone), or everything alike. */
  scrim?: "left" | "bottom" | "even";
}

export type StageStatus = "off" | "booting" | "on" | "unsupported";
export type StageView = "none" | "wall" | "scene";

export interface StageSnapshot {
  status: StageStatus;
  view: StageView;
  sceneId: string | null;
  /** The picture has (nearly) filled the screen: fade page content in. */
  sceneReady: boolean;
}

export interface HoverInfo {
  item: StageItem;
  index: number;
  /** Where the slab comes to rest, viewport px. */
  rect: Rect;
}
