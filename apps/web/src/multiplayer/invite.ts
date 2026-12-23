/**
 * An invite link looks like /?meet=4-9c1f03ab52: the room, then a mark that stands for whoever sent it.
 * The mark is made from their id and the date, so it can only be recognised by someone already in that room,
 * says nothing about who they are, and stops working after the next day.
 */
export interface Invite { room: number; mark: string }
const day = 86_400_000

export function readInvite(search: string, rooms: number): Invite | null {
  const found = /^(\d{1,2})-([0-9a-f]{10})$/.exec(new URLSearchParams(search).get('meet') ?? ''), room = Number(found?.[1])
  return found && room >= 1 && room <= rooms ? { room, mark: found[2]! } : null
}

export async function markOf(id: string, now: number): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`ssn-meet:${id}:${Math.floor(now / day)}`)))
  return [...hash.slice(0, 5)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Whether this is the person who sent the invite, today or yesterday. */
export async function sentBy(invite: Invite, id: string, now: number): Promise<boolean> {
  return (await markOf(id, now)) === invite.mark || (await markOf(id, now - day)) === invite.mark
}
