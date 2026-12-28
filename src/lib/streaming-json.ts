/**
 * Low-memory streaming JSON array item scanner & chunked native file I/O helpers.
 *
 * Prevents mobile Android WebView OOM crashes and UI freezes when downloading
 * large 10–50 MB dictionaries or commentaries by:
 * 1. Splitting incoming network chunks at JSON object boundaries (`{ ... }`) on the fly
 *    so V8 never holds a 50 MB string + 200 MB parsed AST simultaneously.
 * 2. Chunking Capacitor Filesystem writes (<= 192 KB per call via writeFile + appendFile)
 *    so large files never blow Android's WebView-to-Java Bridge heap.
 */

export async function streamJsonArrayItems(
  res: Response,
  targetKey: string | null,
  expectedBytes: number,
  onBatch: (itemsJson: string[], bytesRead: number, pct: number) => Promise<void>
): Promise<{ totalBytes: number; itemCount: number }> {
  let depth = 0;
  let inString = false;
  let escaped = false;
  let expectingRootValue = false;
  let collectingRootKey = false;
  let rootKeyBuf = '';
  let lastRootKey = '';
  let enteredArray = false;
  let targetArrayDepth = targetKey === null ? 1 : 2;
  let collectingItem = false;
  let itemParts: string[] = [];
  let finishedArray = false;

  let bytesRead = 0;
  let itemCount = 0;

  const processTextChunk = async (chunk: string, pct: number) => {
    if (!chunk || finishedArray) return;
    const completedBatch: string[] = [];
    let itemStart = collectingItem ? 0 : -1;

    for (let i = 0; i < chunk.length; i++) {
      const ch = chunk[i];

      if (inString) {
        if (escaped) {
          if (collectingRootKey) rootKeyBuf += ch;
          escaped = false;
          continue;
        }
        if (ch === '\\') {
          if (collectingRootKey) rootKeyBuf += ch;
          escaped = true;
          continue;
        }
        if (ch === '"') {
          inString = false;
          if (collectingRootKey) {
            lastRootKey = rootKeyBuf;
            rootKeyBuf = '';
            collectingRootKey = false;
          }
          continue;
        }
        if (collectingRootKey) {
          rootKeyBuf += ch;
        }
        continue;
      }

      // Outside JSON string
      if (ch === '"') {
        inString = true;
        if (!enteredArray && targetKey !== null && depth === 1 && !expectingRootValue) {
          collectingRootKey = true;
          rootKeyBuf = '';
        }
        continue;
      }

      if (ch === '{') {
        if (enteredArray && depth === targetArrayDepth && !collectingItem) {
          collectingItem = true;
          itemStart = i;
          itemParts = [];
        }
        depth++;
        continue;
      }

      if (ch === '}') {
        depth--;
        if (collectingItem && depth === targetArrayDepth) {
          const tail = chunk.slice(Math.max(0, itemStart), i + 1);
          if (itemParts.length > 0) {
            itemParts.push(tail);
            completedBatch.push(itemParts.join(''));
          } else {
            completedBatch.push(tail);
          }
          itemParts = [];
          collectingItem = false;
          itemStart = -1;
          itemCount++;
        }
        continue;
      }

      if (ch === '[') {
        if (!enteredArray) {
          if (targetKey === null && depth === 0) {
            enteredArray = true;
            targetArrayDepth = 1;
          } else if (
            targetKey !== null &&
            depth === 1 &&
            expectingRootValue &&
            lastRootKey === targetKey
          ) {
            enteredArray = true;
            targetArrayDepth = 2;
            expectingRootValue = false;
          }
        }
        depth++;
        continue;
      }

      if (ch === ']') {
        if (enteredArray && depth === targetArrayDepth) {
          enteredArray = false;
          finishedArray = true;
        }
        depth--;
        continue;
      }

      if (!enteredArray && targetKey !== null && depth === 1) {
        if (ch === ':') {
          expectingRootValue = true;
        } else if (ch === ',') {
          expectingRootValue = false;
          lastRootKey = '';
        }
      }
    }

    if (collectingItem && itemStart >= 0) {
      itemParts.push(chunk.slice(itemStart));
    }

    if (completedBatch.length > 0) {
      await onBatch(completedBatch, bytesRead, pct);
    } else if (pct > 0) {
      await onBatch([], bytesRead, pct);
    }
  };

  const reader = res.body?.getReader();
  if (reader) {
    const decoder = new TextDecoder();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      bytesRead += value.byteLength;
      const pct = expectedBytes > 0 ? Math.min(97, Math.round((bytesRead * 97) / expectedBytes)) : 0;
      const textChunk = decoder.decode(value, { stream: true });
      await processTextChunk(textChunk, pct);
    }
    const tailText = decoder.decode();
    if (tailText) {
      const pct = expectedBytes > 0 ? Math.min(98, Math.round((bytesRead * 98) / expectedBytes)) : 98;
      await processTextChunk(tailText, pct);
    }
  } else {
    // Fallback if stream reader is unavailable: still scan in 512 KB slices
    const raw = await res.text();
    bytesRead = raw.length;
    const step = 524288;
    for (let offset = 0; offset < raw.length; offset += step) {
      const slice = raw.slice(offset, Math.min(raw.length, offset + step));
      const pct = Math.min(98, Math.round(((offset + slice.length) * 98) / Math.max(1, raw.length)));
      await processTextChunk(slice, pct);
    }
  }

  return { totalBytes: bytesRead, itemCount };
}

/**
 * Writes large UTF-8 files to Capacitor Filesystem in safe <= 192 KB slices
 * (writeFile for first slice, appendFile for the remainder) so Android's
 * WebView-to-Java Bridge never hits memory or payload serialization limits.
 */
export async function writeDeviceFileChunked(
  fs: any,
  path: string,
  content: string,
  chunkChars = 196608
): Promise<void> {
  if (!fs || !content) return;
  if (content.length <= chunkChars) {
    await fs.writeFile({
      path,
      data: content,
      directory: 'DOCUMENTS',
      encoding: 'utf8',
      recursive: true,
    });
    return;
  }

  let offset = 0;
  await fs.writeFile({
    path,
    data: content.slice(0, chunkChars),
    directory: 'DOCUMENTS',
    encoding: 'utf8',
    recursive: true,
  });
  offset = chunkChars;

  while (offset < content.length) {
    const end = Math.min(content.length, offset + chunkChars);
    await fs.appendFile({
      path,
      data: content.slice(offset, end),
      directory: 'DOCUMENTS',
      encoding: 'utf8',
    });
    offset = end;
  }
}

/**
 * Reads a native Documents file safely, using Capacitor v7+ readFileInChunks
 * when available so large backup files never pass in a single bridge return.
 */
export async function readDeviceFileSafe(fs: any, path: string): Promise<string | null> {
  if (!fs) return null;
  if (typeof fs.readFileInChunks === 'function') {
    try {
      return await new Promise<string | null>((resolve) => {
        const chunks: string[] = [];
        let settled = false;
        const finish = (val: string | null) => {
          if (!settled) {
            settled = true;
            resolve(val);
          }
        };
        fs.readFileInChunks(
          {
            path,
            directory: 'DOCUMENTS',
            encoding: 'utf8',
            chunkSize: 196608,
          },
          (result: { data?: string } | null, err?: unknown) => {
            if (err) {
              finish(null);
              return;
            }
            if (!result || !result.data) {
              finish(chunks.length > 0 ? chunks.join('') : null);
              return;
            }
            chunks.push(String(result.data));
          }
        ).catch(() => finish(null));
      });
    } catch {
      // fall through to standard readFile
    }
  }
  try {
    const file = await fs.readFile({
      path,
      directory: 'DOCUMENTS',
      encoding: 'utf8',
    });
    return typeof file?.data === 'string' && file.data.length > 0 ? file.data : null;
  } catch {
    return null;
  }
}
