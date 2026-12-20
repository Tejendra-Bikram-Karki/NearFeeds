import { inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildXlsx, columnName, zip } from './xlsx';

/** Reads the files back out of a ZIP written by `zip`. */
function unzip(buf: Buffer): Map<string, string> {
  const files = new Map<string, string>();
  let at = 0;
  while (buf.readUInt32LE(at) === 0x04034b50) {
    const size = buf.readUInt32LE(at + 18);
    const nameLen = buf.readUInt16LE(at + 26);
    const name = buf.subarray(at + 30, at + 30 + nameLen).toString('utf8');
    const data = buf.subarray(at + 30 + nameLen, at + 30 + nameLen + size);
    files.set(name, inflateRawSync(data).toString('utf8'));
    at += 30 + nameLen + size;
  }
  return files;
}

describe('xlsx', () => {
  it('names columns like a spreadsheet', () => {
    expect([0, 25, 26, 27, 701, 702].map(columnName)).toEqual(['A', 'Z', 'AA', 'AB', 'ZZ', 'AAA']);
  });

  it('writes a zip with a central directory', () => {
    const out = zip([{ name: 'a.txt', data: Buffer.from('hello') }]);
    expect(out.readUInt32LE(0)).toBe(0x04034b50);
    expect(out.readUInt32LE(out.length - 22)).toBe(0x06054b50);
    expect(unzip(out).get('a.txt')).toBe('hello');
  });

  it('builds a workbook with a header, escaped text and no live formulas', () => {
    const file = buildXlsx({
      sheet: 'Participants: Hack/Day',
      header: ['Name', 'Phone', 'Count', 'Joined'],
      rows: [
        ['Asha <Gurung> & co', '=HYPERLINK("http://x")', 3, new Date('2026-12-20T04:15:00Z')],
        [null, undefined, true, ''],
      ],
      timeZone: 'Asia/Kathmandu',
    });
    const files = unzip(file);
    expect([...files.keys()]).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/workbook.xml',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/worksheets/sheet1.xml',
    ]);
    expect(files.get('xl/workbook.xml')).toContain('name="Participants  Hack Day"');
    const sheet = files.get('xl/worksheets/sheet1.xml')!;
    expect(sheet).toContain('<c r="A1" t="inlineStr" s="1">');
    expect(sheet).toContain('Asha &lt;Gurung&gt; &amp; co');
    expect(sheet).toContain("'=HYPERLINK(&quot;http://x&quot;)");
    expect(sheet).toContain('<c r="C2"><v>3</v></c>');
    // 04:15 UTC is 10:00 in Kathmandu.
    expect(sheet).toContain('20 Dec 2026, 10:00');
    expect(sheet).toContain('<t xml:space="preserve">Yes</t>');
    expect(sheet).toContain('<autoFilter ref="A1:D3"/>');
  });
});
