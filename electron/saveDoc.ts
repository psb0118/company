import { z } from 'zod';

export const SLOT_PATTERN = /^(autosave|slot[1-3])$/;
export const MAX_SAVE_BYTES = 24 * 1024 * 1024;

const MetaSchema = z
  .object({
    companyName: z.string().min(1).max(60),
    day: z.number().int().min(0),
    cash: z.number().finite(),
    netWorth: z.number().finite(),
  })
  .strict();

export const SaveDocSchema = z
  .object({
    slot: z.string().regex(SLOT_PATTERN),
    label: z.string().min(1).max(80),
    version: z.number().int().min(1).max(999),
    savedAt: z.string().min(10).max(40),
    meta: MetaSchema,
    world: z.record(z.unknown()),
  })
  .strict();

export type SaveDoc = z.infer<typeof SaveDocSchema>;

/** Reject oversized or malformed documents before they reach the database. */
export function validateSaveDoc(raw: unknown): SaveDoc {
  const size = Buffer.byteLength(JSON.stringify(raw ?? {}), 'utf8');
  if (size > MAX_SAVE_BYTES) throw new Error('세이브 데이터가 너무 큽니다.');
  return SaveDocSchema.parse(raw);
}

export function assertSaveSlot(slot: unknown): string {
  if (typeof slot !== 'string' || !SLOT_PATTERN.test(slot)) {
    throw new Error('허용되지 않은 저장 슬롯입니다.');
  }
  return slot;
}
