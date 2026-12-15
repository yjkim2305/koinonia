// 66권 JSON 을 frontend/public/bible 로 복사하고 books.json(BibleBook[]) 을 만든다.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const [src, dst] = process.argv.slice(2);
mkdirSync(dst, { recursive: true });
const books = [];
for (let id = 1; id <= 66; id++) {
  const name = `${String(id).padStart(2, '0')}.json`;
  const raw = readFileSync(join(src, name), 'utf8');
  const b = JSON.parse(raw);
  if (b.id !== id) throw new Error(`id mismatch ${name}`);
  writeFileSync(join(dst, name), JSON.stringify(b));
  books.push({ id: b.id, name: b.name, abbr: b.abbr, testament: b.testament,
    chapterCount: b.chapters.length,
    verseCount: b.chapters.reduce((s, c) => s + c.verses.length, 0) });
}
writeFileSync(join(dst, 'books.json'), JSON.stringify(books));
console.log('books', books.length, 'verses', books.reduce((s, b) => s + b.verseCount, 0));
