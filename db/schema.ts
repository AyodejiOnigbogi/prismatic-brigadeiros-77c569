import { boolean, integer, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

// Whoever signs in with a confirmed email listed here gets Exco access.
export const excos = pgTable("excos", {
  email: text().primaryKey(), // always lowercase
  name: text().notNull(),
  code: text().notNull().unique(),
  title: text().notNull(),
});

export const students = pgTable("students", {
  id: text().primaryKey(), // Netlify Identity user id
  matric: text().notNull().unique(),
  name: text().notNull(),
  dept: text().notNull(),
  level: text().notNull(),
  email: text().notNull(),
  balance: integer().notNull().default(15000),
  verified: boolean().notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const bulletins = pgTable("bulletins", {
  id: serial().primaryKey(),
  tag: text().notNull(),
  title: text().notNull(),
  body: text().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
