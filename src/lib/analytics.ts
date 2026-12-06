import Papa from 'papaparse';
import type {
  CellValue,
  ColumnProfile,
  ColumnSchema,
  ColumnType,
  DataRecord,
  TableAnalyticsSummary,
  UserTable,
} from '../types/data';

export function generateId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function coerceCellValue(raw: unknown, targetType?: ColumnType): CellValue {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return null;
    return targetType === 'string' || targetType === 'category' || targetType === 'date' ? String(raw) : raw;
  }
  if (typeof raw === 'boolean') {
    return targetType === 'string' || targetType === 'category' ? String(raw) : raw;
  }
  const str = String(raw).trim();
  if (str === '' || str.toLowerCase() === 'null' || str.toLowerCase() === 'na' || str.toLowerCase() === 'n/a') {
    return null;
  }
  if (targetType === 'string' || targetType === 'category' || targetType === 'date') {
    return str;
  }
  if (str.toLowerCase() === 'true') return true;
  if (str.toLowerCase() === 'false') return false;
  if (targetType === 'boolean') {
    return str === '1' || str.toLowerCase() === 'yes';
  }
  // Numeric detection (supports commas cleanup cautiously)
  const cleanedNum = str.replace(/,/g, '');
  if (/^-?\d+(\.\d+)?$/.test(cleanedNum)) {
    const parsed = Number(cleanedNum);
    if (Number.isFinite(parsed)) return parsed;
  }
  return str;
}

export function inferColumnSchemas(rawRows: Record<string, unknown>[]): {
  columns: ColumnSchema[];
  rows: DataRecord[];
} {
  const keySet = new Set<string>();
  for (const row of rawRows) {
    for (const k of Object.keys(row)) {
      const trimmed = k.trim();
      if (trimmed && trimmed !== '_id') keySet.add(trimmed);
    }
  }
  const columnNames = Array.from(keySet);

  const rows: DataRecord[] = rawRows.map((raw, idx) => {
    const rec: DataRecord = { _id: generateId(`r${idx}`) };
    for (const col of columnNames) {
      rec[col] = coerceCellValue(raw[col]);
    }
    return rec;
  });

  const columns: ColumnSchema[] = columnNames.map((name) => {
    const nonNull = rows.map((r) => r[name]).filter((v) => v !== null && v !== undefined);
    if (nonNull.length === 0) {
      return { name, type: 'string' };
    }

    const numCount = nonNull.filter((v) => typeof v === 'number').length;
    const boolCount = nonNull.filter((v) => typeof v === 'boolean').length;
    const dateCount = nonNull.filter((v) => {
      if (typeof v !== 'string') return false;
      if (v.length < 6 || v.length > 32) return false;
      if (!/[-/]/.test(v)) return false;
      const t = Date.parse(v);
      return !Number.isNaN(t);
    }).length;

    let type: ColumnType = 'string';
    if (numCount / nonNull.length >= 0.8) {
      type = 'number';
    } else if (boolCount / nonNull.length >= 0.85) {
      type = 'boolean';
    } else if (dateCount / nonNull.length >= 0.8) {
      type = 'date';
    } else {
      const unique = new Set(nonNull.map(String)).size;
      const avgLen = nonNull.reduce<number>((acc, v) => acc + String(v).length, 0) / nonNull.length;
      if (unique <= Math.min(20, Math.max(2, Math.floor(nonNull.length * 0.5))) && avgLen < 42) {
        type = 'category';
      } else {
        type = 'string';
      }
    }

    return { name, type };
  });

  return { columns, rows };
}

export function parseCsvFile(file: File): Promise<{ columns: ColumnSchema[]; rows: DataRecord[] }> {
  return new Promise((resolve, reject) => {
    Papa.parse<Record<string, unknown>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        if (!results.data || results.data.length === 0) {
          reject(new Error('The CSV file contains no data rows.'));
          return;
        }
        resolve(inferColumnSchemas(results.data));
      },
      error: (err) => reject(new Error(err.message || 'Failed to parse CSV file.')),
    });
  });
}

export async function parseJsonFile(file: File): Promise<{ columns: ColumnSchema[]; rows: DataRecord[] }> {
  const text = await file.text();
  const parsed = JSON.parse(text);
  const arr = Array.isArray(parsed)
    ? parsed
    : parsed && Array.isArray(parsed.data)
      ? parsed.data
      : parsed && Array.isArray(parsed.records)
        ? parsed.records
        : null;

  if (!arr || arr.length === 0) {
    throw new Error('JSON file must contain a non-empty array of objects (or a "data"/"records" array).');
  }
  const objects = arr.filter((item: unknown): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && !Array.isArray(item)));
  if (objects.length === 0) {
    throw new Error('No valid JSON record objects found.');
  }
  return inferColumnSchemas(objects);
}

export function computeTableAnalytics(table: UserTable): TableAnalyticsSummary {
  const rowCount = table.rows.length;
  const columnCount = table.columns.length;
  let totalNonNull = 0;
  const totalCells = rowCount * columnCount;

  const profiles: ColumnProfile[] = table.columns.map((col) => {
    const values = table.rows.map((r) => r[col.name]);
    const nonNull = values.filter((v) => v !== null && v !== undefined && v !== '');
    totalNonNull += nonNull.length;
    const nullCount = rowCount - nonNull.length;
    const freq = new Map<string, number>();
    for (const v of nonNull) {
      const k = String(v);
      freq.set(k, (freq.get(k) || 0) + 1);
    }
    const topValues = Array.from(freq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([value, count]) => ({ value, count }));

    const profile: ColumnProfile = {
      name: col.name,
      type: col.type,
      nonNullCount: nonNull.length,
      nullCount,
      nullRate: rowCount > 0 ? nullCount / rowCount : 0,
      uniqueCount: freq.size,
      topValues,
    };

    if (col.type === 'number') {
      const nums = nonNull
        .map((v) => (typeof v === 'number' ? v : Number(v)))
        .filter((n) => Number.isFinite(n))
        .sort((a, b) => a - b);
      if (nums.length > 0) {
        const sum = nums.reduce((a, b) => a + b, 0);
        const mean = sum / nums.length;
        const mid = Math.floor(nums.length / 2);
        const median = nums.length % 2 === 0 ? (nums[mid - 1] + nums[mid]) / 2 : nums[mid];
        const variance = nums.reduce((acc, n) => acc + (n - mean) ** 2, 0) / nums.length;
        profile.min = nums[0];
        profile.max = nums[nums.length - 1];
        profile.sum = sum;
        profile.mean = mean;
        profile.median = median;
        profile.stdDev = Math.sqrt(variance);
      }
    }

    return profile;
  });

  const numericColumns = table.columns.filter((c) => c.type === 'number').map((c) => c.name);
  const categoricalColumns = table.columns.filter((c) => c.type === 'category' || c.type === 'boolean').map((c) => c.name);
  const dateColumns = table.columns.filter((c) => c.type === 'date').map((c) => c.name);
  const textColumns = table.columns.filter((c) => c.type === 'string' || c.type === 'category').map((c) => c.name);

  // Compute Pearson correlations across numeric columns (up to first 8 numeric columns)
  const correlations: { colA: string; colB: string; r: number }[] = [];
  const corrCols = numericColumns.slice(0, 8);
  for (let i = 0; i < corrCols.length; i++) {
    for (let j = i + 1; j < corrCols.length; j++) {
      const colA = corrCols[i];
      const colB = corrCols[j];
      const pairs: [number, number][] = [];
      for (const row of table.rows) {
        const rawA = row[colA];
        const rawB = row[colB];
        const a =
          typeof rawA === 'number'
            ? rawA
            : typeof rawA === 'string' && rawA.trim() !== ''
              ? Number(rawA)
              : NaN;
        const b =
          typeof rawB === 'number'
            ? rawB
            : typeof rawB === 'string' && rawB.trim() !== ''
              ? Number(rawB)
              : NaN;
        if (Number.isFinite(a) && Number.isFinite(b)) {
          pairs.push([a, b]);
        }
      }
      if (pairs.length >= 3) {
        const meanA = pairs.reduce((s, p) => s + p[0], 0) / pairs.length;
        const meanB = pairs.reduce((s, p) => s + p[1], 0) / pairs.length;
        let num = 0;
        let denA = 0;
        let denB = 0;
        for (const [a, b] of pairs) {
          const da = a - meanA;
          const db = b - meanB;
          num += da * db;
          denA += da * da;
          denB += db * db;
        }
        const denom = Math.sqrt(denA * denB);
        if (denom > 1e-12) {
          correlations.push({ colA, colB, r: Number((num / denom).toFixed(4)) });
        }
      }
    }
  }
  correlations.sort((a, b) => Math.abs(b.r) - Math.abs(a.r));

  // Z-Score Anomaly Detection (|z| >= 2.5)
  const anomalies: TableAnalyticsSummary['anomalies'] = [];
  for (const profile of profiles) {
    if (profile.type === 'number' && profile.mean !== undefined && profile.stdDev && profile.stdDev > 1e-9) {
      table.rows.forEach((row, rowIndex) => {
        const rawVal = row[profile.name];
        const num =
          typeof rawVal === 'number'
            ? rawVal
            : typeof rawVal === 'string' && rawVal.trim() !== ''
              ? Number(rawVal)
              : NaN;
        if (Number.isFinite(num)) {
          const z = (num - profile.mean!) / profile.stdDev!;
          if (Math.abs(z) >= 2.5) {
            anomalies.push({
              rowIndex,
              rowId: row._id,
              column: profile.name,
              value: num,
              zScore: Number(z.toFixed(2)),
            });
          }
        }
      });
    }
  }
  anomalies.sort((a, b) => Math.abs(b.zScore) - Math.abs(a.zScore));

  return {
    tableId: table.id,
    tableName: table.name,
    rowCount,
    columnCount,
    completeness: totalCells > 0 ? Number(((totalNonNull / totalCells) * 100).toFixed(1)) : 100,
    numericColumns,
    categoricalColumns,
    dateColumns,
    textColumns,
    profiles,
    correlations,
    anomalies: anomalies.slice(0, 100),
  };
}

export interface StructuredFilter {
  column: string;
  operator: string;
  value: string;
}

export function applyStructuredQuery(
  rows: DataRecord[],
  filters: StructuredFilter[],
  sortBy?: string,
  sortDir?: string
): DataRecord[] {
  let result = rows.filter((row) => {
    return filters.every((f) => {
      const cell = row[f.column];
      if (cell === null || cell === undefined) return false;
      const cellNum =
        typeof cell === 'number'
          ? cell
          : typeof cell === 'string' && cell.trim() !== ''
            ? Number(cell)
            : NaN;
      const valNum = f.value.trim() !== '' ? Number(f.value) : NaN;
      const bothNum = Number.isFinite(cellNum) && Number.isFinite(valNum);

      switch (f.operator) {
        case 'gt':
          return bothNum ? cellNum > valNum : String(cell) > f.value;
        case 'gte':
          return bothNum ? cellNum >= valNum : String(cell) >= f.value;
        case 'lt':
          return bothNum ? cellNum < valNum : String(cell) < f.value;
        case 'lte':
          return bothNum ? cellNum <= valNum : String(cell) <= f.value;
        case 'neq':
          return bothNum ? cellNum !== valNum : String(cell).toLowerCase() !== f.value.toLowerCase();
        case 'contains':
          return String(cell).toLowerCase().includes(f.value.toLowerCase());
        case 'eq':
        default:
          return bothNum ? cellNum === valNum : String(cell).toLowerCase() === f.value.toLowerCase();
      }
    });
  });

  if (sortBy) {
    const dir = sortDir?.toLowerCase() === 'desc' ? -1 : 1;
    result = [...result].sort((a, b) => {
      const av = a[sortBy];
      const bv = b[sortBy];
      if (av === bv) return 0;
      if (av === null || av === undefined) return 1;
      if (bv === null || bv === undefined) return -1;
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
      return String(av).localeCompare(String(bv)) * dir;
    });
  }
  return result;
}

export function exportTableToCsv(table: UserTable): string {
  const fields = table.columns.map((c) => c.name);
  if (table.rows.length === 0) {
    return Papa.unparse({ fields, data: [] });
  }
  const cleanRows = table.rows.map((row) => {
    const obj: Record<string, CellValue> = {};
    for (const col of table.columns) {
      obj[col.name] = row[col.name] ?? '';
    }
    return obj;
  });
  return Papa.unparse({ fields, data: cleanRows });
}

export function exportTableToSqlDdl(table: UserTable): string {
  const safeTableName = table.name.toLowerCase().replace(/[^a-z0-9_]/g, '_') || 'user_table';
  const typeMap: Record<ColumnType, string> = {
    number: 'DOUBLE PRECISION',
    string: 'TEXT',
    date: 'TIMESTAMP',
    boolean: 'BOOLEAN',
    category: 'VARCHAR(128)',
  };
  const cols = table.columns.map((c) => {
    const safeCol = c.name.toLowerCase().replace(/[^a-z0-9_]/g, '_');
    return `  ${safeCol} ${typeMap[c.type]}${c.required ? ' NOT NULL' : ''}`;
  });
  return `CREATE TABLE ${safeTableName} (\n  id VARCHAR(64) PRIMARY KEY,\n${cols.join(',\n')}\n);`;
}

export function downloadTextFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function buildDatasetContextForAI(tables: UserTable[], activeTableId?: string): Record<string, unknown> {
  if (tables.length === 0) {
    return { status: 'empty', message: 'User has not uploaded or created any tables yet.' };
  }
  return {
    tableCount: tables.length,
    activeTableId: activeTableId ?? tables[0]?.id,
    tables: tables.map((t) => {
      const analytics = computeTableAnalytics(t);
      return {
        id: t.id,
        name: t.name,
        description: t.description,
        rowCount: analytics.rowCount,
        completenessPercent: analytics.completeness,
        columns: analytics.profiles.map((p) => ({
          name: p.name,
          type: p.type,
          nullRate: Number((p.nullRate * 100).toFixed(1)),
          uniqueCount: p.uniqueCount,
          min: p.min !== undefined ? Number(p.min.toFixed(3)) : undefined,
          max: p.max !== undefined ? Number(p.max.toFixed(3)) : undefined,
          mean: p.mean !== undefined ? Number(p.mean.toFixed(3)) : undefined,
          stdDev: p.stdDev !== undefined ? Number(p.stdDev.toFixed(3)) : undefined,
          topValues: p.topValues.slice(0, 4),
        })),
        topCorrelations: analytics.correlations.slice(0, 6),
        anomalyCount: analytics.anomalies.length,
        sampleRows: t.rows.slice(0, 8).map(({ _id, ...rest }) => rest),
      };
    }),
  };
}
