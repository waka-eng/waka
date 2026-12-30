ALTER TABLE "hunches" ADD CONSTRAINT "hunches_profile_id_id_unique" UNIQUE("profile_id","id");--> statement-breakpoint
ALTER TABLE "line_reactions" ALTER COLUMN "top_of_mind_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "line_reactions" ALTER COLUMN "entry_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "line_reactions" ADD COLUMN "signal_id" uuid;--> statement-breakpoint
ALTER TABLE "line_reactions" ADD COLUMN "hunch_id" uuid;--> statement-breakpoint
ALTER TABLE "line_reactions" ADD CONSTRAINT "line_reactions_signal_fk" FOREIGN KEY ("profile_id","signal_id") REFERENCES "public"."signals"("profile_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "line_reactions" ADD CONSTRAINT "line_reactions_hunch_fk" FOREIGN KEY ("profile_id","hunch_id") REFERENCES "public"."hunches"("profile_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "line_reactions" ADD CONSTRAINT "line_reactions_signal_unique" UNIQUE("signal_id");--> statement-breakpoint
ALTER TABLE "line_reactions" ADD CONSTRAINT "line_reactions_hunch_unique" UNIQUE("hunch_id");--> statement-breakpoint
ALTER TABLE "line_reactions" ADD CONSTRAINT "line_reactions_of_one_check" CHECK (num_nonnulls("line_reactions"."entry_id", "line_reactions"."signal_id", "line_reactions"."hunch_id") = 1 AND ("line_reactions"."entry_id" IS NULL) = ("line_reactions"."top_of_mind_id" IS NULL));