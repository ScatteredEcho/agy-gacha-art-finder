#!/usr/bin/env node
/**
 * CLI interface for 二游立绘搜寻 (gacha-art-finder).
 * Usage:
 *   node cli.mjs games
 *   node cli.mjs search <keyword> [gameId]
 *   node cli.mjs art <gameId> <characterTitle>
 *   node cli.mjs download <gameId> <characterTitle> [limit]
 */
import {
  GAMES,
  downloadRoot,
  gameSummary,
  illustrate,
  saveImages,
  searchGames,
} from './core.mjs';

const [, , cmd, ...args] = process.argv;

async function main() {
  if (cmd === 'games') {
    console.log(JSON.stringify({ games: GAMES.map(gameSummary), downloadRoot: downloadRoot() }, null, 2));
    return;
  }
  if (cmd === 'search') {
    const keyword = args[0] ?? '';
    const game = args[1] && args[1] !== 'all' ? [args[1]] : undefined;
    const res = await searchGames(keyword, game);
    console.log(JSON.stringify(res, null, 2));
    return;
  }
  if (cmd === 'art') {
    const [gameId, title] = args;
    const res = await illustrate(gameId, title);
    console.log(JSON.stringify(res, null, 2));
    return;
  }
  if (cmd === 'download') {
    const [gameId, title, limitRaw] = args;
    const art = await illustrate(gameId, title);
    const wanted = Number.parseInt(String(limitRaw ?? '20'), 10);
    const limit = Number.isFinite(wanted) && wanted > 0 ? Math.min(wanted, 60) : 20;
    const items = art.items.slice(0, limit);
    const res = await saveImages(
      art.game,
      art.character,
      items.map((i) => i.url),
      items.map((i) => i.name),
    );
    console.log(JSON.stringify({ ...res, game: art.gameName, character: art.character, requested: items.length }, null, 2));
    return;
  }
  console.error('Usage: node cli.mjs <games|search|art|download> ...');
  process.exit(1);
}

main().catch((err) => {
  console.error(JSON.stringify({ error: err?.code ?? 'internal', message: err?.message ?? String(err) }));
  process.exit(1);
});
