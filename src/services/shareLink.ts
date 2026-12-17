import { toSharedPayload } from '../domain/sharedTrip.ts';
import type { Trip } from '../domain/types.ts';

/**
 * Share links: a whole trip packed into the part of a web address after "#".
 *
 *   https://buh-kiddo.github.io/trailback/#trip=z<data>
 *
 * The part after "#" never leaves the phone when the link is opened (browsers
 * don't send it to the server), so trips are not uploaded anywhere: the link
 * itself carries the trip. <data> is the trip as JSON, compressed (deflate) and
 * written in URL-safe base64. A leading "z" marks compressed data, "j" plain
 * JSON (for browsers without CompressionStream).
 */

const MARKER = 'trip=';
/** Messaging apps handle links of a few thousand characters well; past this we simplify the path harder. */
const MAX_LINK_CHARS = 6000;
/** Path simplification tolerances (m), tried in order until the link is short enough. */
const TOLERANCES_M = [2, 4, 8, 15, 30];

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

async function pipe(bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream): Promise<Uint8Array<ArrayBuffer>> {
  const out = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

async function pack(value: unknown): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(value));
  if (typeof CompressionStream === 'undefined') return `j${toBase64Url(json)}`;
  return `z${toBase64Url(await pipe(json, new CompressionStream('deflate-raw')))}`;
}

/** Turns the data part of a link back into the JSON it holds. Throws a readable error if it can't. */
export async function unpackSharedData(data: string): Promise<unknown> {
  try {
    const bytes = fromBase64Url(data.slice(1));
    if (data[0] === 'j') return JSON.parse(new TextDecoder().decode(bytes));
    if (data[0] === 'z') return JSON.parse(new TextDecoder().decode(await pipe(bytes, new DecompressionStream('deflate-raw'))));
  } catch {
    /* fall through */
  }
  throw new Error('This link was cut short or changed. Ask for it to be sent again.');
}

/**
 * Builds the share link for a trip, simplifying the path more for long trips so
 * the link stays short. `appUrl` is the address of the web app (see share.ts).
 */
export async function createShareLink(trip: Trip, appUrl: string): Promise<string> {
  let link = '';
  for (const tolerance of TOLERANCES_M) {
    link = `${appUrl}#${MARKER}${await pack(toSharedPayload(trip, tolerance))}`;
    if (link.length <= MAX_LINK_CHARS) break;
  }
  return link;
}

/**
 * Finds the trip data in a link, or in a message containing a link (pasted text
 * often has words around it). Returns null if there is none.
 */
export function sharedDataIn(text: string): string | null {
  const at = text.indexOf(MARKER);
  if (at < 0) return null;
  const data = /^[A-Za-z0-9_-]+/.exec(text.slice(at + MARKER.length))?.[0];
  return data && data.length > 8 ? data : null;
}
