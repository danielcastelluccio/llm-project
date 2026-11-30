import { sql } from "drizzle-orm";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const threads = sqliteTable("threads", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: text("user_id").notNull(),
  title: text("title").notNull().default("New problem"),
  problem: text("problem").notNull().default(""),
  activeProblem: text("active_problem").notNull().default(""),
  results: text("results").notNull().default("[]"),
  turns: text("turns").notNull().default("[]"),
  photoKey: text("photo_key"),
  draftPhotoKey: text("draft_photo_key"),
  practiceState: text("practice_state"),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});
