/**
 * Drizzle ORM schema — OAuth 2.1 for Hosted Remote MCP (`/mcp`) and durable
 * Postgres rate-limit tables (`account_mcp_limits`, `oauth_rate_limits`).
 *
 * Security invariants:
 * - Every issued token (`oauth_tokens`) and auth code (`oauth_codes`) is
 *   stored only as a SHA-256 hex digest — never plaintext.
 * - Every grant (`oauth_grants`) belongs to one human profile (`ON DELETE CASCADE`)
 *   and carries an explicit capability (`read_only` or `read_capture`), matching
 *   the narrow `keyScoped` security boundary of personal keeper keys.
 * - Refresh tokens rotate on every use (`rotated_at`); replaying a rotated token
 *   revokes the entire grant and all its tokens immediately.
 * - `account_mcp_limits` and `oauth_rate_limits` enforce atomic cross-container
 *   rate limits directly in Postgres without extra infrastructure.
 */
import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

import { accounts } from './schema-accounts';
import { profiles } from './schema-profiles';

export const oauthGrantAccessValues = ['read_only', 'read_capture'] as const;
export type OAuthGrantAccess = (typeof oauthGrantAccessValues)[number];

export const oauthTokenKindValues = ['access', 'refresh'] as const;
export type OAuthTokenKind = (typeof oauthTokenKindValues)[number];

export const oauthClients = pgTable(
  'oauth_clients',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    clientName: text('client_name').notNull(),
    /** Canonical host of the primary redirect URI (e.g. `claude.ai`, `chatgpt.com`, `127.0.0.1`). */
    clientHost: text('client_host').notNull(),
    redirectUris: text('redirect_uris').array().notNull(),
    tokenEndpointAuthMethod: text('token_endpoint_auth_method').notNull().default('none'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  },
  (table) => ({
    hostCreatedIdx: index('oauth_clients_host_created_idx').on(table.clientHost, table.createdAt),
    createdIdx: index('oauth_clients_created_idx').on(table.createdAt),
    shape: check(
      'oauth_clients_shape',
      sql`char_length(btrim(${table.clientName})) BETWEEN 1 AND 120 AND char_length(btrim(${table.clientHost})) BETWEEN 1 AND 255 AND cardinality(${table.redirectUris}) BETWEEN 1 AND 5 AND ${table.tokenEndpointAuthMethod} IN ('none')`,
    ),
  }),
);

export type OAuthClient = typeof oauthClients.$inferSelect;
export type NewOAuthClient = typeof oauthClients.$inferInsert;

export const oauthAuthRequests = pgTable(
  'oauth_auth_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    clientId: uuid('client_id')
      .notNull()
      .references(() => oauthClients.id, { onDelete: 'cascade' }),
    redirectUri: text('redirect_uri').notNull(),
    codeChallenge: text('code_challenge').notNull(),
    codeChallengeMethod: text('code_challenge_method').notNull().default('S256'),
    scope: text('scope').notNull().default('memory:read'),
    /** Audience resource URI (RFC 8707), e.g. `https://waka.im/mcp`. */
    resource: text('resource').notNull(),
    state: text('state'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
  },
  (table) => ({
    clientCreatedIdx: index('oauth_auth_requests_client_idx').on(table.clientId, table.createdAt),
    expiresIdx: index('oauth_auth_requests_expires_idx').on(table.expiresAt),
    shape: check(
      'oauth_auth_requests_shape',
      sql`${table.codeChallengeMethod} = 'S256' AND char_length(${table.codeChallenge}) BETWEEN 43 AND 128 AND char_length(${table.redirectUri}) BETWEEN 8 AND 512 AND char_length(${table.resource}) BETWEEN 8 AND 256`,
    ),
  }),
);

export type OAuthAuthRequest = typeof oauthAuthRequests.$inferSelect;

export const oauthGrants = pgTable(
  'oauth_grants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    profileId: uuid('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    clientId: uuid('client_id')
      .notNull()
      .references(() => oauthClients.id, { onDelete: 'cascade' }),
    clientName: text('client_name').notNull(),
    clientHost: text('client_host').notNull(),
    access: text('access').$type<OAuthGrantAccess>().notNull().default('read_only'),
    resource: text('resource').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (table) => ({
    profileCreatedIdx: index('oauth_grants_profile_idx').on(table.profileId, table.createdAt),
    clientIdx: index('oauth_grants_client_idx').on(table.clientId),
    shape: check(
      'oauth_grants_shape',
      sql`${table.access} IN ('read_only', 'read_capture') AND char_length(btrim(${table.clientName})) BETWEEN 1 AND 120 AND char_length(btrim(${table.clientHost})) BETWEEN 1 AND 255 AND char_length(${table.resource}) BETWEEN 8 AND 256`,
    ),
  }),
);

export type OAuthGrant = typeof oauthGrants.$inferSelect;

export const oauthCodes = pgTable(
  'oauth_codes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    codeHash: text('code_hash').notNull().unique('oauth_codes_code_hash_unique'),
    grantId: uuid('grant_id')
      .notNull()
      .references(() => oauthGrants.id, { onDelete: 'cascade' }),
    clientId: uuid('client_id')
      .notNull()
      .references(() => oauthClients.id, { onDelete: 'cascade' }),
    redirectUri: text('redirect_uri').notNull(),
    codeChallenge: text('code_challenge').notNull(),
    resource: text('resource').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    expiresIdx: index('oauth_codes_expires_idx').on(table.expiresAt),
  }),
);

export const oauthTokens = pgTable(
  'oauth_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    grantId: uuid('grant_id')
      .notNull()
      .references(() => oauthGrants.id, { onDelete: 'cascade' }),
    kind: text('kind').$type<OAuthTokenKind>().notNull(),
    tokenHash: text('token_hash').notNull().unique('oauth_tokens_token_hash_unique'),
    resource: text('resource').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    /** Non-null once a refresh token has been rotated; replay triggers family revocation. */
    rotatedAt: timestamp('rotated_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    grantKindIdx: index('oauth_tokens_grant_idx').on(table.grantId, table.kind),
    expiresIdx: index('oauth_tokens_expires_idx').on(table.expiresAt),
    shape: check(
      'oauth_tokens_shape',
      sql`${table.kind} IN ('access', 'refresh') AND char_length(${table.resource}) BETWEEN 8 AND 256`,
    ),
  }),
);

export const accountMcpLimits = pgTable(
  'account_mcp_limits',
  {
    accountId: uuid('account_id')
      .primaryKey()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    readMinuteStartedAt: timestamp('read_minute_started_at', { withTimezone: true }).notNull(),
    readMinuteCount: integer('read_minute_count').notNull(),
    readHourStartedAt: timestamp('read_hour_started_at', { withTimezone: true }).notNull(),
    readHourCount: integer('read_hour_count').notNull(),
    writeMinuteStartedAt: timestamp('write_minute_started_at', { withTimezone: true }).notNull(),
    writeMinuteCount: integer('write_minute_count').notNull(),
    writeHourStartedAt: timestamp('write_hour_started_at', { withTimezone: true }).notNull(),
    writeHourCount: integer('write_hour_count').notNull(),
  },
  (table) => ({
    counts: check(
      'account_mcp_limits_counts',
      sql`${table.readMinuteCount} >= 0 AND ${table.readHourCount} >= 0 AND ${table.writeMinuteCount} >= 0 AND ${table.writeHourCount} >= 0`,
    ),
  }),
);

export const oauthRateLimits = pgTable(
  'oauth_rate_limits',
  {
    bucketKey: text('bucket_key').primaryKey(),
    windowStartedAt: timestamp('window_started_at', { withTimezone: true }).notNull(),
    count: integer('count').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    updatedIdx: index('oauth_rate_limits_updated_idx').on(table.updatedAt),
    counts: check('oauth_rate_limits_counts', sql`${table.count} >= 0`),
  }),
);
