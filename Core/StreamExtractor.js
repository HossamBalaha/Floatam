// StreamExtractor.js — the streaming archive extraction path (the multi-gigabyte ZIP/TAR path).
// Contract: the classic engines read a WHOLE archive into RAM before the first entry lands; this
// module reads the central directory (ZIP) or walks the sequential header blocks (TAR) through
// File.slice() and materializes ONLY ONE ENTRY at a time — a 10 GB archive of 500 MB entries peaks
// at roughly one entry's compressed + inflated size, not the archive's total. Writing happens
// through the File System Access API's createWritable streams (the only in-browser real-file
// write path); when the browser has no FSA the module reports the honest fallback (downloads)
// and the caller routes back to the classic engine. Extraction of encrypted entries reuses the
// ArchiveEngine's per-entry decrypt helpers so the crypto stays in exactly one place.

// Wrap the module in an IIFE.
(function () {
  // The module object.
  const StreamExtractor = {};

  // Report whether streaming extraction is possible in this browser (the FSA write path).
  StreamExtractor.CanStream = function () {
    // The picker entry point is the reliable signal (a writable stream needs the same origin power).
    return typeof window.showOpenFilePicker === "function" && typeof FileSystemFileHandle !== "undefined";
  };

  // Read a big-endian u16 from a Uint8Array at an offset.
  function ReadU16be(bytes, offset) {
    // The value.
    return (bytes[offset] << 8) | bytes[offset + 1];
  }

  // Read a little-endian u16 from a Uint8Array at an offset.
  function ReadU16le(bytes, offset) {
    // The value.
    return bytes[offset] | (bytes[offset + 1] << 8);
  }

  // Read a little-endian u32 from a Uint8Array at an offset.
  function ReadU32le(bytes, offset) {
    // The value.
    return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0;
  }

  // Decode UTF-8 bytes (the TextDecoder path every modern browser has).
  function DecodeUtf8(bytes) {
    // The text.
    return new TextDecoder("utf-8").decode(bytes);
  }

  // Read a byte range of a File as a Uint8Array (THE core primitive: a slice materializes only
  // the requested range, never the whole file).
  async function ReadSlice(file, start, length) {
    // The slice view.
    const blob = file.slice(start, start + length);
    // The bytes.
    return new Uint8Array(await blob.arrayBuffer());
  }

  // Ensure a nested directory path exists under a handle and return the deepest directory handle.
  async function EnsureDirectory(rootHandle, segments) {
    // The current handle.
    let current = rootHandle;
    // Walk the segments.
    for (let i = 0; i < segments.length; i++) {
      // Descend (creating when missing).
      current = await current.getDirectoryHandle(segments[i], { create: true });
    }
    // Hand it back.
    return current;
  }

  // Stream one entry's bytes into a writable file handle (chunked so even a single huge entry
  // never needs a second copy in RAM beyond the inflate buffer).
  async function WriteEntry(directoryHandle, entryName, dataBytes) {
    // Split the entry path.
    const segments = entryName.split("/").filter((segment) => segment.length > 0);
    // The file name is the last segment.
    const fileName = segments.pop();
    // A nameless entry is corrupt.
    if (!fileName) {
      // Refuse.
      throw new Error("The archive entry has no usable file name");
    }
    // The parent directory.
    const parentDir = await EnsureDirectory(directoryHandle, segments);
    // The file handle.
    const fileHandle = await parentDir.getFileHandle(fileName, { create: true });
    // The writable stream.
    const writable = await fileHandle.createWritable();
    // The chunk size (4 MiB writes keep the memory flat and the disk happy).
    const chunkSize = 4 * 1024 * 1024;
    // Walk the data.
    for (let offset = 0; offset < dataBytes.length; offset += chunkSize) {
      // The chunk view.
      const chunk = dataBytes.subarray(offset, Math.min(offset + chunkSize, dataBytes.length));
      // Write it.
      await writable.write(chunk);
    }
    // Close the stream.
    await writable.close();
  }

  // Extract a ZIP archive entry-by-entry into a chosen directory handle. Only the central
  // directory (plus one entry at a time) is ever held in RAM. Returns a report:
  // { Entries: [{Name, Bytes, Method}], Notes: [string] }.
  StreamExtractor.ExtractZipStreaming = async function (archiveFile, directoryHandle, passwordProvider, progressCallback) {
    // The honest size guard: the EOCD scan reads at most 64 KiB + the central directory slice.
    if (archiveFile.size < 22) {
      // Refuse.
      throw new Error("ZIP: the file is too short to be an archive");
    }
    // Read the last 64 KiB + 22 bytes (the EOCD scan window).
    const tailLength = Math.min(archiveFile.size, 22 + 65536);
    // The tail bytes.
    const tail = await ReadSlice(archiveFile, archiveFile.size - tailLength, tailLength);
    // The EOCD scan (backwards for the signature).
    let eocdOffset = -1;
    // Scan.
    for (let i = tail.length - 22; i >= 0; i--) {
      // The signature (little-endian PK\x05\x06 = 0x06054b50).
      if (ReadU32le(tail, i) === 0x06054b50) {
        // Found.
        eocdOffset = i;
        // Stop.
        break;
      }
    }
    // Guard it.
    if (eocdOffset === -1) {
      // Refuse.
      throw new Error("ZIP: the end-of-central-directory record was not found");
    }
    // The absolute EOCD offset.
    const absoluteEocd = archiveFile.size - tailLength + eocdOffset;
    // The entry count.
    const entryCount = ReadU16le(tail, eocdOffset + 10);
    // The central directory offset (32-bit; a ZIP64 archive with 4 GB+ offsets needs the
    // locator, which this scanner reads when the 32-bit value is the overflow sentinel).
    let centralOffset = ReadU32le(tail, eocdOffset + 16);
    // The central directory size.
    const centralSize = ReadU32le(tail, eocdOffset + 12);
    // The ZIP64 locator check (the sentinel 0xFFFFFFFF means the real values live in the ZIP64 EOCD).
    if (centralOffset === 0xFFFFFFFF || centralSize === 0xFFFFFFFF || entryCount === 0xFFFF) {
      // The locator sits 20 bytes before the EOCD.
      const locator = await ReadSlice(archiveFile, absoluteEocd - 20, 20);
      // The signature check (PK\x06\x07).
      if (ReadU32le(locator, 0) === 0x07064b50) {
        // The ZIP64 EOCD offset (an 8-byte value; doubles hold it exactly).
        const zip64EocdOffset = ReadU32le(locator, 8) + ReadU32le(locator, 12) * 4294967296;
        // The ZIP64 EOCD record (56 bytes carry the needed fields).
        const zip64Eocd = await ReadSlice(archiveFile, zip64EocdOffset, 56);
        // The real entry count.
        const zip64EntryCount = ReadU32le(zip64Eocd, 32) + ReadU32le(zip64Eocd, 36) * 4294967296;
        // The real central directory offset.
        const zip64CentralOffset = ReadU32le(zip64Eocd, 48) + ReadU32le(zip64Eocd, 52) * 4294967296;
        // Adopt them.
        centralOffset = zip64CentralOffset;
        // The count.
        const realCount = zip64EntryCount;
        // The report.
        const zip64Result = await WalkCentralDirectory(archiveFile, directoryHandle, centralOffset, realCount, passwordProvider, progressCallback);
        // Done.
        return zip64Result;
      }
    }
    // The classic walk.
    return WalkCentralDirectory(archiveFile, directoryHandle, centralOffset, entryCount, passwordProvider, progressCallback);
  };

  // The central-directory walker (the shared classic + ZIP64 path).
  async function WalkCentralDirectory(archiveFile, directoryHandle, centralOffset, entryCount, passwordProvider, progressCallback) {
    // The notes.
    const notes = [];
    // The entries report.
    const entries = [];
    // The cursor.
    let cursor = centralOffset;
    // Walk the records.
    for (let index = 0; index < entryCount; index++) {
      // The progress.
      if (progressCallback) {
        // Report.
        progressCallback(index / Math.max(1, entryCount));
      }
      // The record header (46 bytes carry the fields needed here).
      const record = await ReadSlice(archiveFile, cursor, 46);
      // The signature check.
      if (ReadU32le(record, 0) !== 0x02014b50) {
        // Refuse.
        throw new Error("ZIP: a central directory record is corrupt (entry " + (index + 1) + ")");
      }
      // The flags.
      const flags = ReadU16le(record, 8);
      // The method.
      const method = ReadU16le(record, 10);
      // The declared CRC.
      const declaredCrc = ReadU32le(record, 16);
      // The compressed size (32-bit; the ZIP64 extra field overrides it when the sentinel).
      let compressedSize = ReadU32le(record, 20);
      // The uncompressed size.
      let uncompressedSize = ReadU32le(record, 24);
      // The name length.
      const nameLength = ReadU16le(record, 28);
      // The extra length.
      const extraLength = ReadU16le(record, 30);
      // The comment length.
      const commentLength = ReadU16le(record, 32);
      // The local header offset (32-bit; the ZIP64 extra can override).
      let localOffset = ReadU32le(record, 42);
      // The name + extra slice.
      const nameExtra = await ReadSlice(archiveFile, cursor + 46, nameLength + extraLength);
      // The name.
      const name = DecodeUtf8(nameExtra.subarray(0, nameLength));
      // The extra bytes.
      const extra = nameExtra.subarray(nameLength);
      // Walk the extra fields for the ZIP64 record (the sentinels mean the 64-bit values live here).
      let walk = 0;
      // Loop.
      while (walk + 4 <= extra.length) {
        // The field id.
        const fieldId = ReadU16le(extra, walk);
        // The field size.
        const fieldSize = ReadU16le(extra, walk + 2);
        // The ZIP64 field.
        if (fieldId === 0x0001) {
          // The cursor inside the field body.
          let bodyCursor = walk + 4;
          // The uncompressed size appears when its record value is the sentinel.
          if (uncompressedSize === 0xFFFFFFFF && bodyCursor + 8 <= walk + 4 + fieldSize) {
            // Override.
            uncompressedSize = ReadU32le(extra, bodyCursor) + ReadU32le(extra, bodyCursor + 4) * 4294967296;
            // Advance.
            bodyCursor += 8;
          }
          // The compressed size.
          if (compressedSize === 0xFFFFFFFF && bodyCursor + 8 <= walk + 4 + fieldSize) {
            // Override.
            compressedSize = ReadU32le(extra, bodyCursor) + ReadU32le(extra, bodyCursor + 4) * 4294967296;
            // Advance.
            bodyCursor += 8;
          }
          // The local header offset.
          if (localOffset === 0xFFFFFFFF && bodyCursor + 8 <= walk + 4 + fieldSize) {
            // Override.
            localOffset = ReadU32le(extra, bodyCursor) + ReadU32le(extra, bodyCursor + 4) * 4294967296;
          }
          // Stop the walk (one ZIP64 field per record).
          break;
        }
        // Advance.
        walk += 4 + fieldSize;
      }
      // Advance the record cursor.
      cursor += 46 + nameLength + extraLength + commentLength;
      // Skip directory entries.
      if (name.endsWith("/")) {
        // Next.
        continue;
      }
      // The local header (30 bytes + its own name/extra lengths).
      const localHeader = await ReadSlice(archiveFile, localOffset, 30);
      // The signature check.
      if (ReadU32le(localHeader, 0) !== 0x04034b50) {
        // Refuse.
        throw new Error("ZIP: the local header of '" + name + "' is corrupt");
      }
      // The local name length.
      const localNameLength = ReadU16le(localHeader, 26);
      // The local extra length.
      const localExtraLength = ReadU16le(localHeader, 28);
      // The payload offset.
      const payloadOffset = localOffset + 30 + localNameLength + localExtraLength;
      // The payload slice (ONE entry materialized at a time — the whole point).
      const payload = await ReadSlice(archiveFile, payloadOffset, compressedSize);
      // The plain path.
      if (!(flags & 0x0001)) {
        // Stored.
        if (method === 0) {
          // Write it.
          await WriteEntry(directoryHandle, name, payload);
          // Record.
          entries.push({ Name: name, Bytes: payload.length, Method: "stored" });
        } else if (method === 8) {
          // Inflate.
          const plain = window.Floatam.Zip.InflateRaw(payload);
          // Write it.
          await WriteEntry(directoryHandle, name, plain);
          // Record.
          entries.push({ Name: name, Bytes: plain.length, Method: "deflate" });
        } else {
          // The honest note (the classic engine handles more methods in RAM; streaming refuses).
          notes.push("Skipped: " + name + " - compression method " + method + " needs the in-memory engine");
        }
        // Next.
        continue;
      }
      // The encrypted path: reuse the ArchiveEngine per-entry helpers when present.
      if (!window.Floatam.ArchiveEngine || typeof window.Floatam.ArchiveEngine.DecryptAesEntry !== "function") {
        // The honest note.
        notes.push("Skipped: " + name + " - encrypted entries need the in-memory AES engine");
        // Next.
        continue;
      }
      // Ask for the password once per archive (the provider caches).
      const password = passwordProvider ? passwordProvider() : "";
      // Guard it.
      if (!password) {
        // The honest note.
        notes.push("Skipped: " + name + " - no password was given");
        // Next.
        continue;
      }
      // The local extra slice (the AES parameters live there).
      const localExtra = await ReadSlice(archiveFile, localOffset + 30 + localNameLength, localExtraLength);
      // Walk it for the AES field.
      let extraWalk = 0;
      // The AES parameters.
      let strength = 0;
      // The inner method.
      let innerMethod = 0;
      // Loop.
      while (extraWalk + 4 <= localExtra.length) {
        // The id.
        const fieldId = ReadU16le(localExtra, extraWalk);
        // The size.
        const fieldSize = ReadU16le(localExtra, extraWalk + 2);
        // The AES field.
        if (fieldId === 0x9901 && fieldSize >= 7) {
          // The strength.
          strength = localExtra[extraWalk + 8];
          // The inner method.
          innerMethod = ReadU16le(localExtra, extraWalk + 9);
          // Stop.
          break;
        }
        // Advance.
        extraWalk += 4 + fieldSize;
      }
      // The AES branch.
      if (method === 99 && strength > 0) {
        // Decrypt + inflate through the shared helper.
        const plain = await window.Floatam.ArchiveEngine.DecryptAesEntry(payload, password, strength, innerMethod, uncompressedSize);
        // Write it.
        await WriteEntry(directoryHandle, name, plain);
        // Record.
        entries.push({ Name: name, Bytes: plain.length, Method: "AES-" + (strength === 1 ? "128" : strength === 2 ? "192" : "256") + " + " + (innerMethod === 8 ? "deflate" : "stored") });
      } else {
        // The ZipCrypto branch (the legacy cipher, decrypted through the shared helper; the
        // descriptor flag steers the header check the way the in-memory engine does it).
        const legacyPlain = window.Floatam.ArchiveEngine.DecryptZipCryptoEntry(payload, password, method, declaredCrc, uncompressedSize, Boolean(flags & 0x0008));
        // Write it.
        await WriteEntry(directoryHandle, name, legacyPlain);
        // Record (with the explicit warning).
        entries.push({ Name: name, Bytes: legacyPlain.length, Method: "ZipCrypto (legacy, cryptographically broken) + " + (method === 8 ? "deflate" : "stored"), InsecureLegacy: true });
      }
    }
    // The final progress.
    if (progressCallback) {
      // Report.
      progressCallback(1);
    }
    // Hand the report back.
    return { Entries: entries, Notes: notes };
  };

  // Extract a plain TAR archive sequentially into a chosen directory handle. TAR is a stream of
  // 512-byte headers — every header names its data block, so the walk reads header + payload
  // slices and NEVER holds the archive in RAM at all (the purest streaming case).
  StreamExtractor.ExtractTarStreaming = async function (archiveFile, directoryHandle, progressCallback) {
    // The entries report.
    const entries = [];
    // The notes.
    const notes = [];
    // The cursor (the absolute offset of the current header block).
    let cursor = 0;
    // The end-marker hits (two consecutive zero blocks end the archive).
    let zeroBlocks = 0;
    // The guard (a corrupt header never loops forever).
    let guardCounter = 0;
    // Walk the blocks.
    while (cursor + 512 <= archiveFile.size && zeroBlocks < 2 && guardCounter < 1000000) {
      // Count the guard.
      guardCounter += 1;
      // The header block.
      const header = await ReadSlice(archiveFile, cursor, 512);
      // The zero-block check.
      let isZero = true;
      // Check the first 32 bytes (a zero block is all zeros).
      for (let i = 0; i < 32; i++) {
        // Non-zero?
        if (header[i] !== 0) {
          // Not a zero block.
          isZero = false;
          // Stop.
          break;
        }
      }
      // The zero-block accounting.
      if (isZero) {
        // Count.
        zeroBlocks += 1;
        // Advance.
        cursor += 512;
        // Next.
        continue;
      }
      // Reset the end-marker run.
      zeroBlocks = 0;
      // The name (bytes 0-99, NUL-terminated).
      const name = DecodeUtf8(header.subarray(0, 100)).replace(/\u0000.*$/, "");
      // The size field (bytes 124-135, an octal string, possibly space/NUL padded).
      const sizeText = DecodeUtf8(header.subarray(124, 136)).replace(/[\u0000 ]/g, "");
      // The octal size.
      const dataSize = parseInt(sizeText, 8) || 0;
      // The type flag (byte 156).
      const typeFlag = String.fromCharCode(header[156] || 48);
      // The prefix field (bytes 345-500, the ustar long-name prefix).
      const prefix = DecodeUtf8(header.subarray(345, 500)).replace(/\u0000.*$/, "");
      // The full name (prefix + name in the ustar layout).
      const fullName = prefix ? prefix + "/" + name : name;
      // The data start.
      const dataStart = cursor + 512;
      // The padded block count.
      const paddedSize = Math.ceil(dataSize / 512) * 512;
      // Advance the cursor first (the branch below may skip the payload).
      cursor = dataStart + paddedSize;
      // Only regular files ('0' or the NUL equivalent) land on disk; directories, links and
      // pax headers are noted honestly.
      if (typeFlag === "0" || typeFlag === "\u0000") {
        // Guard the size.
        if (dataSize > 0) {
          // The payload slice.
          const payload = await ReadSlice(archiveFile, dataStart, dataSize);
          // Write it.
          await WriteEntry(directoryHandle, fullName, payload);
          // Record.
          entries.push({ Name: fullName, Bytes: dataSize, Method: "tar" });
        } else {
          // The empty file.
          await WriteEntry(directoryHandle, fullName, new Uint8Array(0));
          // Record.
          entries.push({ Name: fullName, Bytes: 0, Method: "tar" });
        }
      } else if (typeFlag === "5") {
        // Directories materialize implicitly through the file paths.
        notes.push("Directory entry: " + fullName + "/");
      } else {
        // The honest note for links / pax / gnu long-name blocks.
        notes.push("Skipped: " + fullName + " (tar type '" + typeFlag + "' - links and metadata blocks are not extracted)");
      }
      // The progress (a TAR has no directory to count first; report the byte position).
      if (progressCallback) {
        // Report.
        progressCallback(cursor / archiveFile.size);
      }
    }
    // Hand the report back.
    return { Entries: entries, Notes: notes };
  };

  // Expose the module.
  window.Floatam.StreamExtractor = StreamExtractor;
})();
