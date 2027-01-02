/**
 * Drizzle ORM schema — accounts.
 *
 * An account is the auth identity: one login (email+password and/or Google
 * OAuth), one person. It owns no memory of its own — every inspiration,
 * signal, and top of mind hangs off a *profile* (./schema-profiles.ts).
 *
 * That split is the point of the three-layer model: a person and the agents
 * working alongside them share one login but keep separate memories, so
 * "who can sign in" and "whose memory is this" stop being the same question.
 *
 * Display identity (name, avatar, locale, public handle) lives on the
 * profile, not here — a public profile page is a profile's surface, and an
 * agent profile has its own name.
 *
 * Conventions (repo-wide):
 *   - UUID primary keys generated server-side (defaultRandom()).
 *   - timestamptz everywhere, defaulting to NOW() at insert; updated_at is
 *     bumped in application code (Drizzle does not auto-update on UPDATE).
 */

import { relations, sql } from "drizzle-orm";
import { index, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { profiles } from "./schema-profiles";

export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    email: text("email").notNull(),
    /** bcrypt hash. Nullable so OAuth-only accounts are valid. */
    passwordHash: text("password_hash"),
    /*
     * WHEN THE ADDRESS WAS LAST PROVEN, or null if it never was (2026-11-29,
     * the coordinator's decision for the first visit; this reverses the
     * column's removal in drizzle/migrations/0010_the_address_stays_unproven.sql
     * ONLY as a record, and gates nothing a person does: joining, saving and
     * signing in never read it). Set by Google (`email_verified`), at sign in
     * and when a first visit is kept with Google; a password never proves it.
     * Read by one thing: `applyReproof` in `lib/account-reproof.ts`,
     * which drops an unproven password when the address is proven, and
     * leaves a proven account's password alone.
     */
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),

    /**
     * Google OIDC "sub" claim — the immutable subject identifier. Google's
     * docs are explicit that email and numeric id may change but sub never
     * does, so it is the only safe long-lived key. Nullable for
     * email/password accounts.
     */
    googleSub: text("google_sub"),

    /**
     * Sign in with Apple's "sub" claim: the stable identifier Apple gives
     * this person for this team. It is the ONLY key an Apple sign in is
     * found by: Apple sends the name once, may hand out a private relay
     * address, and may send no address at all on a later sign in
     * (`lib/apple-sign-in.ts`). Nullable, unique when present.
     */
    appleSub: text("apple_sub"),

    onboardingCompletedAt: timestamp("onboarding_completed_at", { withTimezone: true }),

    /**
     * Terms of Service / Privacy Policy agreement and 18+ age attestation
     * recorded at sign-up (`lib/legal-consent.ts`). Nullable so pre-existing
     * accounts remain untouched and returning sign-ins are never blocked.
     */
    termsVersion: text("terms_version"),
    privacyVersion: text("privacy_version"),
    legalAgreedAt: timestamp("legal_agreed_at", { withTimezone: true }),
    ageAttestedAt: timestamp("age_attested_at", { withTimezone: true }),

    /**
     * A FIRST VISIT THAT HAS NOT BEEN KEPT (founder, 2026-11-29: "the
     * onboarding experience needs to come first"). Set only on an account
     * made for a visitor before they chose a way back in; null on every
     * other account, and set to null the moment a guest keeps what they
     * saved (`lib/guest-accounts.ts`). Past this instant the account and
     * everything it owns is erased by the daily sweep, and no session may
     * act for it. The email on such an account is a placeholder in the
     * reserved `.invalid` domain, never an address anyone can receive at.
     */
    guestExpiresAt: timestamp("guest_expires_at", { withTimezone: true }),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    emailUnique: uniqueIndex("accounts_email_unique_idx").on(table.email),
    // Sparse-style: many rows may be NULL, but a present value must be
    // unique. Postgres allows multiple NULLs in a UNIQUE index, which is
    // exactly what email/password accounts need.
    googleSubUnique: uniqueIndex("accounts_google_sub_unique_idx").on(table.googleSub),
    appleSubUnique: uniqueIndex("accounts_apple_sub_unique_idx").on(table.appleSub),
    /* The daily sweep reads only unkept first visits, oldest first. */
    guestExpiryIdx: index("accounts_guest_expiry_idx").on(table.guestExpiresAt).where(sql`${table.guestExpiresAt} IS NOT NULL`),
  }),
);

export type Account = typeof accounts.$inferSelect;
export type NewAccount = typeof accounts.$inferInsert;

export const accountsRelations = relations(accounts, ({ many }) => ({
  profiles: many(profiles),
}));
