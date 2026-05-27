import xlsx from 'xlsx';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FILE = path.resolve(__dirname, '../../../data/clienti.xlsx');
const wb = xlsx.readFile(FILE, { raw: true });
const ws = wb.Sheets['Clienti'];
const range = xlsx.utils.decode_range(ws['!ref']!);

const targets = [
  'ENNIO MATTEO',
  'SILVia GIACOMASSI',
  'SIMONE BERTAN',
  'DAVIDE CORRIAS',
  'JJ SSD ARL',
  'DHEVYL',
  'EMMETI IMMOBILIARE',
  'F&G CONSULTING',
];

function dumpRow(r: number, maxC = 41) {
  const cells: string[] = [];
  for (let c = 0; c <= maxC; c++) {
    const v = ws[xlsx.utils.encode_cell({ r, c })]?.v;
    if (v != null && String(v).trim()) {
      cells.push(`${xlsx.utils.encode_col(c)}=${String(v).slice(0, 35)}`);
    }
  }
  return cells.join(' | ');
}

for (let r = 0; r <= range.e.r; r++) {
  const a = ws[xlsx.utils.encode_cell({ r, c: 0 })]?.v;
  if (typeof a === 'string' && targets.some((t) => a.trim() === t)) {
    console.log(`\n=== R${r + 1}: ${a.trim()} ===`);
    console.log(`R${r + 1}: ${dumpRow(r)}`);
    for (let r2 = r + 1; r2 <= Math.min(r + 12, range.e.r); r2++) {
      const row = dumpRow(r2);
      if (!row) {
        console.log(`R${r2 + 1}: (empty -- group end)`);
        break;
      }
      console.log(`R${r2 + 1}: ${row}`);
    }
  }
}
