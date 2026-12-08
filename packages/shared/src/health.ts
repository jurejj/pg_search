import { z } from 'zod';

export const healthResponseSchema = z.object({
  status: z.literal('ok'),
  db: z.object({
    connected: z.boolean(),
    version: z.string(),
    database: z.string(),
    serverTime: z.string(),
  }),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
