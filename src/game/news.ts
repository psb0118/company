import type { NewsItem, WorldState } from '../types/game';
import { formatDate, makeId } from './rng';

export function addNews(
  world: WorldState,
  category: NewsItem['category'],
  title: string,
  body: string,
  importance: 1 | 2 | 3 = 1,
): void {
  world.news.unshift({
    id: makeId('news'),
    day: world.clock.day,
    date: formatDate(world.clock.day),
    category,
    title,
    body,
    importance,
  });
  if (world.news.length > 120) world.news.length = 120;
}

export function recentNews(world: WorldState, limit = 8): NewsItem[] {
  return world.news.slice(0, limit);
}
