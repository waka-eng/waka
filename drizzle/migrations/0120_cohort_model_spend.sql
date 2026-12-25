CREATE TABLE "cohort_model_spend" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"account_id" uuid,
	"month" date NOT NULL,
	"micros" bigint DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cohort_model_spend_group_month_account" UNIQUE("group_id","month","account_id"),
	CONSTRAINT "cohort_model_spend_micros" CHECK ("cohort_model_spend"."micros" >= 0)
);
--> statement-breakpoint
ALTER TABLE "cohort_model_spend" ADD CONSTRAINT "cohort_model_spend_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cohort_model_spend" ADD CONSTRAINT "cohort_model_spend_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;