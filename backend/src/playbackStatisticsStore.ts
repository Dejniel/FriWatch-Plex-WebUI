import type Sqlite from 'better-sqlite3';
import type {
    PlaybackAccount,
    PlaybackReportRange,
    PlaybackStatistic,
    PlaybackStatisticsSnapshot,
} from '@friwatch/contracts';

export function createPlaybackStatisticsStore(sqlite: Sqlite.Database) {
    sqlite.exec(`
        CREATE TABLE IF NOT EXISTS PlaybackStatisticsSnapshot (
            serverId TEXT PRIMARY KEY,
            importedAt INTEGER NOT NULL,
            historyId INTEGER NOT NULL,
            historyAt INTEGER NOT NULL,
            rowCount INTEGER NOT NULL,
            accounts TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS PlaybackStatistic (
            serverId TEXT NOT NULL REFERENCES PlaybackStatisticsSnapshot(serverId),
            accountId TEXT NOT NULL,
            deviceId TEXT NOT NULL,
            at INTEGER NOT NULL,
            timespan INTEGER NOT NULL,
            type INTEGER NOT NULL,
            plays INTEGER NOT NULL,
            seconds INTEGER NOT NULL,
            PRIMARY KEY (serverId, timespan, at, accountId, deviceId, type)
        ) WITHOUT ROWID;
    `);
    const header = sqlite.prepare<
        [string],
        Omit<PlaybackStatisticsSnapshot, 'accounts'> & { accounts: string }
    >('SELECT * FROM PlaybackStatisticsSnapshot WHERE serverId = ?');
    const selectRows = sqlite.prepare<
        [string, number, number, number],
        PlaybackStatistic
    >(`
        SELECT accountId, deviceId, at, timespan, type, plays, seconds
        FROM PlaybackStatistic
        WHERE serverId = ? AND timespan = ? AND at >= ? AND at < ?
        ORDER BY at, accountId, deviceId, type
    `);
    const insertRow = sqlite.prepare(`
        INSERT INTO PlaybackStatistic (serverId, accountId, deviceId, at, timespan, type, plays, seconds)
        VALUES (@serverId, @accountId, @deviceId, @at, @timespan, @type, @plays, @seconds)
    `);
    const deleteRows = sqlite.prepare(
        'DELETE FROM PlaybackStatistic WHERE serverId = ?',
    );
    const updateCount = sqlite.prepare(
        'UPDATE PlaybackStatisticsSnapshot SET rowCount = ? WHERE serverId = ?',
    );
    const insertHeader = sqlite.prepare(`
        INSERT INTO PlaybackStatisticsSnapshot (serverId, importedAt, historyId, historyAt, rowCount, accounts)
        VALUES (@serverId, @importedAt, @historyId, @historyAt, @rowCount, @accounts)
        ON CONFLICT (serverId) DO UPDATE SET
            importedAt = excluded.importedAt, historyId = excluded.historyId,
            historyAt = excluded.historyAt, rowCount = excluded.rowCount, accounts = excluded.accounts
    `);
    function metadata(serverId: string): PlaybackStatisticsSnapshot | null {
        const row = header.get(serverId);
        return row
            ? {
                  ...row,
                  accounts: JSON.parse(row.accounts) as PlaybackAccount[],
              }
            : null;
    }
    return {
        filename: sqlite.name,
        metadata,
        report: sqlite.transaction(
            (serverId: string, range: PlaybackReportRange) => ({
                snapshot: metadata(serverId),
                rows: selectRows.all(
                    serverId,
                    range.timespan,
                    range.from,
                    range.until,
                ),
            }),
        ),
        replace: sqlite.transaction(
            (
                snapshot: Omit<PlaybackStatisticsSnapshot, 'rowCount'>,
                rows: Iterable<PlaybackStatistic>,
            ) => {
                insertHeader.run({
                    ...snapshot,
                    rowCount: 0,
                    accounts: JSON.stringify(snapshot.accounts),
                });
                deleteRows.run(snapshot.serverId);
                let rowCount = 0;
                for (const row of rows) {
                    insertRow.run({ serverId: snapshot.serverId, ...row });
                    rowCount++;
                }
                updateCount.run(rowCount, snapshot.serverId);
            },
        ),
    };
}
export type PlaybackStatisticsStore = ReturnType<
    typeof createPlaybackStatisticsStore
>;
