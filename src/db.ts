import { randomUUID } from "node:crypto";
import pg from "pg";
import { DEFAULT_TITLE, displayTitle, matchKey, titleIssue } from "./prize.js";

export type PlayerRow = {
  chatId: string;
  userId: string;
  username: string;
  firstName: string;
  score: number;
  registered: boolean;
  importedAllTime: number;
  importedYear: number;
  importedForYear: number | null;
};

export type HistoryImport = {
  chatId: string;
  year: number;
  players: Array<{
    userId: string;
    username: string;
    firstName: string;
    allTime: number;
    yearCount: number;
  }>;
};

type Person = {
  chatId: string;
  userId: string;
  username: string;
  firstName: string;
};

type PlayerRecord = {
  chat_id: string;
  user_id: string;
  username: string;
  first_name: string;
  score: number;
  registered: boolean;
  imported_all_time: number;
  imported_year: number;
  imported_for_year: number | null;
};

export function createPool(connectionString: string): pg.Pool {
  const pool = new pg.Pool({ connectionString });
  pool.on("error", (error: Error) => {
    console.error("postgres idle client error", error.message);
  });
  return pool;
}

export async function closePool(pool: pg.Pool): Promise<void> {
  await pool.end();
}

const defaultKey = matchKey(DEFAULT_TITLE);
const backfillTitle = "Пидор дня";
const backfillKey = matchKey(backfillTitle);

export type PrizeRow = {
  id: string;
  chatId: string;
  title: string;
  matchKey: string;
};

export async function migrate(pool: pg.Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS players (
      chat_id text NOT NULL,
      user_id text NOT NULL,
      username text NOT NULL DEFAULT '',
      first_name text NOT NULL,
      score integer NOT NULL DEFAULT 0,
      registered boolean NOT NULL DEFAULT false,
      imported_all_time integer NOT NULL DEFAULT 0,
      imported_year integer NOT NULL DEFAULT 0,
      imported_for_year integer,
      PRIMARY KEY (chat_id, user_id)
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS prizes (
      id text PRIMARY KEY,
      chat_id text NOT NULL,
      title text NOT NULL,
      match_key text NOT NULL,
      last_used_at timestamptz NOT NULL DEFAULT now(),
      deleted_at timestamptz,
      UNIQUE (chat_id, match_key)
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS picks (
      chat_id text NOT NULL,
      prize_id text NOT NULL,
      utc_date text NOT NULL,
      user_id text NOT NULL,
      PRIMARY KEY (chat_id, prize_id, utc_date)
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS active_prizes (
      chat_id text PRIMARY KEY,
      prize_id text NOT NULL REFERENCES prizes (id)
    )
  `);
  await pool.query(`ALTER TABLE players ADD COLUMN IF NOT EXISTS imported_all_time integer NOT NULL DEFAULT 0`);
  await pool.query(`ALTER TABLE players ADD COLUMN IF NOT EXISTS imported_year integer NOT NULL DEFAULT 0`);
  await pool.query(`ALTER TABLE players ADD COLUMN IF NOT EXISTS imported_for_year integer`);
  await pool.query(`ALTER TABLE picks ADD COLUMN IF NOT EXISTS prize_id text`);
  await pool.query(`ALTER TABLE prizes ADD COLUMN IF NOT EXISTS deleted_at timestamptz`);
  await pool.query(
    `INSERT INTO prizes (id, chat_id, title, match_key)
     SELECT gen_random_uuid()::text, chats.chat_id, $1, $2
     FROM (
       SELECT chat_id FROM players
       UNION
       SELECT chat_id FROM picks
     ) AS chats
     WHERE NOT EXISTS (
       SELECT 1 FROM prizes WHERE prizes.chat_id = chats.chat_id
     )
     OR EXISTS (
       SELECT 1 FROM picks
       WHERE picks.chat_id = chats.chat_id AND picks.prize_id IS NULL
     )
     ON CONFLICT (chat_id, match_key) DO NOTHING`,
    [backfillTitle, backfillKey],
  );
  await pool.query(
    `UPDATE picks
     SET prize_id = prizes.id
     FROM prizes
     WHERE picks.prize_id IS NULL
       AND prizes.chat_id = picks.chat_id
       AND prizes.match_key = $1`,
    [backfillKey],
  );
  await pool.query(
    `INSERT INTO active_prizes (chat_id, prize_id)
     SELECT chat_id, id FROM prizes
     WHERE match_key = $1 AND deleted_at IS NULL
     ON CONFLICT (chat_id) DO NOTHING`,
    [backfillKey],
  );
  const missing = await pool.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM picks WHERE prize_id IS NULL`);
  if ((missing.rows[0]?.n ?? 0) > 0) {
    throw new Error(`picks without a prize: ${missing.rows[0]?.n}`);
  }
  const nullable = await pool.query<{ is_nullable: string }>(
    `SELECT is_nullable FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'picks' AND column_name = 'prize_id'`,
  );
  if (nullable.rows[0]?.is_nullable === "YES") {
    await pool.query(`ALTER TABLE picks ALTER COLUMN prize_id SET NOT NULL`);
  }
  const key = await primaryKeyColumns(pool, "picks");
  const wanted = ["chat_id", "prize_id", "utc_date"];
  const current = key.length === wanted.length && key.every((column, index) => column === wanted[index]);
  if (!current) {
    const name = await pool.query<{ conname: string }>(
      `SELECT conname FROM pg_constraint WHERE conrelid = 'picks'::regclass AND contype = 'p'`,
    );
    const constraint = name.rows[0]?.conname;
    if (constraint) {
      if (!/^[a-z0-9_]+$/.test(constraint)) throw new Error(`unexpected picks primary key name: ${constraint}`);
      await pool.query(`ALTER TABLE picks DROP CONSTRAINT ${constraint}`);
    }
    await pool.query(`ALTER TABLE picks ADD PRIMARY KEY (chat_id, prize_id, utc_date)`);
  }
  const foreign = await pool.query(`SELECT 1 FROM pg_constraint WHERE conname = 'picks_prize_fkey'`);
  if ((foreign.rowCount ?? 0) === 0) {
    await pool.query(
      `ALTER TABLE picks ADD CONSTRAINT picks_prize_fkey FOREIGN KEY (prize_id) REFERENCES prizes (id)`,
    );
  }
}

async function primaryKeyColumns(pool: pg.Pool, table: string): Promise<string[]> {
  const result = await pool.query<{ attname: string }>(
    `SELECT a.attname
     FROM pg_index i
     JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
     WHERE i.indrelid = $1::regclass AND i.indisprimary
     ORDER BY array_position(i.indkey, a.attnum)`,
    [table],
  );
  return result.rows.map((row) => row.attname);
}

export async function registerPlayer(
  pool: pg.Pool,
  person: Person,
): Promise<"created" | "already" | "reregistered"> {
  const result = await pool.query<{ result: "created" | "already" | "reregistered" }>(
    `WITH previous AS (
       SELECT registered
       FROM players
       WHERE chat_id = $1 AND user_id = $2
     ),
     upserted AS (
       INSERT INTO players (chat_id, user_id, username, first_name, score, registered)
       VALUES ($1, $2, $3, $4, 0, true)
       ON CONFLICT (chat_id, user_id) DO UPDATE
       SET username = EXCLUDED.username,
           first_name = EXCLUDED.first_name,
           registered = true
       RETURNING score
     )
     SELECT CASE
       WHEN NOT EXISTS (SELECT 1 FROM previous) THEN 'created'
       WHEN (SELECT registered FROM previous) THEN 'already'
       ELSE 'reregistered'
     END AS result
     FROM upserted`,
    [person.chatId, person.userId, person.username, person.firstName],
  );
  const row = result.rows[0];
  if (!row) throw new Error("registerPlayer did not return a row");
  return row.result;
}

export async function updateProfile(pool: pg.Pool, person: Person): Promise<void> {
  await pool.query(
    `UPDATE players
     SET username = $3, first_name = $4
     WHERE chat_id = $1 AND user_id = $2`,
    [person.chatId, person.userId, person.username, person.firstName],
  );
}

export async function setRegistered(
  pool: pg.Pool,
  chatId: string,
  userId: string,
  registered: boolean,
): Promise<void> {
  await pool.query(
    `UPDATE players SET registered = $3 WHERE chat_id = $1 AND user_id = $2`,
    [chatId, userId, registered],
  );
}

export async function listPlayers(pool: pg.Pool, chatId: string): Promise<PlayerRow[]> {
  const result = await pool.query<PlayerRecord>(
    `SELECT chat_id, user_id, username, first_name, score, registered,
            imported_all_time, imported_year, imported_for_year
     FROM players
     WHERE chat_id = $1`,
    [chatId],
  );
  return result.rows.map((row) => ({
    chatId: row.chat_id,
    userId: row.user_id,
    username: row.username,
    firstName: row.first_name,
    score: row.score,
    registered: row.registered,
    importedAllTime: row.imported_all_time,
    importedYear: row.imported_year,
    importedForYear: row.imported_for_year,
  }));
}

export async function importTotals(pool: pg.Pool, history: HistoryImport): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const player of history.players) {
      await client.query(
        `INSERT INTO players (
           chat_id, user_id, username, first_name, score, registered,
           imported_all_time, imported_year, imported_for_year
         )
         VALUES ($1, $2, $3, $4, 0, true, $5, $6, $7)
         ON CONFLICT (chat_id, user_id) DO UPDATE
         SET username = CASE WHEN EXCLUDED.username <> '' THEN EXCLUDED.username ELSE players.username END,
             first_name = CASE WHEN EXCLUDED.first_name <> '' THEN EXCLUDED.first_name ELSE players.first_name END,
             imported_all_time = EXCLUDED.imported_all_time,
             imported_year = EXCLUDED.imported_year,
             imported_for_year = EXCLUDED.imported_for_year`,
        [
          history.chatId,
          player.userId,
          player.username,
          player.firstName,
          player.allTime,
          player.yearCount,
          history.year,
        ],
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // The transaction is already closed.
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function countWins(
  pool: pg.Pool,
  chatId: string,
  filter: { prizeId?: string; year?: number } = {},
): Promise<Map<string, number>> {
  const result = await pool.query<{ user_id: string; picks: number }>(
    `SELECT picks.user_id, COUNT(*)::int AS picks
     FROM picks
     JOIN prizes ON prizes.id = picks.prize_id AND prizes.deleted_at IS NULL
     WHERE picks.chat_id = $1
       AND ($2::text IS NULL OR picks.prize_id = $2)
       AND ($3::text IS NULL OR picks.utc_date LIKE $3)
     GROUP BY picks.user_id`,
    [chatId, filter.prizeId ?? null, filter.year === undefined ? null : `${filter.year}-%`],
  );
  return new Map(result.rows.map((row) => [row.user_id, Number(row.picks)]));
}

export async function getPick(
  pool: pg.Pool,
  chatId: string,
  prizeId: string,
  utcDate: string,
): Promise<{ userId: string } | null> {
  const result = await pool.query<{ user_id: string }>(
    `SELECT user_id FROM picks WHERE chat_id = $1 AND prize_id = $2 AND utc_date = $3`,
    [chatId, prizeId, utcDate],
  );
  const row = result.rows[0];
  return row ? { userId: row.user_id } : null;
}

export async function listPicksOnDate(
  pool: pg.Pool,
  chatId: string,
  date: string,
): Promise<Array<{ prizeTitle: string; userId: string }>> {
  const result = await pool.query<{ title: string; user_id: string }>(
    `SELECT prizes.title, picks.user_id
     FROM picks
     JOIN prizes ON prizes.id = picks.prize_id
     WHERE picks.chat_id = $1 AND picks.utc_date = $2 AND prizes.deleted_at IS NULL
     ORDER BY prizes.title, picks.user_id`,
    [chatId, date],
  );
  return result.rows.map((row) => ({ prizeTitle: row.title, userId: row.user_id }));
}

export async function migrateChat(pool: pg.Pool, fromChatId: string, toChatId: string): Promise<void> {
  if (fromChatId === toChatId) return;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `UPDATE players AS destination
       SET score = GREATEST(destination.score, source.score),
           registered = destination.registered OR source.registered,
           username = CASE WHEN destination.username <> '' THEN destination.username ELSE source.username END,
           first_name = CASE WHEN destination.first_name <> '' THEN destination.first_name ELSE source.first_name END,
           imported_all_time = GREATEST(destination.imported_all_time, source.imported_all_time),
           imported_year = CASE
             WHEN destination.imported_for_year IS NOT NULL THEN destination.imported_year
             ELSE source.imported_year
           END,
           imported_for_year = COALESCE(destination.imported_for_year, source.imported_for_year)
       FROM players AS source
       WHERE destination.chat_id = $2
         AND source.chat_id = $1
         AND destination.user_id = source.user_id`,
      [fromChatId, toChatId],
    );
    await client.query(
      `DELETE FROM players AS source
       USING players AS destination
       WHERE source.chat_id = $1
         AND destination.chat_id = $2
         AND source.user_id = destination.user_id`,
      [fromChatId, toChatId],
    );
    await client.query(`UPDATE players SET chat_id = $2 WHERE chat_id = $1`, [fromChatId, toChatId]);
    const sourcePrizes = await client.query<{ id: string; match_key: string }>(
      `SELECT id, match_key FROM prizes WHERE chat_id = $1`,
      [fromChatId],
    );
    const destPrizes = await client.query<{ id: string; match_key: string }>(
      `SELECT id, match_key FROM prizes WHERE chat_id = $1`,
      [toChatId],
    );
    const destByKey = new Map(destPrizes.rows.map((row) => [row.match_key, row.id]));
    for (const prize of sourcePrizes.rows) {
      const destId = destByKey.get(prize.match_key);
      if (!destId) continue;
      await client.query(`UPDATE picks SET prize_id = $2 WHERE prize_id = $1`, [prize.id, destId]);
      await client.query(`UPDATE active_prizes SET prize_id = $2 WHERE prize_id = $1`, [prize.id, destId]);
      await client.query(`DELETE FROM prizes WHERE id = $1`, [prize.id]);
    }
    await client.query(
      `DELETE FROM picks AS source
       USING picks AS destination
       WHERE source.chat_id = $1
         AND destination.chat_id = $2
         AND source.prize_id = destination.prize_id
         AND source.utc_date = destination.utc_date`,
      [fromChatId, toChatId],
    );
    await client.query(`UPDATE picks SET chat_id = $2 WHERE chat_id = $1`, [fromChatId, toChatId]);
    await client.query(`UPDATE prizes SET chat_id = $2 WHERE chat_id = $1`, [fromChatId, toChatId]);
    const destActive = await client.query(`SELECT prize_id FROM active_prizes WHERE chat_id = $1`, [toChatId]);
    if ((destActive.rowCount ?? 0) === 0) {
      await client.query(`UPDATE active_prizes SET chat_id = $2 WHERE chat_id = $1`, [fromChatId, toChatId]);
    } else {
      await client.query(`DELETE FROM active_prizes WHERE chat_id = $1`, [fromChatId]);
    }
    await client.query("COMMIT");
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // The transaction is already closed.
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function tryRecordWin(
  pool: pg.Pool,
  chatId: string,
  prizeId: string,
  utcDate: string,
  userId: string,
): Promise<"recorded" | "conflict"> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const prize = await client.query(`SELECT 1 FROM prizes WHERE id = $1 AND chat_id = $2`, [prizeId, chatId]);
    if ((prize.rowCount ?? 0) !== 1) {
      await client.query("ROLLBACK");
      throw new Error("pick target prize is not in this group");
    }
    const inserted = await client.query(
      `INSERT INTO picks (chat_id, prize_id, utc_date, user_id)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (chat_id, prize_id, utc_date) DO NOTHING
       RETURNING user_id`,
      [chatId, prizeId, utcDate, userId],
    );
    if ((inserted.rowCount ?? 0) === 0) {
      await client.query("ROLLBACK");
      return "conflict";
    }
    const player = await client.query(
      `SELECT 1 FROM players WHERE chat_id = $1 AND user_id = $2 AND registered = true`,
      [chatId, userId],
    );
    if ((player.rowCount ?? 0) !== 1) {
      await client.query("ROLLBACK");
      throw new Error("pick target is not a registered player");
    }
    await client.query(`UPDATE prizes SET last_used_at = now() WHERE id = $1`, [prizeId]);
    await client.query("COMMIT");
    return "recorded";
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // The transaction is already closed.
    }
    throw error;
  } finally {
    client.release();
  }
}

function prizeFrom(row: { id: string; chat_id: string; title: string; match_key: string }): PrizeRow {
  return { id: row.id, chatId: row.chat_id, title: row.title, matchKey: row.match_key };
}

export async function listPrizes(pool: pg.Pool, chatId: string): Promise<PrizeRow[]> {
  const result = await pool.query<{ id: string; chat_id: string; title: string; match_key: string }>(
    `SELECT id, chat_id, title, match_key
     FROM prizes
     WHERE chat_id = $1 AND deleted_at IS NULL
     ORDER BY last_used_at DESC, title ASC`,
    [chatId],
  );
  return result.rows.map(prizeFrom);
}

export async function getActivePrize(pool: pg.Pool, chatId: string): Promise<PrizeRow | null> {
  const result = await pool.query<{ id: string; chat_id: string; title: string; match_key: string }>(
    `SELECT prizes.id, prizes.chat_id, prizes.title, prizes.match_key
     FROM active_prizes
     JOIN prizes ON prizes.id = active_prizes.prize_id AND prizes.chat_id = active_prizes.chat_id
     WHERE active_prizes.chat_id = $1 AND prizes.deleted_at IS NULL`,
    [chatId],
  );
  const row = result.rows[0];
  return row ? prizeFrom(row) : null;
}

export async function ensureActivePrize(pool: pg.Pool, chatId: string): Promise<PrizeRow> {
  return withTransaction(pool, async (client) => {
    const active = await client.query<{ id: string; chat_id: string; title: string; match_key: string }>(
      `SELECT prizes.id, prizes.chat_id, prizes.title, prizes.match_key
       FROM active_prizes
       JOIN prizes ON prizes.id = active_prizes.prize_id AND prizes.chat_id = active_prizes.chat_id
       WHERE active_prizes.chat_id = $1 AND prizes.deleted_at IS NULL`,
      [chatId],
    );
    const current = active.rows[0];
    if (current) {
      await client.query(
        `INSERT INTO prizes (id, chat_id, title, match_key)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (chat_id, match_key) DO NOTHING`,
        [randomUUID(), chatId, DEFAULT_TITLE, defaultKey],
      );
      return prizeFrom(current);
    }
    const live = await client.query(`SELECT 1 FROM prizes WHERE chat_id = $1 AND deleted_at IS NULL LIMIT 1`, [chatId]);
    if ((live.rowCount ?? 0) > 0) throw new Error("active prize is missing");
    await client.query(
      `INSERT INTO prizes (id, chat_id, title, match_key)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (chat_id, match_key) DO NOTHING`,
      [randomUUID(), chatId, DEFAULT_TITLE, defaultKey],
    );
    await client.query(`UPDATE prizes SET deleted_at = NULL WHERE chat_id = $1 AND match_key = $2`, [chatId, defaultKey]);
    const fallback = await client.query<{ id: string }>(
      `SELECT id FROM prizes WHERE chat_id = $1 AND match_key = $2`,
      [chatId, defaultKey],
    );
    const prizeId = fallback.rows[0]?.id;
    if (!prizeId) throw new Error("default prize is missing");
    await client.query(
      `INSERT INTO active_prizes (chat_id, prize_id) VALUES ($1, $2)
       ON CONFLICT (chat_id) DO UPDATE SET prize_id = EXCLUDED.prize_id`,
      [chatId, prizeId],
    );
    await client.query(`UPDATE prizes SET last_used_at = now() WHERE id = $1`, [prizeId]);
    const row = await client.query<{ id: string; chat_id: string; title: string; match_key: string }>(
      `SELECT id, chat_id, title, match_key FROM prizes WHERE id = $1`,
      [prizeId],
    );
    const prize = row.rows[0];
    if (!prize) throw new Error("active prize is missing");
    return prizeFrom(prize);
  });
}

export async function activateTitle(
  pool: pg.Pool,
  chatId: string,
  raw: string,
): Promise<{ ok: false; reason: "empty" | "too_long" } | { ok: true; id: string; title: string }> {
  const issue = titleIssue(raw);
  if (issue) return { ok: false, reason: issue };
  const title = displayTitle(raw);
  return withTransaction(pool, async (client) => {
    const saved = await client.query<{ id: string; title: string }>(
      `INSERT INTO prizes (id, chat_id, title, match_key)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (chat_id, match_key) DO UPDATE
         SET title = prizes.title,
             deleted_at = NULL
       RETURNING id, title`,
      [randomUUID(), chatId, title, matchKey(title)],
    );
    const row = saved.rows[0];
    if (!row) throw new Error("activateTitle did not return a row");
    await client.query(`UPDATE prizes SET last_used_at = now() WHERE id = $1`, [row.id]);
    await client.query(
      `INSERT INTO active_prizes (chat_id, prize_id) VALUES ($1, $2)
       ON CONFLICT (chat_id) DO UPDATE SET prize_id = EXCLUDED.prize_id`,
      [chatId, row.id],
    );
    return { ok: true, id: row.id, title: row.title };
  });
}

export async function activatePrize(
  pool: pg.Pool,
  chatId: string,
  prizeId: string,
): Promise<{ status: "missing" } | { status: "same"; title: string } | { status: "active"; title: string }> {
  return withTransaction(pool, async (client) => {
    const found = await client.query<{ title: string; deleted_at: Date | null }>(
      `SELECT title, deleted_at FROM prizes WHERE id = $1 AND chat_id = $2`,
      [prizeId, chatId],
    );
    const prize = found.rows[0];
    if (!prize) return { status: "missing" };
    const active = await client.query<{ prize_id: string }>(
      `SELECT prize_id FROM active_prizes WHERE chat_id = $1`,
      [chatId],
    );
    if (prize.deleted_at === null && active.rows[0]?.prize_id === prizeId) return { status: "same", title: prize.title };
    await client.query(`UPDATE prizes SET deleted_at = NULL, last_used_at = now() WHERE id = $1`, [prizeId]);
    await client.query(
      `INSERT INTO active_prizes (chat_id, prize_id) VALUES ($1, $2)
       ON CONFLICT (chat_id) DO UPDATE SET prize_id = EXCLUDED.prize_id`,
      [chatId, prizeId],
    );
    return { status: "active", title: prize.title };
  });
}

export async function deletePrize(
  pool: pg.Pool,
  chatId: string,
  prizeId: string,
): Promise<{ status: "missing" } | { status: "deleted"; title: string }> {
  return withTransaction(pool, async (client) => {
    const updated = await client.query<{ title: string }>(
      `UPDATE prizes SET deleted_at = now()
       WHERE id = $1 AND chat_id = $2 AND deleted_at IS NULL
       RETURNING title`,
      [prizeId, chatId],
    );
    const prize = updated.rows[0];
    if (!prize) return { status: "missing" };
    await client.query(`DELETE FROM active_prizes WHERE chat_id = $1 AND prize_id = $2`, [chatId, prizeId]);
    return { status: "deleted", title: prize.title };
  });
}

export async function hasPrizeRow(pool: pg.Pool, chatId: string): Promise<boolean> {
  const existing = await pool.query(`SELECT 1 FROM prizes WHERE chat_id = $1 LIMIT 1`, [chatId]);
  return (existing.rowCount ?? 0) > 0;
}

export async function ensureNewGroupPrize(pool: pg.Pool, chatId: string): Promise<void> {
  if (await hasPrizeRow(pool, chatId)) return;
  await ensureActivePrize(pool, chatId);
}

export async function reviveDefaultPrize(pool: pg.Pool, chatId: string): Promise<void> {
  await withTransaction(pool, async (client) => {
    const live = await client.query(`SELECT 1 FROM prizes WHERE chat_id = $1 AND deleted_at IS NULL LIMIT 1`, [chatId]);
    if ((live.rowCount ?? 0) > 0) return;
    const any = await client.query(`SELECT 1 FROM prizes WHERE chat_id = $1 LIMIT 1`, [chatId]);
    if ((any.rowCount ?? 0) === 0) return;
    const existing = await client.query<{ id: string }>(
      `SELECT id FROM prizes WHERE chat_id = $1 AND match_key = $2`,
      [chatId, defaultKey],
    );
    let prizeId = existing.rows[0]?.id;
    if (!prizeId) {
      prizeId = randomUUID();
      await client.query(
        `INSERT INTO prizes (id, chat_id, title, match_key) VALUES ($1, $2, $3, $4)`,
        [prizeId, chatId, DEFAULT_TITLE, defaultKey],
      );
    } else {
      await client.query(`UPDATE prizes SET deleted_at = NULL WHERE id = $1`, [prizeId]);
    }
    await client.query(
      `INSERT INTO active_prizes (chat_id, prize_id) VALUES ($1, $2)
       ON CONFLICT (chat_id) DO UPDATE SET prize_id = EXCLUDED.prize_id`,
      [chatId, prizeId],
    );
  });
}

export async function findPrizeByKey(
  pool: pg.Pool,
  chatId: string,
  key: string,
): Promise<{ id: string; title: string; deleted: boolean } | null> {
  const result = await pool.query<{ id: string; title: string; deleted: boolean }>(
    `SELECT id, title, deleted_at IS NOT NULL AS deleted
     FROM prizes
     WHERE chat_id = $1 AND match_key = $2`,
    [chatId, key],
  );
  return result.rows[0] ?? null;
}

async function withTransaction<T>(pool: pg.Pool, run: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const value = await run(client);
    await client.query("COMMIT");
    return value;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // The transaction is already closed.
    }
    throw error;
  } finally {
    client.release();
  }
}
