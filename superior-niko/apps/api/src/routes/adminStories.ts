// Admin portal › Stories (Superior Niko): pictures for reading a story aloud. Made on request, checked, then approved.
import { Hono, type Context } from 'hono';
import { offFor } from '../access';
import { BrainFail, noAnswerMessage, think } from '../brains';
import { isSuperior, type AppEnv } from '../env';
import { Declined, paint } from '../images';
import { audit, requireAdmin, tooMany } from '../lib/session';
import { readStory, StoryProblem } from '../stories';
import { approve, deleteSet, dropPicture, keepPicture, pictureAt, pictureFile, pictureList, picturePrompt, pictureSet, readScenes, roomLeft, scenesAsk, startSet, takeDown, UUID } from '../storyPictures';
import { text } from '../studio';

export const adminStories = new Hono<AppEnv>();
adminStories.use('*', requireAdmin);
adminStories.use('*', async (c, next) => { if (!isSuperior(c.env)) return c.json({ error: 'Not found.' }, 404); await next(); });
adminStories.onError((e, c) => { if (e instanceof StoryProblem) return c.json({ error: e.message }, 409); throw e; });

type C = Context<AppEnv>;
const story = (c: C) => c.req.param('id')!;
const note = (c: C, what: string) => audit(c, what, { story: story(c) }, c.get('user').id);

adminStories.get('/', async (c) => c.json({ items: await pictureList(c.get('db')) }));
adminStories.get('/:id', async (c) => c.json(await pictureSet(c.get('db'), story(c))));
adminStories.get('/:id/pictures/:pic', (c) => pictureFile(c.get('db'), story(c), c.req.param('pic'), true));

// The AI reads this one story and picks its moments. Nothing is drawn yet.
adminStories.post('/:id', async (c) => {
  const u = c.get('user'), db = c.get('db');
  if (await tooMany(c, 'story-scenes:' + u.id, 20, 60)) return c.json({ error: 'That’s a lot of stories at once. Try again in an hour.' }, 429);
  const s = await readStory(story(c)); await roomLeft(db);
  let reply: string;
  try { ({ reply } = await think(c.env, db, u, scenesAsk(s.title, s.lines), await offFor(db, u))); } catch (e) {
    console.error(`story pictures: no brain answered: ${String((e as Error)?.message ?? e).slice(0, 300)}`);
    throw new StoryProblem(e instanceof BrainFail && e.message === 'included used up' ? e.detail : noAnswerMessage(e, false));
  }
  await startSet(db, { id: story(c), title: s.title, lines: s.lines }, readScenes(reply, s.lines.length));
  await note(c, 'story.pictures_started');
  return c.json(await pictureSet(db, story(c)));
});
// Draws one picture, or draws it again, from what it should show.
adminStories.post('/:id/pictures/:pic', async (c) => {
  const u = c.get('user'), db = c.get('db'), id = c.req.param('pic'), b = await c.req.json<{ shows?: unknown }>().catch(() => ({} as { shows?: unknown }));
  const old = UUID.test(id) ? await pictureAt(db, story(c), id) : undefined;
  if (!old) return c.json({ error: 'That picture was changed somewhere else. Reload the page.' }, 409);
  const shows = typeof b.shows === 'string' ? text(b.shows, 200) : old.shows;
  if (shows.length < 3) return c.json({ error: 'Say what the picture should show.' }, 400);
  if (await tooMany(c, 'story-picture:' + u.id, 60, 60)) return c.json({ error: 'That’s a lot of pictures at once. Try again in an hour.' }, 429);
  await roomLeft(db);
  let p;
  try { p = await paint(c.env, db, u, picturePrompt(shows), 'square', undefined, await offFor(db, u), shows); } catch (e) {
    if (e instanceof Declined) return c.json({ error: 'The picture service turned that one down under its own rules. Reword what it shows and try again.' }, 422);
    console.error(`story pictures: not made: ${String((e as Error)?.message ?? e).slice(0, 300)}`);
    throw new StoryProblem(e instanceof BrainFail && e.detail ? e.detail : 'The picture couldn’t be made just now. Try again in a moment.');
  }
  return c.json({ id: await keepPicture(db, story(c), id, shows, p), shows });
});
adminStories.delete('/:id/pictures/:pic', async (c) => {
  if (UUID.test(c.req.param('pic'))) await dropPicture(c.get('db'), story(c), c.req.param('pic'));
  return c.json({ ok: true });
});
adminStories.put('/:id', async (c) => {
  const b = await c.req.json<{ approved?: unknown; hash?: unknown; pictures?: unknown }>().catch(() => ({} as { approved?: unknown; hash?: unknown; pictures?: unknown })), db = c.get('db');
  if (b.approved === false) { await takeDown(db, story(c)); await note(c, 'story.pictures_taken_down'); return c.json({ ok: true }); }
  if (b.approved !== true || typeof b.hash !== 'string' || !Array.isArray(b.pictures) || !b.pictures.length || !b.pictures.every((x) => typeof x === 'string' && UUID.test(x))) return c.json({ error: 'Nothing to approve.' }, 400);
  await approve(db, story(c), b.hash, b.pictures); await note(c, 'story.pictures_approved');
  return c.json({ ok: true });
});
adminStories.delete('/:id', async (c) => { await deleteSet(c.get('db'), story(c)); await note(c, 'story.pictures_deleted'); return c.json({ ok: true }); });
