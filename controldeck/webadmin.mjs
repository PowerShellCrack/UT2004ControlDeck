function text(value) {
  return String(value || '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&#039;/g, "'").replace(/&nbsp;/g, ' ').trim();
}

export function parseTable(html) {
  const rows = [...String(html).matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((row) => [...row[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((cell) => text(cell[1])));
  const headers = rows.find((row) => row.some((cell) => /name|kills|deaths|ping|score/i.test(cell)));
  if (!headers) return [];
  const index = rows.indexOf(headers);
  return rows.slice(index + 1).filter((row) => row.length >= 2 && row.some(Boolean)).map((row) => Object.fromEntries(headers.map((header, i) => [header.toLowerCase(), row[i] || ''])));
}

export function parsePlayers(html) {
  return parseTable(html).filter((row) => row.name).map((row) => ({
    name: row.name,
    team: row.team || '',
    ping: row.ping ? Number(row.ping) : null,
    score: row.score ? Number(row.score) : null
  }));
}

export function parseStats(html) {
  return parseTable(html).filter((row) => row['player name']).map((row) => ({
    name: row['player name'],
    kills: Number(row.kills || 0),
    deaths: Number(row.deaths || 0),
    suicides: Number(row.suicides || 0),
    sprees: Number(row.sprees || 0),
    multiKills: Number(row['multi kills'] || 0)
  }));
}

export async function readWebAdmin(base, authorization, fetcher = fetch) {
  if (!base) throw new Error('WebAdmin is not configured for this server.');
  if (!authorization) return { authRequired: true };
  const root = new URL(base);
  if (!['127.0.0.1', 'localhost'].includes(root.hostname)) throw new Error('WebAdmin must be local to this dashboard.');
  const current = root.href.replace(/\/?$/, '/');
  const headers = { Authorization: authorization };
  const [players, stats] = await Promise.all([
    fetcher(new URL('current_players', current), { headers, redirect: 'manual' }),
    fetcher(new URL('current_game', current), { headers, redirect: 'manual' })
  ]);
  if (players.status === 401 || stats.status === 401) return { authRequired: true };
  if (!players.ok || !stats.ok) throw new Error('Could not read UT2004 WebAdmin pages.');
  return { authRequired: false, players: parsePlayers(await players.text()), stats: parseStats(await stats.text()) };
}
