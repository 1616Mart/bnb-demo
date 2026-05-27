import xlsx from 'xlsx';
import path from 'node:path';

const filePath = path.resolve(process.cwd(), '../../data/clienti.xlsx');
const wb = xlsx.readFile(filePath, { cellDates: false, raw: true });
const ws = wb.Sheets['Clienti'];
const range = xlsx.utils.decode_range(ws['!ref']!);

function getCell(r: number, c: number): unknown {
  const cell = ws[xlsx.utils.encode_cell({ r, c })];
  return cell?.v ?? '';
}

function dumpRowFull(r: number, fromC = 0, toC = range.e.c) {
  const cells: string[] = [];
  for (let c = fromC; c <= toC; c++) {
    const v = getCell(r, c);
    if (v !== '' && v != null) {
      cells.push(`${xlsx.utils.encode_col(c)}=${String(v).slice(0, 40)}`);
    }
  }
  return cells.join(' | ');
}

const argv = process.argv.slice(2);
if (argv.length === 0) {
  console.log('Usage: inspect-excel.ts <fromRow> <toRow>');
  console.log(`Range: rows 1..${range.e.r + 1}`);
  process.exit(0);
}

const fromRow = Number(argv[0]) - 1;
const toRow = Number(argv[1] ?? argv[0]) - 1;
for (let r = fromRow; r <= toRow; r++) {
  console.log(`R${r + 1}: ${dumpRowFull(r) || '(empty)'}`);
}
