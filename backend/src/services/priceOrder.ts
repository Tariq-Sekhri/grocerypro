import type { Prisma } from "../../../shared/prisma-types";

/** Newest price first by when it took effect, so a price recorded later for an old trip does not replace newer prices. */
export const latestPriceFirst: Prisma.item_price_historyOrderByWithRelationInput[] = [{ effective_date: "desc" }, { item_price_history_id: "desc" }];
