/**
 * Zero-dependency Legacy Excel (.xls / OLE2 Compound File Binary + BIFF8) parser.
 * Extracts sheets, shared strings (SST + CONTINUE), LABELSST, LABEL, NUMBER, RK, MULRK, FORMULA cached values, and BOOLERR.
 */

const OLE2_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const ENDOFCHAIN = 0xfffffffe;
const FREESECT = 0xffffffff;
const MAX_STREAM_BYTES = 20 * 1024 * 1024;
const MAX_CHAIN_STEPS = 200_000;

interface CfbDirectoryEntry {
  name: string;
  objectType: number;
  startSector: number;
  streamSize: number;
}

function readSector(buf: Buffer, sectorIndex: number, sectorSize: number): Buffer {
  const start = 512 + sectorIndex * sectorSize;
  const end = Math.min(buf.length, start + sectorSize);
  if (start < 512 || start >= buf.length) return Buffer.alloc(0);
  return buf.subarray(start, end);
}

function readChain(
  buf: Buffer,
  startSector: number,
  fat: number[],
  sectorSize: number,
  maxBytes?: number
): Buffer {
  const parts: Buffer[] = [];
  const visited = new Set<number>();
  let cur = startSector;
  let total = 0;

  while (cur !== ENDOFCHAIN && cur !== FREESECT && cur >= 0 && cur < fat.length && parts.length < MAX_CHAIN_STEPS) {
    if (visited.has(cur)) break;
    visited.add(cur);
    const slice = readSector(buf, cur, sectorSize);
    if (slice.length === 0) break;
    parts.push(slice);
    total += slice.length;
    if (total > MAX_STREAM_BYTES) {
      throw new Error('Stream OLE2 excede o limite de segurança (20 MB).');
    }
    if (maxBytes !== undefined && total >= maxBytes) break;
    cur = fat[cur];
  }

  const out = Buffer.concat(parts);
  return maxBytes !== undefined && out.length > maxBytes ? out.subarray(0, maxBytes) : out;
}

function readMiniChain(
  miniStream: Buffer,
  startMiniSector: number,
  miniFat: number[],
  miniSectorSize: number,
  size: number
): Buffer {
  const parts: Buffer[] = [];
  const visited = new Set<number>();
  let cur = startMiniSector;
  let total = 0;
  while (cur !== ENDOFCHAIN && cur !== FREESECT && cur >= 0 && cur < miniFat.length && parts.length < MAX_CHAIN_STEPS) {
    if (visited.has(cur)) break;
    visited.add(cur);
    const off = cur * miniSectorSize;
    if (off >= miniStream.length) break;
    const slice = miniStream.subarray(off, Math.min(miniStream.length, off + miniSectorSize));
    parts.push(slice);
    total += slice.length;
    if (total >= size || total > MAX_STREAM_BYTES) break;
    cur = miniFat[cur];
  }
  const out = Buffer.concat(parts);
  return out.length > size ? out.subarray(0, size) : out;
}

function extractWorkbookStream(buf: Buffer): Buffer {
  if (buf.length < 512) {
    throw new Error('Ficheiro OLE2 (.xls) truncado.');
  }
  for (let i = 0; i < OLE2_MAGIC.length; i++) {
    if (buf[i] !== OLE2_MAGIC[i]) {
      throw new Error('Assinatura OLE2 inválida.');
    }
  }

  const sectorShift = buf.readUInt16LE(30);
  const miniSectorShift = buf.readUInt16LE(32);
  const sectorSize = 1 << sectorShift;
  const miniSectorSize = 1 << miniSectorShift;
  if (sectorSize !== 512 && sectorSize !== 4096) {
    throw new Error(`Tamanho de sector OLE2 não suportado: ${sectorSize}`);
  }

  const fatSectorCount = buf.readUInt32LE(44);
  const firstDirSector = buf.readUInt32LE(48);
  const miniStreamCutoff = buf.readUInt32LE(56) || 4096;
  const firstMiniFatSector = buf.readUInt32LE(60);
  const miniFatSectorCount = buf.readUInt32LE(64);
  let firstDifatSector = buf.readUInt32LE(68);
  const difatSectorCount = buf.readUInt32LE(72);

  // Collect FAT sector indices from header DIFAT (109 entries) + chained DIFAT sectors
  const fatSectorIndices: number[] = [];
  for (let i = 0; i < 109 && fatSectorIndices.length < fatSectorCount; i++) {
    const sid = buf.readUInt32LE(76 + i * 4);
    if (sid !== FREESECT && sid !== ENDOFCHAIN) fatSectorIndices.push(sid);
  }
  let difatReads = 0;
  while (firstDifatSector !== ENDOFCHAIN && firstDifatSector !== FREESECT && difatReads < difatSectorCount && difatReads < 256) {
    const sec = readSector(buf, firstDifatSector, sectorSize);
    if (sec.length < sectorSize) break;
    const entries = sectorSize / 4 - 1;
    for (let i = 0; i < entries && fatSectorIndices.length < fatSectorCount; i++) {
      const sid = sec.readUInt32LE(i * 4);
      if (sid !== FREESECT && sid !== ENDOFCHAIN) fatSectorIndices.push(sid);
    }
    firstDifatSector = sec.readUInt32LE(entries * 4);
    difatReads++;
  }

  // Build FAT table
  const fat: number[] = [];
  for (const sid of fatSectorIndices) {
    const sec = readSector(buf, sid, sectorSize);
    for (let off = 0; off + 4 <= sec.length; off += 4) {
      fat.push(sec.readUInt32LE(off));
    }
  }

  // Read Directory stream
  const dirBuf = readChain(buf, firstDirSector, fat, sectorSize);
  const entries: CfbDirectoryEntry[] = [];
  for (let off = 0; off + 128 <= dirBuf.length; off += 128) {
    const nameByteLen = dirBuf.readUInt16LE(off + 64);
    const objectType = dirBuf[off + 66];
    const startSector = dirBuf.readUInt32LE(off + 116);
    const streamSize = sectorSize === 4096
      ? Number(dirBuf.readBigUInt64LE(off + 120))
      : dirBuf.readUInt32LE(off + 120);
    const safeNameLen = nameByteLen >= 2 ? Math.min(64, nameByteLen - 2) : 0;
    const name = safeNameLen > 0 ? dirBuf.subarray(off, off + safeNameLen).toString('utf16le') : '';
    entries.push({ name, objectType, startSector, streamSize });
  }

  const wbEntry = entries.find(e => e.objectType === 2 && /^(workbook|book)$/i.test(e.name));
  if (!wbEntry) {
    throw new Error('Stream "Workbook" não encontrado no ficheiro .xls.');
  }

  if (wbEntry.streamSize < miniStreamCutoff && firstMiniFatSector !== ENDOFCHAIN && miniFatSectorCount > 0) {
    const rootEntry = entries.find(e => e.objectType === 5);
    if (!rootEntry) throw new Error('Entrada Root OLE2 ausente.');
    const miniStream = readChain(buf, rootEntry.startSector, fat, sectorSize, rootEntry.streamSize);
    const miniFatBuf = readChain(buf, firstMiniFatSector, fat, sectorSize);
    const miniFat: number[] = [];
    for (let off = 0; off + 4 <= miniFatBuf.length; off += 4) {
      miniFat.push(miniFatBuf.readUInt32LE(off));
    }
    return readMiniChain(miniStream, wbEntry.startSector, miniFat, miniSectorSize, wbEntry.streamSize);
  }

  return readChain(buf, wbEntry.startSector, fat, sectorSize, wbEntry.streamSize);
}

function decodeRkValue(rk: number): number {
  const div100 = (rk & 0x01) !== 0;
  const isInt = (rk & 0x02) !== 0;
  let val: number;
  if (isInt) {
    val = rk >> 2;
  } else {
    const tmp = Buffer.alloc(8);
    tmp.writeUInt32LE(0, 0);
    tmp.writeUInt32LE((rk & 0xfffffffc) >>> 0, 4);
    val = tmp.readDoubleLE(0);
  }
  return div100 ? val / 100 : val;
}

function formatExcelNum(n: number): string {
  if (!Number.isFinite(n)) return '';
  if (Math.abs(n - Math.round(n)) < 1e-9) return String(Math.round(n));
  return Number(n.toFixed(4)).toString();
}

function parseSstRecords(chunks: Buffer[]): string[] {
  if (chunks.length === 0) return [];
  let chunkIdx = 0;
  let pos = 0;

  const ensureBytes = (count: number): boolean => {
    while (chunkIdx < chunks.length && pos >= chunks[chunkIdx].length) {
      chunkIdx++;
      pos = 0;
    }
    return chunkIdx < chunks.length && chunks[chunkIdx].length - pos >= count;
  };

  const readU8 = (): number => {
    ensureBytes(1);
    if (chunkIdx >= chunks.length) return 0;
    return chunks[chunkIdx][pos++];
  };

  const readU16 = (): number => {
    const b0 = readU8();
    const b1 = readU8();
    return b0 | (b1 << 8);
  };

  const readU32 = (): number => {
    const b0 = readU8();
    const b1 = readU8();
    const b2 = readU8();
    const b3 = readU8();
    return (b0 | (b1 << 8) | (b2 << 16) | (b3 << 24)) >>> 0;
  };

  if (!ensureBytes(8)) return [];
  readU32(); // total strings
  const uniqueCount = Math.min(readU32(), 50_000);
  const strings: string[] = [];

  for (let s = 0; s < uniqueCount; s++) {
    if (!ensureBytes(3)) break;
    let charsLeft = readU16();
    let flags = readU8();
    let isUtf16 = (flags & 0x01) !== 0;
    const hasExt = (flags & 0x04) !== 0;
    const hasRich = (flags & 0x08) !== 0;

    const richRuns = hasRich ? readU16() : 0;
    const extBytes = hasExt ? readU32() : 0;

    let out = '';
    while (charsLeft > 0 && chunkIdx < chunks.length) {
      if (pos >= chunks[chunkIdx].length) {
        chunkIdx++;
        pos = 0;
        if (chunkIdx >= chunks.length) break;
        // Continuation record starts with option byte for split string
        flags = readU8();
        isUtf16 = (flags & 0x01) !== 0;
      }
      const availBytes = chunks[chunkIdx].length - pos;
      const bpc = isUtf16 ? 2 : 1;
      const canRead = Math.min(charsLeft, Math.floor(availBytes / bpc));
      if (canRead <= 0) break;
      const slice = chunks[chunkIdx].subarray(pos, pos + canRead * bpc);
      out += isUtf16 ? slice.toString('utf16le') : slice.toString('latin1');
      pos += canRead * bpc;
      charsLeft -= canRead;
    }

    // Skip rich text formatting runs (4 bytes each) & extended phonetic data
    let skip = richRuns * 4 + extBytes;
    while (skip > 0 && chunkIdx < chunks.length) {
      const avail = chunks[chunkIdx].length - pos;
      if (avail <= skip) {
        skip -= avail;
        chunkIdx++;
        pos = 0;
      } else {
        pos += skip;
        skip = 0;
      }
    }

    strings.push(out);
  }

  return strings;
}

function readShortBiffString(data: Buffer, offset: number): string {
  if (offset + 2 > data.length) return '';
  const charLen = data[offset];
  const flags = data[offset + 1];
  const isUtf16 = (flags & 0x01) !== 0;
  const start = offset + 2;
  const byteLen = charLen * (isUtf16 ? 2 : 1);
  if (start + byteLen > data.length) return '';
  return isUtf16
    ? data.subarray(start, start + byteLen).toString('utf16le')
    : data.subarray(start, start + byteLen).toString('latin1');
}

function readLongBiffString(data: Buffer, offset: number): string {
  if (offset + 3 > data.length) return '';
  const charLen = data.readUInt16LE(offset);
  const flags = data[offset + 2];
  const isUtf16 = (flags & 0x01) !== 0;
  const start = offset + 3;
  const byteLen = charLen * (isUtf16 ? 2 : 1);
  if (start + byteLen > data.length) return '';
  return isUtf16
    ? data.subarray(start, start + byteLen).toString('utf16le')
    : data.subarray(start, start + byteLen).toString('latin1');
}

export function parseXlsOle2Buffer(
  buffer: Buffer,
  maxRows = 200
): { sheets: Array<{ name: string; rows: string[][] }> } {
  const wb = extractWorkbookStream(buffer);
  const boundSheets: Array<{ name: string; bofOffset: number }> = [];
  const sstChunks: Buffer[] = [];
  let inSst = false;

  // Pass 1: locate BOUNDSHEET definitions & SST (+ CONTINUE)
  let off = 0;
  while (off + 4 <= wb.length) {
    const recId = wb.readUInt16LE(off);
    const recLen = wb.readUInt16LE(off + 2);
    const dataStart = off + 4;
    const dataEnd = Math.min(wb.length, dataStart + recLen);
    const data = wb.subarray(dataStart, dataEnd);
    off = dataEnd;

    if (recId === 0x0085 && data.length >= 8) {
      const bofOffset = data.readUInt32LE(0);
      const sheetType = data[5];
      if (sheetType === 0x00) { // worksheet
        const name = readShortBiffString(data, 6) || `Folha ${boundSheets.length + 1}`;
        boundSheets.push({ name, bofOffset });
      }
      inSst = false;
    } else if (recId === 0x00fc) {
      sstChunks.push(data);
      inSst = true;
    } else if (recId === 0x003c && inSst) {
      sstChunks.push(data);
    } else {
      inSst = false;
    }

    if (recId === 0x000a && boundSheets.length > 0 && sstChunks.length > 0) {
      break;
    }
  }

  const sst = parseSstRecords(sstChunks);
  const resultSheets: Array<{ name: string; rows: string[][] }> = [];

  // Pass 2: read cells from each worksheet stream
  const targets = boundSheets.length > 0 ? boundSheets : [{ name: 'Folha1', bofOffset: 0 }];
  for (const sheet of targets) {
    const cellMap = new Map<number, Map<number, string>>();
    const setCell = (r: number, c: number, val: string) => {
      if (r < 0 || r >= maxRows || c < 0 || c > 64) return;
      let rowMap = cellMap.get(r);
      if (!rowMap) {
        rowMap = new Map();
        cellMap.set(r, rowMap);
      }
      rowMap.set(c, val);
    };

    let p = sheet.bofOffset;
    let started = false;
    while (p + 4 <= wb.length) {
      const recId = wb.readUInt16LE(p);
      const recLen = wb.readUInt16LE(p + 2);
      const ds = p + 4;
      const de = Math.min(wb.length, ds + recLen);
      const d = wb.subarray(ds, de);
      p = de;

      if (recId === 0x0809) {
        started = true;
        continue;
      }
      if (recId === 0x000a && started) {
        break;
      }
      if (recId === 0x00fd && d.length >= 10) {
        // LABELSST
        const r = d.readUInt16LE(0);
        const c = d.readUInt16LE(2);
        const sstIndex = d.readUInt32LE(6);
        setCell(r, c, sst[sstIndex] ?? '');
      } else if (recId === 0x0204 && d.length >= 9) {
        // LABEL
        const r = d.readUInt16LE(0);
        const c = d.readUInt16LE(2);
        setCell(r, c, readLongBiffString(d, 6));
      } else if (recId === 0x0203 && d.length >= 14) {
        // NUMBER
        const r = d.readUInt16LE(0);
        const c = d.readUInt16LE(2);
        setCell(r, c, formatExcelNum(d.readDoubleLE(6)));
      } else if (recId === 0x027e && d.length >= 10) {
        // RK
        const r = d.readUInt16LE(0);
        const c = d.readUInt16LE(2);
        setCell(r, c, formatExcelNum(decodeRkValue(d.readInt32LE(6))));
      } else if (recId === 0x00bd && d.length >= 12) {
        // MULRK
        const r = d.readUInt16LE(0);
        const firstCol = d.readUInt16LE(2);
        const lastCol = d.readUInt16LE(d.length - 2);
        for (let c = firstCol; c <= lastCol; c++) {
          const rkOff = 4 + (c - firstCol) * 6 + 2;
          if (rkOff + 4 <= d.length - 2) {
            setCell(r, c, formatExcelNum(decodeRkValue(d.readInt32LE(rkOff))));
          }
        }
      } else if (recId === 0x0006 && d.length >= 14) {
        // FORMULA cached numeric result (when bytes 12..13 != 0xFFFF)
        const r = d.readUInt16LE(0);
        const c = d.readUInt16LE(2);
        const special = d.readUInt16LE(12);
        if (special !== 0xffff) {
          setCell(r, c, formatExcelNum(d.readDoubleLE(6)));
        }
      } else if (recId === 0x0205 && d.length >= 8) {
        // BOOLERR
        const r = d.readUInt16LE(0);
        const c = d.readUInt16LE(2);
        const val = d[6];
        const isErr = d[7] === 1;
        setCell(r, c, isErr ? '#ERR' : val ? 'TRUE' : 'FALSE');
      }
    }

    const rowIndices = Array.from(cellMap.keys()).sort((a, b) => a - b);
    const rows: string[][] = [];
    for (const ri of rowIndices) {
      const rm = cellMap.get(ri)!;
      const maxCol = Math.max(...Array.from(rm.keys()));
      const arr: string[] = [];
      for (let c = 0; c <= maxCol; c++) {
        arr.push((rm.get(c) || '').trim());
      }
      if (arr.some(Boolean)) rows.push(arr);
    }
    if (rows.length > 0) {
      resultSheets.push({ name: sheet.name, rows });
    }
  }

  return { sheets: resultSheets };
}
