CREATE TABLE "broadcast_item_dismissals" (
	"profile_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"dismissed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "broadcast_item_dismissals_pk" PRIMARY KEY("profile_id","item_id")
);
--> statement-breakpoint
ALTER TABLE "broadcast_item_dismissals" ADD CONSTRAINT "broadcast_item_dismissals_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "broadcast_item_dismissals" ADD CONSTRAINT "broadcast_item_dismissals_item_id_broadcast_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."broadcast_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "broadcast_item_dismissals_item_idx" ON "broadcast_item_dismissals" USING btree ("item_id");