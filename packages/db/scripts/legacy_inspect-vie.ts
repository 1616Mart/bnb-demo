import xlsx from 'xlsx';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FILE = path.resolve(__dirname, '../../../data/clienti.xlsx');
const wb = xlsx.readFile(FILE, { raw: true });
const ws = wb.Sheets['Vie immobili'];
const range = xlsx.utils.decode_range(ws['!ref']!);
console.log(`range: ${ws['!ref']}  rows=${range.e.r + 1}  cols=${range.e.c + 1}`);
console.log(`cols: A..${xlsx.utils.encode_col(range.e.c)}`);

console.log('\n=== ALL ROWS (col A..C, full text) ===');
for (let r = range.s.r; r <= range.e.r; r++) {
  const cells: string[] = [];
  for (let c = 0; c <= Math.min(range.e.c, 2); c++) {
    const v = ws[xlsx.utils.encode_cell({ r, c })]?.v;
    if (v != null) {
      const s = String(v);
      // Preserve leading whitespace marker
      const leadingSpaces = s.match(/^(\s+)/);
      const indent = leadingSpaces ? `[${leadingSpaces[1].length}sp]` : '';
      cells.push(`${xlsx.utils.encode_col(c)}=${indent}"${s.replace(/^\s+/, '').slice(0, 80)}"`);
    }
  }
  if (cells.length) {
    console.log(`R${r + 1}: ${cells.join(' | ')}`);
  } else {
    console.log(`R${r + 1}: (empty)`);
  }
}
