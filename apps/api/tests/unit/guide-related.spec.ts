import { expect, it } from 'vitest';
import { guides } from '../../src/modules/seo/models/editorial';
import { guidePage } from '../../src/modules/seo/use-cases/public-pages';

it.each(guides)('keeps recommendations inside the site for $slug', guide => {
  const article = guidePage(guide.slug)!.body;
  const related = article.split('<section class="guide-related"')[1].split('</section>')[0];
  const paths = Array.from(related.matchAll(/href="([^"]+)"/g), match => match[1]);
  expect(paths.length).toBeGreaterThan(0);
  expect(paths).toEqual(guide.links.map(link => link.path));
  for (const path of paths) {
    expect(path).toMatch(/^\//);
    expect(new URL(path, 'https://rota.example').origin).toBe('https://rota.example');
  }
});
