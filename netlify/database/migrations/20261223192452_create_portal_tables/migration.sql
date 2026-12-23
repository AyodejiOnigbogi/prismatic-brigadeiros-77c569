CREATE TABLE "bulletins" (
	"id" serial PRIMARY KEY,
	"tag" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "excos" (
	"email" text PRIMARY KEY,
	"name" text NOT NULL,
	"code" text NOT NULL UNIQUE,
	"title" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "students" (
	"id" text PRIMARY KEY,
	"matric" text NOT NULL UNIQUE,
	"name" text NOT NULL,
	"dept" text NOT NULL,
	"level" text NOT NULL,
	"email" text NOT NULL,
	"balance" integer DEFAULT 15000 NOT NULL,
	"verified" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
