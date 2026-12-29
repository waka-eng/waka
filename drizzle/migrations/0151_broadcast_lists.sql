CREATE TABLE "account_activity_days" (
	"account_id" uuid NOT NULL,
	"day" date NOT NULL,
	CONSTRAINT "account_activity_days_pk" PRIMARY KEY("account_id","day")
);
--> statement-breakpoint
CREATE TABLE "broadcast_item_dismissals" (
	"profile_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"dismissed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "broadcast_item_dismissals_pk" PRIMARY KEY("profile_id","item_id")
);
--> statement-breakpoint
CREATE TABLE "broadcast_item_saves" (
	"profile_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"inspiration_id" uuid,
	"item_revision" integer NOT NULL,
	"times" integer DEFAULT 1 NOT NULL,
	"saved_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "broadcast_item_saves_pk" PRIMARY KEY("profile_id","item_id"),
	CONSTRAINT "broadcast_item_saves_item_revision_check" CHECK ("broadcast_item_saves"."item_revision" >= 1),
	CONSTRAINT "broadcast_item_saves_times_check" CHECK ("broadcast_item_saves"."times" >= 1)
);
--> statement-breakpoint
CREATE TABLE "broadcast_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"list_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"kind" text DEFAULT 'text' NOT NULL,
	"body" text NOT NULL,
	"secondary_text" text,
	"attribution" text,
	"url" text,
	"revision" integer DEFAULT 1 NOT NULL,
	"removed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "broadcast_items_position_check" CHECK ("broadcast_items"."position" >= 0),
	CONSTRAINT "broadcast_items_kind_check" CHECK ("broadcast_items"."kind" IN ('text', 'link')),
	CONSTRAINT "broadcast_items_body_check" CHECK (length(btrim("broadcast_items"."body")) BETWEEN 1 AND 2000),
	CONSTRAINT "broadcast_items_secondary_text_check" CHECK ("broadcast_items"."secondary_text" IS NULL OR length(btrim("broadcast_items"."secondary_text")) BETWEEN 1 AND 2000),
	CONSTRAINT "broadcast_items_attribution_check" CHECK ("broadcast_items"."attribution" IS NULL OR length(btrim("broadcast_items"."attribution")) BETWEEN 1 AND 160),
	CONSTRAINT "broadcast_items_url_check" CHECK (("broadcast_items"."kind" = 'link' AND "broadcast_items"."url" IS NOT NULL AND "broadcast_items"."url" ~ '^https?://[^[:space:]]+$' AND length("broadcast_items"."url") <= 2048) OR ("broadcast_items"."kind" = 'text' AND "broadcast_items"."url" IS NULL)),
	CONSTRAINT "broadcast_items_revision_check" CHECK ("broadcast_items"."revision" >= 1)
);
--> statement-breakpoint
CREATE TABLE "broadcast_list_reads" (
	"profile_id" uuid NOT NULL,
	"list_id" uuid NOT NULL,
	"first_opened_at" timestamp with time zone,
	"cue_dismissed_at" timestamp with time zone,
	CONSTRAINT "broadcast_list_reads_pk" PRIMARY KEY("profile_id","list_id")
);
--> statement-breakpoint
CREATE TABLE "broadcast_lists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"audience" text NOT NULL,
	"group_id" uuid,
	"group_moment_id" uuid,
	"created_by_profile_id" uuid,
	"title" text NOT NULL,
	"intro" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"source_kind" text DEFAULT 'manual' NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"published_at" timestamp with time zone,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "broadcast_lists_audience_check" CHECK ("broadcast_lists"."audience" IN ('everyone', 'cohort')),
	CONSTRAINT "broadcast_lists_status_check" CHECK ("broadcast_lists"."status" IN ('draft', 'published', 'archived')),
	CONSTRAINT "broadcast_lists_source_kind_check" CHECK ("broadcast_lists"."source_kind" IN ('manual', 'tiro', 'captain', 'external')),
	CONSTRAINT "broadcast_lists_audience_group_check" CHECK (("broadcast_lists"."audience" = 'cohort') = ("broadcast_lists"."group_id" IS NOT NULL)),
	CONSTRAINT "broadcast_lists_moment_group_check" CHECK ("broadcast_lists"."group_moment_id" IS NULL OR "broadcast_lists"."group_id" IS NOT NULL),
	CONSTRAINT "broadcast_lists_title_check" CHECK (length(btrim("broadcast_lists"."title")) BETWEEN 1 AND 160),
	CONSTRAINT "broadcast_lists_intro_check" CHECK ("broadcast_lists"."intro" IS NULL OR length(btrim("broadcast_lists"."intro")) BETWEEN 1 AND 400),
	CONSTRAINT "broadcast_lists_revision_check" CHECK ("broadcast_lists"."revision" >= 1),
	CONSTRAINT "broadcast_lists_status_times_check" CHECK (("broadcast_lists"."status" = 'draft' AND "broadcast_lists"."published_at" IS NULL AND "broadcast_lists"."archived_at" IS NULL) OR ("broadcast_lists"."status" = 'published' AND "broadcast_lists"."published_at" IS NOT NULL AND "broadcast_lists"."archived_at" IS NULL) OR ("broadcast_lists"."status" = 'archived' AND "broadcast_lists"."archived_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "inspirations" DROP CONSTRAINT "inspirations_arrived_via_check";--> statement-breakpoint
ALTER TABLE "account_activity_days" ADD CONSTRAINT "account_activity_days_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "broadcast_item_dismissals" ADD CONSTRAINT "broadcast_item_dismissals_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "broadcast_item_dismissals" ADD CONSTRAINT "broadcast_item_dismissals_item_id_broadcast_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."broadcast_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "broadcast_item_saves" ADD CONSTRAINT "broadcast_item_saves_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "broadcast_item_saves" ADD CONSTRAINT "broadcast_item_saves_item_id_broadcast_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."broadcast_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "broadcast_item_saves" ADD CONSTRAINT "broadcast_item_saves_inspiration_fk" FOREIGN KEY ("profile_id","inspiration_id") REFERENCES "public"."inspirations"("profile_id","id") ON DELETE SET NULL ("inspiration_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "broadcast_items" ADD CONSTRAINT "broadcast_items_list_id_broadcast_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."broadcast_lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "broadcast_list_reads" ADD CONSTRAINT "broadcast_list_reads_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "broadcast_list_reads" ADD CONSTRAINT "broadcast_list_reads_list_id_broadcast_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."broadcast_lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "broadcast_lists" ADD CONSTRAINT "broadcast_lists_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "broadcast_lists" ADD CONSTRAINT "broadcast_lists_created_by_profile_id_profiles_id_fk" FOREIGN KEY ("created_by_profile_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "broadcast_lists" ADD CONSTRAINT "broadcast_lists_moment_fk" FOREIGN KEY ("group_id","group_moment_id") REFERENCES "public"."group_moments"("group_id","id") ON DELETE SET NULL ("group_moment_id") ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_activity_days_day_idx" ON "account_activity_days" USING btree ("day");--> statement-breakpoint
CREATE INDEX "broadcast_item_dismissals_item_idx" ON "broadcast_item_dismissals" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "broadcast_item_saves_item_idx" ON "broadcast_item_saves" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "broadcast_item_saves_profile_inspiration_idx" ON "broadcast_item_saves" USING btree ("profile_id","inspiration_id");--> statement-breakpoint
CREATE INDEX "broadcast_items_list_position_idx" ON "broadcast_items" USING btree ("list_id","position");--> statement-breakpoint
CREATE INDEX "broadcast_list_reads_list_idx" ON "broadcast_list_reads" USING btree ("list_id");--> statement-breakpoint
CREATE INDEX "broadcast_lists_audience_status_idx" ON "broadcast_lists" USING btree ("audience","status","published_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "broadcast_lists_group_status_idx" ON "broadcast_lists" USING btree ("group_id","status","published_at" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "inspirations" ADD CONSTRAINT "inspirations_arrived_via_check" CHECK ("inspirations"."arrived_via" IS NULL OR "inspirations"."arrived_via" IN ('share', 'import', 'chat', 'list'));